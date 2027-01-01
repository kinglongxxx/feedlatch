# FeedLatch

[中文上手指南](stocktake/zh.md) · [Check a physical count](#compare-a-physical-count-by-location) · [Handle sales during a count](#count-while-sales-continue)

**Check supplier CSVs before updating stock or prices.** A scheduled import can finish successfully even when the supplier sends an empty file, yesterday’s inventory or a misplaced decimal point. FeedLatch compares a full incoming snapshot against the last one you approved.

[Run the six-issue demo](https://feedlatch.pages.dev/check?demo=1&src=github) · [Download the offline checker](https://github.com/kinglongxxx/feedlatch/releases/download/offline-v1.0.0/feedlatch-offline.html) · [Sample CSVs](fixtures)

Need a finished workbook? [See a sample and request a $49 Excel or CSV comparison](https://feedlatch.pages.dev/service?src=github). This optional service matches two files by text ID and returns the shared rows and both sets of exceptions. The MIT checker stays free.

## Check files without installing anything

Save the **feedlatch-offline.html** release asset and open it in a current desktop browser. Choose **Risky sample** to see a 49.00 lamp drop to 4.90. Switch to **Corrected sample** for the clean file, or **Repeated feed** to see why new timestamps alone are inconclusive. Use **My files** for a pair of full snapshots. The [single-file edition](portable/) has no tracking, server or runtime dependency.

Prefer a library? The ES module runs locally in a modern browser or Node.js. It has no package dependencies, never contacts a server and has no access to your shop. You decide what to do with the result.

## Compare two merchant-fulfilled offer reports

Two Amazon Inventory Report extracts each have five rows. Which SKU went from zero to seven, which disappeared and which price fell 90%? Try the [free local offer check](examples/offers/) with fictional TSVs. It checks both directions across zero and stops if an existing SKU changes its ASIN. No account connection or listing updates.

## Compare a physical count by location

One lamp has 19 units on the books and 19 on the floor. East is short two and West has two extra. The [stocktake example](stocktake/) catches both differences, keeps an explicit zero separate from a missing scan and flags possible lost leading zeros. [Try the example in the browser](https://feedlatch.pages.dev/stocktake?demo=1&src=github) · [Watch the 24-second tour](https://feedlatch.pages.dev/demo?src=github).

![Two warehouses show opposite differences with identical totals](media/two-locations.png)

The [counting worksheet](stocktake/fixtures/stocktake-counted.csv) and [system export](stocktake/fixtures/stocktake-expected.csv) contain fictional data. Keep your own data private. For one file per supplier with a single row per SKU, use the original comparison engine instead.

[中文版库存与供应商对表](https://feedlatch.pages.dev/zh?src=github) · [边营业边盘点](https://feedlatch.pages.dev/zh-count?src=github) · [用虚构数据试做中文客户报告](https://feedlatch.pages.dev/zh-report?src=github)

### Which findings belong on a second count?

The two files above give **ten findings**. How many lines should go onto a blind recount?

| Recipient | What to send |
| --- | --- |
| East counter | `LAMP-204` and `DESK-110`, with blank spaces for quantity and time |
| West counter | `LAMP-204`, again with no expected quantity |
| Supervisor | Four unconfirmed counts and three rows with no matching book entry |

Keep the seven unresolved rows for investigation. For example, check the label on `124` before assuming it belongs to `00124`. Record the sheet number, handout time, return time and reviewer. Recall the old sheets before issuing a revised list. You can make both lists by hand from the [sample review](stocktake/fixtures/review.csv). Never hand the private review file to a blind counter.

The separate commercial report tool has a [free private trial with these two sheets](https://feedlatch.pages.dev/desk#recount). The [Chinese exercise](https://feedlatch.pages.dev/zh-desk#recount) uses a shorter seven-finding example.

[Follow the qsv example](stocktake/qsv.md) to see why four blank cells in a left join lead to two different follow-up actions.

[Reproduce a two-site recount in SQLite](stocktake/ranks/) to see why eight top-20 lists turn into 142 tasks and how a tie rule changes the number of sheets.

## Count while sales continue

The shelf held 11 units at 11 am. Two left at 2:30 pm. The closing books show nine. Comparing the physical count directly with closing stock would suggest two extra units. The [interactive example](https://feedlatch.pages.dev/during-count?src=github) separates the movements before and after the count. Select **Matching totals** to see a case where the closing numbers agree but two earlier checks fail.

The [single-item ES module](trading-window/NOTES.md) runs offline without dependencies. Use signed, time-stamped physical movements for the same unit, item and location. Review all flags before using the results. Always confirm source completeness and any absence of movements independently. This is a read-only review.

```sh
node --test trading-window/window.test.mjs
```

For multiple items with different count times, [try Count Desk](https://feedlatch.pages.dev/batch) with four fictional item and location pairs. Three need review. The browser trial is part of the separate commercial kit. Private evaluation is free. The MIT module above runs on its own.

## Reconcile a count with a coding agent

The [reconcile-stocktake skill](skills/reconcile-stocktake/SKILL.md) includes a small Node.js 20+ runner, two synthetic input files and a scoped procedure for answering stock questions. Review the files and use the whole folder in a compatible agent. The script runs locally. Run it from a private folder with your two approved CSV or TSV files. Use file names only, without paths or links, and a new output folder name. Check your agent’s file and data-sharing settings before giving it real stock information.

Try this in a fresh directory, pointing to your copy of the runner.

```sh
node /path/to/reconcile-stocktake/scripts/run.mjs --demo --out example-review
```

Open `example-review/summary.json` for warehouse totals and `example-review/recount.csv` for source record numbers. Exit 2 means the example has exceptions. The tool refuses to overwrite an existing output directory. Ask the agent to explain which differences need a recount and which would need a transfer record to resolve.

### Can an agent use the saved report after a retry?

A first count shows 12 against 15 expected. An operator corrects the count to 15 and reruns the same command with the same output folder. The runner exits 3 because the folder exists. Both old files are still readable. An agent that opens the old summary will report a shortage of three from the previous observation.

| Run with fictional SKU W12 | Exit | Files the reviewer can use |
| --- | --- | --- |
| First count 12, fresh folder | 2 | One shortage of three |
| Corrected count 15, same folder | 3 | None from this attempt. Both files belong to the first run |
| Corrected count 15, fresh folder | 0 | One matching pair, no exceptions |
| Two lines for W12 at North, fresh folder | 3 | Duplicate diagnostics only. Comparison totals are null |
| Quantity header missing, fresh folder | 3 | No report directory |
| Blank quantity, fresh folder | 2 | One unfinished count, zero confirmed short units |

Give each attempt its own unused output name. Before citing a number, verify the exit code and the summary for **that attempt**. A stopped run never authorizes a quantity conclusion. Use a fresh folder for any corrected input and keep the original evidence. An operator still needs to confirm scope, timing and the reason for the correction.

Run the [three handoff tests](tests/stocktake-handoff.test.mjs) with Node.js 20+ from the repository root. They use six local calls with synthetic records. No agent, model, credentials or installed packages are required.

```sh
node --test tests/stocktake-handoff.test.mjs
```

## Choose a manual n8n workflow

**For a physical count**, [download the stocktake JSON](stocktake-flow/reconcile-stocktake-by-location.json) or [read the worked example](stocktake-flow/reconcile-stocktake-by-location.md). The workflow matches each SKU at each location, keeps uncounted rows separate from zero and produces a recount worksheet and a JSON summary. Both input snapshots are fictional. It uses no credentials or store connections.

[Try the same count in the browser](https://feedlatch.pages.dev/stocktake?demo=1&src=github) · [Preview a branded report for a client](https://feedlatch.pages.dev/report?case=count&src=github)

**For a supplier update**, compare the latest complete file to the last approved one.

[Download the n8n JSON](https://github.com/kinglongxxx/feedlatch/releases/download/n8n-v1.0.0/feedlatch-supplier-check.json) · [Instructions and tested versions](n8n/)

Import the template in a private test instance. The built-in snapshots produce an inspection report and an issues CSV. Change the scenario to `corrected` to see the clear branch. A successful execution can still return a hold. Check the report before passing data to any importer. The template is inactive by default and has no credentials, schedule or remote calls.

For more tools that work with local workflows, see the [ToolIndex directory](https://toolindex.org/). This project links to the directory as part of its submission. The template runs independently.

## Try it locally

From the repository root, run these commands with Node.js 20+.

```sh
node examples/compare.mjs
node --test engine.test.mjs portable/portable.test.mjs n8n/workflow.test.mjs
```

The [example](examples/compare.mjs) reads synthetic fixtures and verifies each expected result. The demo command succeeds when the checks behave as expected, including the deliberate holds.

### What the sample catches

The [approved snapshot](fixtures/baseline.csv) has ten SKUs. The [incoming file](fixtures/incoming.csv) has eight. Both parse correctly. Comparing them produces a **hold** with six issues.

| Check | Before | Incoming |
| --- | ---: | ---: |
| Rows in snapshot | 10 | 8 |
| LAMP-204 price | 49.00 | 4.90 |
| DESK-110 stock | 12 | 0 |
| TRAY-040 price | 32.00 | 40.00 |
| CHAIR-510 | Present | Missing |
| SHELF-611 | Present | Missing |

Compare the same baseline with these other files to try each result.

| Synthetic input | Status | What changed |
| --- | --- | --- |
| [approved-update.csv](fixtures/approved-update.csv) | clear | Ordinary stock and price changes |
| [new-item.csv](fixtures/new-item.csv) | review | One new SKU |
| [stale.csv](fixtures/stale.csv) | hold | New timestamps and row order, same mapped data |
| [invalid-rows.csv](fixtures/invalid-rows.csv) | hold | Blank and negative quantities, zero price, duplicate and blank SKUs |
| [header-only.csv](fixtures/header-only.csv) | hold | No data rows |

## Long SKU regression example

Run `node examples/long-identifiers.mjs` to see why 20-digit identifiers stay as strings. The two example SKUs become identical if a JavaScript number conversion runs first. With text keys, the price drop and the stockout match the right items even after reordering. See [before](fixtures/long-ids-before.csv) and [after](fixtures/long-ids-after.csv).

### Can two order IDs become one while the quantities still add up?

The [PostgreSQL to Worker test](examples/postgres-to-worker.mjs) creates two synthetic rows in PGlite and sends two different JSON encodings to a local Miniflare Worker. The numbers are small enough for a PostgreSQL `bigint`, but JavaScript rounds the second ID when it parses a JSON number.

| What the Worker reads | Rows | Unique IDs | Total units |
|---|---:|---:|---:|
| Numeric IDs | 2 | 1 | 65 |
| Text IDs | 2 | 2 | 65 |
| Text IDs, then a repeat of the first row | 3 | 2 | 105 |

Save the linked file in a fresh directory, then run these commands with Node.js 24 or later. These optional test dependencies are separate from the stock checker.

```sh
npm install --ignore-scripts --no-save @electric-sql/pglite@0.6.3 miniflare@4.20260515.0
node postgres-to-worker.mjs
```

In the SQL query, `record_id::text` inside `json_build_object` preserves the digits. Casting the whole JSON document to text only preserves its spelling on the wire. The Worker can still round numeric tokens when it reads the document. The test makes no requests to your API or database.

You can change the fictional values locally. For a test adapted to a specific mock response, FeedLatch offers an optional [US$49 API test](https://feedlatch.pages.dev/service?src=github&offer=api). Please keep real records and access details out of public issues.

## Use the module

```js
import { inspect, compare, issuesCSV } from './engine.mjs'

const approved = 'SKU,Qty,Price\n001,24,12.00\n002,10,16.00'
const proposed = 'SKU,Qty,Price\n001,0,12.00\n002,10,1.60'

console.log(inspect(proposed)) // Headers, row count, delimiter and suggested mapping
const result = compare(approved, proposed)
console.log(result.status, result.totalIssues) // hold 2
const report = issuesCSV(result)
```

For file inputs, check each file’s size first, then decode with `new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer())`. Keep the files in the browser. Display user-supplied values using `textContent`. If loading or comparison throws an error, stop the import and correct the input.

## Map columns

```js
const result = compare(previousText, incomingText, {
  previous: { sku: 'Variant SKU', qty: 'Inventory', price: 'Variant Price' },
  incoming: { sku: 'Part ID', qty: 'On Hand', price: 'Unit Price' },
  pricePct: 25,
  dropPct: 20
})
```

- `inspect(text)` returns `{ headers, rows, delimiter, mapping: { sku, qty, price } }`. A blank mapping means no unique match was found. Check the suggested columns before comparing. Both feeds should cover the same store, location, stock units and currency.
- Omitted fields use detected names. Map distinct columns in each file. SKU and quantity are required. To skip prices explicitly, use `price: ''` in both mappings. Compare full snapshots. Partial updates can look like missing items.
- UTF-8 CSV and TSV support a leading BOM, commas, semicolons or tabs, escaped double quotes and quoted multiline fields. Each file may contain up to 5 MiB, 50,000 data records and 512 columns. Empty files, malformed records and conflicting headers throw errors. Header-only files produce a hold when their columns are mapped.
- Header names and SKUs may use up to 256 UTF-16 code units. SKUs match exactly, including case and leading zeros. Quantities use 1–18 integer digits. Prices must be positive with 1–18 integer digits and up to 8 optional digits after the decimal point. Omit whitespace, signs, currency symbols and grouping separators. Price comparisons use fixed-point arithmetic.
- A price change of at least `pricePct` percent in either direction or a decrease in data rows of at least `dropPct` percent triggers a hold. Defaults are 25 and 20. Both accept up to four decimal places. A zero threshold flags any change in the corresponding direction.

## Read the result

- **hold** means investigate before importing. Other reasons include an empty snapshot, duplicate or invalid records, positive stock becoming zero, missing items and identical mapped values. A repeated feed may be legitimate. Verify its freshness. Record order and unselected fields such as timestamps do not affect that check.
- **review** means new SKUs were found with no hold conditions. Confirm the new items.
- **clear** means no configured rule fired. Files may still contain incorrect source data.

The result includes `status`, `previousCount`, `incomingCount`, `matched`, `missing`, `added`, `zeroed`, `priceFlags`, `invalid`, `unchanged`, `totalIssues` and `issues`. Presence counts use distinct nonblank SKU strings. The invalid count includes every row with an error on either side, including the first appearance of a duplicated SKU. Comparisons skip invalid pairs. Resolve invalid rows and run again before relying on counts.

Each issue has `severity`, `code`, `sku`, `field`, `before`, `after` and `detail`. The first 5,000 issues are retained, with holds first. Displayed invalid values longer than 256 UTF-16 code units are clipped. `totalIssues` covers the full input. `issuesCSV(result)` returns a UTF-8 BOM-prefixed string using CRLF, quoted fields, an apostrophe before formula-like spreadsheet values, and a notice if issues were omitted. Import the SKU column as text to preserve leading zeros in spreadsheet software.

## License

This repository is [MIT licensed](LICENSE). The separate [kit for agencies](https://feedlatch.pages.dev/kit?src=github) adds batches, per-supplier policies, staged files and branded reports under a commercial license. The JavaScript engine, fixtures and examples here work independently of that product. The [offline report editor](https://feedlatch.pages.dev/report?src=github) runs in English or Chinese without Python. Only the optional batch commands require Python 3.9 or later.

## Ask a question

[Ask about file formats or licensing without a GitHub account](https://feedlatch.pages.dev/ask?src=github). Save your link to check for a general reply. Use fictional rows. Keep live inventory, personal details and receipts private. For reproducible issues with the open modules, use this repository’s Issues tab.
