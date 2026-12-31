// FeedLatch · MIT. Compare two operator-confirmed merchant-fulfilled offer reports.
import { openSync, closeSync, readSync, fstatSync, lstatSync, constants } from 'node:fs'
import { compare, inspect } from '../../engine.mjs'

const help = [
  'Run with Node 20+. Read only. Output is local JSON.',
  'node check.mjs --demo',
  'node check.mjs --same-store-fbm earlier.tsv later.tsv',
  'Use two plain TSV or TXT files in this directory. Same marketplace, seller, currency and FBM scope.',
  'Two Inventory Reports with English sku, asin, price and quantity. No FBA, mixed scope or warehouse counts.',
  'Exit 0: no selected flags, 2: review, 3: stopped. Never use as an upload.'
].join('\n')
const stop = msg => { throw new Error(msg) }
function load(file) {
  const local = file instanceof URL
  if (!local && !/^[\p{Letter}\p{Number}][\p{Letter}\p{Number}_ .-]{0,192}\.(tsv|txt)$/iu.test(file))
    stop('Choose a simple local TSV or TXT filename.')
  const opts = { bigint: true }
  const stat = lstatSync(file, opts)
  if (!stat.isFile() || stat.nlink !== 1n || stat.size > 5242880n)
    stop('Use a regular unlinked file up to 5 MiB.')
  const same = s => s.isFile() && s.dev === stat.dev && s.ino === stat.ino &&
    s.size === stat.size && s.nlink === 1n && s.ctimeNs === stat.ctimeNs && s.mtimeNs === stat.mtimeNs
  const fd = openSync(file, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0))
  const buffer = Buffer.alloc(Number(stat.size) + 1)
  let n = 0
  try {
    if (!same(fstatSync(fd, opts))) stop('File changed during access.')
    while (n < buffer.length) {
      const read = readSync(fd, buffer, n, buffer.length - n, null)
      if (read === 0) break
      n += read
    }
    if (BigInt(n) !== stat.size || !same(fstatSync(fd, opts)) || !same(lstatSync(file, opts)))
      stop('Provide frozen snapshots.')
  } finally { closeSync(fd) }
  const text = new TextDecoder('utf-8', { fatal: true }).decode(buffer.subarray(0,n))
  const { headers, delimiter, rows } = inspect(text)
  if (delimiter !== '\t' || text.includes('"') || !rows ||
      !['sku','asin','price','quantity'].every(k => headers.includes(k)) ||
      headers.some(h => /^(?:seller[-_ ]sku|fulfillment[-_ ]channel)$/i.test(h)))
    stop('Expected nonempty, unquoted Inventory Report TSV with sku, asin, price and quantity. Check the report type and locale.')
  const lines = text.replace(/(?:\r\n|\r|\n)$/, '').split(/\r\n|\r|\n/)
  if (lines.length !== rows + 1 || lines[0].split('\t').some((s,i) => s !== headers[i]))
    stop('Check blank lines and exact column names.')
  const m = new Map()
  const idx = ['sku','asin','quantity'].map(s => headers.indexOf(s))
  for (let i=1; i<lines.length; i++) {
    const cells = lines[i].split('\t')
    const [sku, asin, qty] = idx.map(j => cells[j])
    if (!asin || !/^[a-zA-Z0-9]{10}$/.test(asin) || m.has(sku))
      stop('Expected one row per seller SKU and a plain ASIN reference. Check record '+(i+1)+'.')
    m.set(sku, { asin, qty, record:i+1 })
  }
  return { text, m, stat }
}
function check(argv) {
  const demo = argv.length === 1 && argv[0] === '--demo'
  if (argv.length === 1 && argv[0] === '--help') {console.log(help);return 0}
  if (!demo && (argv.length !== 3 || argv[0] !== '--same-store-fbm')) stop(help)
  const a = load(demo ? new URL('approved.tsv',import.meta.url) : argv[1])
  const b = load(demo ? new URL('later.tsv',import.meta.url) : argv[2])
  if (a.stat.dev === b.stat.dev && a.stat.ino === b.stat.ino) stop('Select two distinct exports.')
  const fields = { sku:'sku', qty:'quantity', price:'price' }
  const report = compare(a.text, b.text, { previous:fields, incoming:fields, pricePct:25 })
  if (report.invalid) stop('Invalid seller SKU, price or quantity. Blank quantities cannot be treated as zero.')
  for (const [sku, item] of a.m) {
    const next = b.m.get(sku)
    if (!next) continue
    if (item.asin !== next.asin) stop('ASIN reference changed for a shared SKU. Verify earlier record '+item.record+' and later record '+next.record+'.')
    if (BigInt(item.qty) === 0n && BigInt(next.qty) > 0n) {
      report.totalIssues++
      if (report.issues.length < 5000) report.issues.push({code:'positive_after_zero', sku, before:item.qty, after:next.qty})
    }
  }
  const findings = report.issues.map(({code,sku,before,after}) => ({
    code, sku, before, after, earlierRecord:a.m.get(sku)?.record ?? null, laterRecord:b.m.get(sku)?.record ?? null
  }))
  const status = report.totalIssues ? 'review' : 'no_selected_flags'
  console.log(JSON.stringify({demo, status, earlierRows:a.m.size, laterRows:b.m.size, total:report.totalIssues,
    omitted:report.totalIssues-findings.length, findings},null,2))
  return report.totalIssues ? 2 : 0
}
try { process.exitCode = check(process.argv.slice(2)) }
catch (err) {
  console.error(JSON.stringify({status:'stopped',reason:err.code ? 'Check file access, size and UTF-8 encoding.' : err.message}))
  process.exitCode = 3
}
