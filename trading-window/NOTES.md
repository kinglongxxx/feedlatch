# Inventory count during trading

Compare a book balance at opening, a physical count during trading and a book balance at close. Supply the actual stock movements between those observations. Use a single SKU, location, stock definition and unit throughout. Exclude unrelated movements and provide each movement exactly once.

The calculation runs in memory with no dependencies, persistence or network access. The output cannot identify the cause of a discrepancy, prove movement completeness or authorize a stock adjustment.

## Example

```js
import { normalizeTime, reconcileWindow } from './window.mjs'

normalizeTime('2026-12-31T12:00') // '2026-12-31T12:00'
normalizeTime('2026-02-29T12:00') // null

const result = reconcileWindow({
  opening: 12, counted: 11, closing: 9,
  start: '2026-12-31T09:00',
  countAt: '2026-12-31T12:00',
  end: '2026-12-31T17:00',
  moves: [
    { id: 'A', at: '2026-12-31T10:00', delta: '-1' },
    { id: 'B', at: '2026-12-31T13:00', delta: '-2' },
  ],
})
```

The example returns `ok: true`, `before: -1`, `after: -2`, `expectedAtCount: 11`, `projectedClosing: 9` and `expectedClosing: 9`. All differences are zero. No flags are raised.

## Inputs

- Use local timestamps in exactly `YYYY-MM-DDTHH:mm` format. Years 0001 through 9999 follow the Gregorian leap-year rules. Seconds, time offsets and automatic rounding are unsupported. `normalizeTime` returns the input unchanged when valid and `null` otherwise.
- All timestamps must use the same local clock. The function compares wall-clock minutes independently of the browser or Node time zone. It cannot detect time-zone changes, missing hours or repeated minutes. Check these separately before using a window that crosses a clock change.
- Require `start < countAt < end`. The time from opening to close may be at most 10,080 local minutes, exactly seven days. A movement outside the interval or in any of the three snapshot minutes blocks the calculation. Check the original sequence. Never invent a minute to break a tie.
- Each stock value must be an integer from 0 to 999999999 or a string of 1–9 ASCII digits. Each movement requires a nonzero integer of magnitude 1–999999999. Movement text can start with one optional ASCII plus or minus sign. A positive movement adds physical stock and a negative one removes stock. Written leading zeros count toward the nine-digit limit. Decimal points, grouping separators, surrounding whitespace and exponent strings fail validation. Use strings at the UI boundary to preserve the original spelling.
- Pass `moves` as an array of 0–40 objects. Use an empty array when there are no movements. Each internal `id` must be a unique string of 1–64 Unicode code points without surrounding whitespace, control characters, invisible format characters, unmatched surrogates or line separators. IDs are case-sensitive and retain their original spelling. Avoid customer names and other personal data. An ID is only checked for exact duplication in this window.

## Results

A valid result has `ok: true`. All quantities are signed numbers and arithmetic remains within the exact integer range of JavaScript. The sequence of rows in the input array does not affect a successful calculation.

| Field | Formula or meaning |
| --- | --- |
| `before` | Sum of movements strictly after opening and before the count |
| `after` | Sum of movements strictly after the count and before close |
| `expectedAtCount` | `opening + before` |
| `countVariance` | `counted - expectedAtCount` |
| `projectedClosing` | `counted + after` |
| `expectedClosing` | `opening + before + after` |
| `bookVariance` | `closing - expectedClosing` |
| `closingDifference` | `projectedClosing - closing` |

A positive count variance means the count exceeds the opening-based projection. A positive book variance means the closing book exceeds its movement-based projection. A positive closing difference means the count-based projection exceeds the closing book. Check all three. Two equal nonzero variances produce a closing difference of zero.

Pause interpretation and check the source records if `flags` contains any of the following codes.

| Flag | Review condition |
| --- | --- |
| `negative_book` | The opening-based running balance ends at least one movement minute below zero, even if it recovers later. |
| `negative_projected` | The count-based running balance ends at least one later movement minute below zero. |
| `uncertain_minute_order` | A balance starts and ends a minute at or above zero, but processing all outflows first could put it below zero. |

Moves sharing a non-boundary minute are totaled together. The calculation does not assume which happened first. A valid calculation may have nonzero differences with an empty flags array. A zero difference does not clear a flag.

Invalid input returns only `{ ok: false, errors: [{ field, code, message }] }`. A field such as `moves[0].at` identifies the first row. Error messages are English and omit supplied ID values. Use the stable codes for translated text.

| Codes | Meaning |
| --- | --- |
| `invalid_input`, `invalid_stock`, `invalid_time` | Wrong input object, quantity or timestamp |
| `count_order`, `end_order`, `window_too_long` | Invalid snapshot chronology or span |
| `invalid_moves`, `too_many_moves`, `invalid_move` | Missing array, excessive row count or invalid row |
| `invalid_id`, `duplicate_id`, `invalid_delta` | Invalid movement fields |
| `boundary_minute`, `outside_window` | The move cannot be placed in either open interval |

## Tests

Run `node --test window.test.mjs` from this directory. The suite includes calendar and numeric boundaries, out-of-order input, duplicate IDs, same-minute uncertainty, negative balances and 500 deterministic mixed-sign windows. The tests were run using Node.js 25.2.1 with UTC, Asia/Shanghai and America/Los_Angeles as the process time zone. Each run passed all 14 tests.

MIT License

Copyright (c) 2026 FeedLatch contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
