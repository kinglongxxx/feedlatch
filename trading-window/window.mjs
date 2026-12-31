// SPDX-License-Identifier: MIT
// Copyright (c) 2026 FeedLatch contributors
// One SKU, one location, one unit, one local wall clock. No I/O or adjustments.

const maxQuantity = 999999999
const maxMoves = 40
const sevenDays = 7 * 24 * 60
const clock = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/
const monthLengths = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value)

// Use proleptic Gregorian day numbers. Date constructors can silently normalize
// invalid days, remap years 00–99, or change the answer with the device timezone.
function minute(text) {
  if (typeof text !== 'string' || text.length !== 16) return null
  const matched = clock.exec(text)
  if (!matched) return null
  const [, year, month, day, hour, min] = matched.map(Number)
  if (year < 1 || month < 1 || month > 12 || day < 1 || hour > 23 || min > 59) return null
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0)
  const daysInMonth = m => monthLengths[m - 1] + (m === 2 && leap ? 1 : 0)
  if (day > daysInMonth(month)) return null
  const y = year - 1
  let days = y * 365 + Math.floor(y / 4) - Math.floor(y / 100) + Math.floor(y / 400) + day - 1
  for (let m = 1; m < month; m++) days += daysInMonth(m)
  return (days * 24 + hour) * 60 + min
}

/** Return a validated YYYY-MM-DDTHH:mm string or null. No trimming or rounding. */
export function normalizeTime(text) {
  return minute(text) === null ? null : text
}

function units(value, signed = false) {
  if (typeof value === 'string') {
    if (!(signed ? /^[+-]?[0-9]{1,9}$/ : /^[0-9]{1,9}$/).test(value)) return null
    value = Number(value)
  }
  if (!Number.isInteger(value) || Math.abs(value) > maxQuantity) return null
  if (signed ? value === 0 : value < 0) return null
  return value === 0 ? 0 : value
}

function validId(id) {
  return typeof id === 'string' && id.length > 0 && id.length <= 128 &&
    id === id.trim() && !/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}\uFFFD]/u.test(id) && Array.from(id).length <= 64
}

/**
 * Sum accepted moves before and after the count. Compare the observed stock and
 * the two book snapshots independently. Flags call for review, never a write.
 * All derived integers fit exactly in JavaScript numbers with these input caps.
 */
export function reconcileWindow(input) {
  const errors = []
  function error(field, code, message) { errors.push({ field, code, message }) }
  if (!object(input)) {
    error('input', 'invalid_input', 'Supply one inventory window.')
    return { ok: false, errors }
  }
  const snapshots = {}
  for (const field of ['opening', 'counted', 'closing']) {
    const value = units(input[field])
    if (value === null) error(field, 'invalid_stock', 'Enter 1 to 9 digits for a whole quantity from 0 to 999999999.')
    else snapshots[field] = value
  }
  function time(field, raw) {
    const value = minute(raw)
    if (value === null) error(field, 'invalid_time', 'Use a valid local date and time in YYYY-MM-DDTHH:mm format.')
    return value
  }
  const start = time('start', input.start)
  const countAt = time('countAt', input.countAt)
  const end = time('end', input.end)
  if (start !== null && countAt !== null && start >= countAt) {
    error('countAt', 'count_order', 'The count must be later than the opening minute.')
  }
  if (countAt !== null && end !== null && countAt >= end) {
    error('end', 'end_order', 'The close must be later than the count minute.')
  }
  if (start !== null && end !== null && end - start > sevenDays) {
    error('end', 'window_too_long', 'Use a window of at most seven days.')
  }
  const moves = input.moves
  if (!Array.isArray(moves)) error('moves', 'invalid_moves', 'Supply a list of moves. The list may be empty.')
  else if (moves.length > maxMoves) error('moves', 'too_many_moves', 'Use at most 40 movements.')
  if (!Array.isArray(moves) || moves.length > maxMoves) return { ok: false, errors }

  const seen = new Map()
  const byMinute = new Map()
  for (let i = 0; i < moves.length; i++) {
    const move = moves[i]
    const path = 'moves[' + i + ']'
    if (!object(move)) {
      error(path, 'invalid_move', 'Supply a movement with an ID, minute and signed quantity.')
      continue
    }
    const id = move.id
    if (!validId(id)) {
      error(path + '.id', 'invalid_id', 'Use an internal ID of 1–64 visible characters without surrounding spaces.')
    } else if (seen.has(id)) {
      error(path + '.id', 'duplicate_id', 'This movement ID already appears in row ' + seen.get(id) + '.')
    } else seen.set(id, i + 1)

    const at = time(path + '.at', move.at)
    const delta = units(move.delta, true)
    if (delta === null) {
      error(path + '.delta', 'invalid_delta', 'Enter 1 to 9 digits for a nonzero movement. A leading + or - is allowed.')
    }
    if (at === null || start === null || countAt === null || end === null || !(start < countAt && countAt < end)) continue
    if (at === start || at === countAt || at === end) {
      error(path + '.at', 'boundary_minute', 'This move shares a snapshot minute. Verify the sequence before comparing.')
    } else if (at < start || at > end) {
      error(path + '.at', 'outside_window', 'This move is outside the opening and closing minutes.')
    } else if (delta !== null) {
      const row = byMinute.get(at) ?? { net: 0, out: 0 }
      row.net += delta
      if (delta < 0) row.out += delta
      byMinute.set(at, row)
    }
  }
  if (errors.length) return { ok: false, errors }

  const { opening, counted, closing } = snapshots
  let before = 0
  let after = 0
  const flagged = new Set()
  // There is no order among movements in the same minute. Detect a negative
  // net balance and separately flag cases where an outflow-first order could
  // produce a temporary negative despite a nonnegative minute-end balance.
  function check(balance, row, negativeFlag) {
    if (balance + row.net < 0) flagged.add(negativeFlag)
    else if (balance >= 0 && balance + row.out < 0) flagged.add('uncertain_minute_order')
  }
  const times = Array.from(byMinute.keys()).sort((a, b) => a - b)
  for (const at of times) {
    const row = byMinute.get(at)
    check(opening + before + after, row, 'negative_book')
    if (at < countAt) before += row.net
    else {
      check(counted + after, row, 'negative_projected')
      after += row.net
    }
  }
  const expectedAtCount = opening + before
  const projectedClosing = counted + after
  const expectedClosing = expectedAtCount + after
  return {
    ok: true, before, after, expectedAtCount,
    countVariance: counted - expectedAtCount,
    projectedClosing, expectedClosing,
    bookVariance: closing - expectedClosing,
    closingDifference: projectedClosing - closing,
    flags: Array.from(flagged),
  }
}
