// Node 22.18+ with built-in type stripping. Write a review to stdout only.
import { readFile, stat } from 'node:fs/promises'
import { readSheet, reconcile, reviewCSV, maxBytes } from './reconcile.ts'
const args = process.argv.slice(2)
if (args.length !== 0 && args.length !== 2) {
  console.error('Use node stocktake/run.mjs [expected.csv counted.csv]')
  process.exitCode = 3
} else {
  try {
    const read = async (side, path) => {
      const file = path ?? new URL('./fixtures/stocktake-'+side+'.csv', import.meta.url)
      const info = await stat(file)
      if (!info.isFile() || info.size > maxBytes) throw new Error('Use regular files up to 5 MiB.')
      return readSheet(await readFile(file), side, side+'.csv')
    }
    if (args.length === 2) {
      const [a,b]=await Promise.all(args.map(f=>stat(f,{bigint:true})))
      if(a.dev===b.dev && a.ino===b.ino)throw new Error('Choose separate files for expected stock and the physical count.')
    }
    const result = reconcile(await read('expected',args[0]),await read('counted',args[1]))
    const status = !result.compared ? 'Stopped' : result.exceptions.length ? 'Review' : 'Agrees'
    console.error(status, result.exceptions.length, 'exception rows')
    process.stdout.write(reviewCSV(result))
    if (result.exceptions.length || !result.compared) process.exitCode = 2
  } catch (e) {
    console.error(e instanceof Error ? e.message : 'Could not check the supplied files.')
    process.exitCode = 3
  }
}
