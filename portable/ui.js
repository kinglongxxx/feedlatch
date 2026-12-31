// FeedLatch Offline UI. Every feed value is written as text, never parsed as HTML.
const byId = id => document.getElementById(id)
const on = (id, event, fn) => byId(id).addEventListener(event, fn)
const show = (id, visible) => { byId(id).hidden = !visible }
const write = (id, value) => { byId(id).textContent = String(value) }
const create = (tag, text) => {
  const node = document.createElement(tag)
  if (text !== undefined) node.textContent = text
  return node
}
const format = new Intl.NumberFormat('en-US').format
const sides = ['previous', 'incoming']
const names = { previous: 'Last approved file', incoming: 'Incoming file' }
const placeholders = { previous: 'Choose approved file', incoming: 'Choose incoming file' }
const fields = { sku: 'SKU', qty: 'Quantity', price: 'Price' }
const demos = {
  risk: ['incoming', 'Sample with import risks', 'Check the two missing items, two price changes, one stockout and the drop in total rows.'],
  pass: ['approved-update', 'Sample after corrections', 'All ten SKUs are present. Price changes fall below the default threshold.'],
  repeat: ['stale', 'Sample with repeated data', 'The supplier changed timestamps and row order. Mapped inventory and prices stayed the same.'],
}
const issueLabels = {
  empty_feed: 'Empty snapshot', row_drop: 'Fewer rows', missing_sku: 'Missing SKU',
  zero_stock: 'Stock fell to zero', price_change: 'Price change', new_sku: 'New SKU',
  unchanged: 'Repeated snapshot', invalid_sku: 'Invalid SKU', blank_sku: 'Blank SKU',
  duplicate_sku: 'Duplicate SKU', invalid_qty: 'Invalid quantity', invalid_price: 'Invalid price',
}
const verdicts = {
  hold: ['Hold this import', 'Resolve the flagged rows and check a corrected export before importing.'],
  review: ['Review new items', 'Confirm these new SKUs belong in this update before importing.'],
  clear: ['Checks passed', 'No configured rule fired. Verify the supplier, location and currency before importing.'],
}
const feeds = { previous: null, incoming: null }
const reads = { previous: 0, incoming: 0 }
const errors = { previous: '', incoming: '' }
const loading = new Set()
const pageSize = 25
let mode = 'own'
let result = null
let page = 0

function resetReport() {
  result = null
  page = 0
  show('report', false)
  show('error', false)
  write('error', '')
  write('announcement', '')
  byId('rows').replaceChildren()
  byId('metrics').replaceChildren()
  for (const id of ['count', 'matches', 'cap', 'result', 'advice', 'page']) write(id, '')
}

function message(text) {
  write('error', text)
  show('error', Boolean(text))
}

function syncForm() {
  byId('run').disabled = Boolean(loading.size) || !feeds.previous || !feeds.incoming
  write('run', loading.size ? 'Reading files…' : 'Compare files')
  show('mapping-note', Boolean(feeds.previous || feeds.incoming))
  write('settings-text', (byId('price').value || '–') + '% price change · ' + (byId('drop').value || '–') + '% row drop')
  if (mode === 'own') message(sides.map(side => errors[side]).filter(Boolean).join(' '))
}

function showFeed(side) {
  const feed = feeds[side]
  const target = byId('map-' + side)
  target.replaceChildren()
  target.hidden = !feed
  byId('drop-' + side).classList.toggle('loaded', Boolean(feed))
  write('name-' + side, loading.has(side) ? 'Reading file…' : feed ? feed.name : placeholders[side])
  write('meta-' + side, feed ? format(feed.rows) + (feed.rows === 1 ? ' row' : ' rows') + ' · Change file' : 'or drop a CSV or TSV here')
  if (!feed) return
  for (const [field, caption] of Object.entries(fields)) {
    const label = create('label', caption)
    const select = create('select')
    select.setAttribute('aria-label', names[side] + ' ' + caption)
    select.autocomplete = 'off'
    for (const header of ['', ...feed.headers]) {
      const option = create('option', header || (field === 'price' ? 'Skip price' : 'Choose column'))
      option.value = header
      select.append(option)
    }
    select.value = feed.mapping[field]
    select.addEventListener('change', () => {
      feed.mapping[field] = select.value
      resetReport()
      syncForm()
    })
    label.append(select)
    target.append(label)
  }
}

async function choose(side, list) {
  const id = ++reads[side]
  const file = list[0]
  feeds[side] = null
  errors[side] = ''
  loading.add(side)
  resetReport()
  showFeed(side)
  syncForm()
  try {
    if (list.length !== 1 || !file) throw new Error('Choose a single CSV or TSV.')
    if (file.size > MAX_BYTES) throw new Error('Choose a file up to 5 MiB.')
    let data
    try { data = await file.arrayBuffer() }
    catch { throw new Error('Cannot open this file. Check local access and try again.') }
    if (reads[side] !== id) return
    let text
    try { text = new TextDecoder('utf-8', { fatal: true }).decode(data) }
    catch { throw new Error('Use a UTF-8 encoded CSV or TSV.') }
    const { headers, mapping, rows } = inspect(text)
    feeds[side] = { text, name: file.name, headers, mapping, rows }
  } catch (error) {
    if (reads[side] === id) errors[side] = names[side] + ' — ' + error.message
  } finally {
    if (reads[side] === id) {
      loading.delete(side)
      showFeed(side)
      syncForm()
    }
  }
}

function paginate() {
  if (!result) return
  const size = result.issues.length
  const pages = Math.ceil(size / pageSize)
  const target = byId('rows')
  target.replaceChildren()
  show('pages', pages > 1)
  byId('back').disabled = page === 0
  byId('next').disabled = page >= pages - 1
  write('page', pages ? (page + 1) + ' / ' + pages : '')
  for (const item of result.issues.slice(page * pageSize, (page + 1) * pageSize)) {
    const row = create('tr')
    const heading = create('th', issueLabels[item.code] || item.code)
    heading.scope = 'row'
    heading.className = item.severity
    row.append(heading)
    for (const [title, value] of [['SKU', item.sku], ['Before', item.before], ['After', item.after], ['Details', item.detail]]) {
      const cell = create('td')
      cell.setAttribute('data-label', title)
      if (title === 'Details') cell.textContent = value
      else cell.append(create('bdi', value || '—'))
      row.append(cell)
    }
    target.append(row)
  }
}

function render(report) {
  result = report
  page = 0
  const [label, advice] = verdicts[report.status]
  byId('banner').className = report.status
  write('result', label)
  write('advice', advice)
  write('announcement', label + '. ' + format(report.totalIssues) + (report.totalIssues === 1 ? ' issue.' : ' issues.'))
  const stats = byId('metrics')
  stats.replaceChildren()
  for (const [key, count] of [
    ['Approved rows', report.previousCount], ['Incoming rows', report.incomingCount],
    ['Missing SKUs', report.missing], ['Newly at zero', report.zeroed],
    ['Price flags', report.priceFlags], ['Invalid rows', report.invalid],
  ]) {
    const group = create('div')
    group.append(create('dt', key), create('dd', format(count)))
    stats.append(group)
  }
  write('count', format(report.totalIssues) + (report.totalIssues === 1 ? ' issue' : ' issues'))
  write('matches', format(report.matched) + ' matched · ' + format(report.added) + ' new')
  const size = report.issues.length
  show('issues', size > 0)
  show('export', size > 0)
  show('cap', report.totalIssues > size)
  if (report.totalIssues > size) write('cap', 'The table and export include the first ' + format(size) + ' issues. Totals cover all rows.')
  paginate()
  show('report', true)
}

function chooseMode(next) {
  mode = next
  resetReport()
  for (const name of ['own', ...Object.keys(demos)]) {
    byId('mode-' + name).setAttribute('aria-pressed', String(mode === name))
  }
  show('workspace', mode === 'own')
  show('sample', mode !== 'own')
  if (mode === 'own') {
    syncForm()
    return
  }
  const [name, title, note] = demos[mode]
  write('sample-name', title)
  write('sample-note', note + ' Sample thresholds are 25% for price changes and 20% for row drops.')
  try { render(compare(samples.baseline, samples[name])) }
  catch { message('The embedded sample could not run. Open a fresh copy of the offline file.') }
}

function compareFiles() {
  resetReport()
  if (mode !== 'own' || loading.size || !feeds.previous || !feeds.incoming) return
  try {
    const settings = { pricePct: byId('price').value, dropPct: byId('drop').value }
    for (const [field, caption, max] of [['pricePct', 'Price change', 999999], ['dropPct', 'Row count drop', 100]]) {
      if (!/^\d{1,6}(\.\d{1,4})?$/.test(settings[field]) || Number(settings[field]) > max) {
        byId('settings').open = true
        throw new Error(caption + ' must be a percentage from 0 to ' + max + ' with up to four decimal places.')
      }
    }
    for (const side of sides) {
      const mapping = feeds[side].mapping
      if (!mapping.sku || !mapping.qty) throw new Error(names[side] + ' needs both SKU and quantity. Check the column selection.')
      settings[side] = mapping
    }
    if (Boolean(settings.previous.price) !== Boolean(settings.incoming.price)) {
      throw new Error('Choose a price column in both files, or select “Skip price” in both.')
    }
    render(compare(feeds.previous.text, feeds.incoming.text, settings))
    byId('report').focus()
  } catch (error) {
    resetReport()
    message(error.message)
  }
}

function exportReport() {
  if (!result || !result.issues.length) return
  try {
    const data = new Blob([issuesCSV(result)], { type: 'text/csv;charset=utf-8' })
    const anchor = create('a')
    const localURL = URL.createObjectURL(data)
    try {
      anchor.download = 'feedlatch-' + (mode === 'own' ? '' : 'sample-') + result.status + '-issues.csv'
      anchor.href = localURL
      anchor.hidden = true
      document.body.append(anchor)
      anchor.click()
    } finally {
      anchor.remove()
      setTimeout(() => URL.revokeObjectURL(localURL), 30000)
    }
  } catch {
    message('Could not export. Check browser download permissions and try again.')
  }
}

function clearFiles() {
  loading.clear()
  for (const side of sides) {
    reads[side]++
    byId(side).value = ''
    feeds[side] = null
    errors[side] = ''
    showFeed(side)
  }
  byId('price').value = '25'
  byId('drop').value = '20'
  byId('settings').open = false
  chooseMode('own')
}

for (const side of sides) {
  const input = byId(side)
  const zone = byId('drop-' + side)
  input.addEventListener('change', () => {
    if (input.files.length) void choose(side, input.files)
    input.value = ''
  })
  zone.addEventListener('dragover', event => {
    event.preventDefault()
    event.dataTransfer.dropEffect = 'copy'
    zone.classList.add('drag')
  })
  zone.addEventListener('dragleave', () => zone.classList.remove('drag'))
  zone.addEventListener('drop', event => {
    event.preventDefault()
    zone.classList.remove('drag')
    void choose(side, event.dataTransfer.files)
  })
}
for (const event of ['dragover', 'drop']) {
  document.addEventListener(event, e => e.preventDefault())
}
for (const name of ['own', ...Object.keys(demos)]) {
  on('mode-' + name, 'click', () => chooseMode(name))
}
for (const id of ['price', 'drop']) {
  on(id, 'input', () => { resetReport(); syncForm() })
  on(id, 'keydown', event => {
    if (event.key === 'Enter' && !byId('run').disabled) { event.preventDefault(); compareFiles() }
  })
}
on('own', 'click', () => { chooseMode('own'); byId('previous').focus() })
on('reset', 'click', () => { clearFiles(); byId('previous').focus() })
on('run', 'click', compareFiles)
on('export', 'click', exportReport)
on('back', 'click', () => { if (page > 0) { page--; paginate() } })
on('next', 'click', () => { if (result && (page + 1) * pageSize < result.issues.length) { page++; paginate() } })
on('kit', 'click', event => {
  if (event.isTrusted) window.open('https://feedlatch.pages.dev/kit?src=offline', '_blank', 'noopener,noreferrer')
})
clearFiles()
show('startup', false)
show('app', true)
