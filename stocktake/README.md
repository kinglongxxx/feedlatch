# Physical inventory by SKU and location

The same 19 lamps can be in the wrong places. This example compares a frozen system snapshot and a physical count. East has 10 of 12 lamps. West has 9 of 7. Both rows stay on the review list. A blank count stays uncounted. An explicit zero tells us someone checked the shelf.

[Run the example in a browser](https://feedlatch.pages.dev/stocktake?demo=1&src=github) or use Node.js 22.18 or later from the repository root. No package install is required. The sample exits with **2** because it contains ten rows to review.

```sh
node --test stocktake/reconcile.test.mjs
node stocktake/run.mjs > my-review.csv
```

[Expected inventory](fixtures/stocktake-expected.csv) · [Physical count](fixtures/stocktake-counted.csv) · [Expected review output](fixtures/review.csv)

[Reproduce the difference between an omitted row and a blank count with qsv](qsv.md).

Supply two paths to check your own snapshots. Use a fresh output name, since shell redirection overwrites existing files. The first file needs SKU, Location and Expected columns. The second requires SKU, Location and Counted. Use UTF-8 CSV or TSV and whole nonnegative quantities. For a Shopify All states export, verify that the expected quantity is On hand (current). For custom mappings use the browser version. Keep location, units and time cutoffs consistent.

```sh
node stocktake/run.mjs books.csv floor.csv > count-01-review.csv
```

- **0** means all supplied pairs agree and no identifier hints were found. Missing records on both sides cannot be detected.
- **2** means review. Invalid or duplicate pairs stop variance calculations. Fix those before relying on any result.
- **3** means input or setup error. Discard output and check file paths, size, encoding and field mappings.
- Only compare complete files from one store. Limits per file are 5 MiB, 50,000 rows and 256 columns. Use known, small local exports.
- The CSV is a review worksheet. It has no import quantities. Confirm current stock, intervening movements and the source files before making any adjustment. Text identifiers in the worksheet have a protective apostrophe. Keep reports private.
- The TypeScript module exports `readSheet`, `inspectFile`, `mappingError`, `reconcile` and `reviewCSV`. It keeps location totals as big integers. Use an explicit string conversion before serializing them as JSON.

[Check what a filtered table actually exports](pos/). A browser experiment uses synthetic rows to show how a seven-record inventory summary can become two rows, or keep seven rows while dropping the location column.

[MIT license](LICENSE). All examples use fictional data.

[Check your quantity mapping with a one-row example](current/). Twelve on hand, ten available and ten on the shelf still require a two-unit review. The free checker now rejects more incompatible standard headings, including Chinese labels for proposed edits and commitments. Confirm unfamiliar custom headings with whoever supplied the data.
