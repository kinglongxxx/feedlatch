# Physical inventory review for n8n

**Using an earlier copy from a template library?** Get the [updated workflow and mapping checks](https://github.com/kinglongxxx/feedlatch/releases/tag/stocktake-v1.0.1). Prior versions can accept a proposed stock value in place of the current balance. Check your six mappings before relying on any earlier results. The [one-row example](../stocktake/current/) shows how ten available and ten counted can conceal a two-unit shortage.

The standalone workflow is [reconcile-stocktake-by-location.json](reconcile-stocktake-by-location.json). See [instructions and the worked example](reconcile-stocktake-by-location.md) and [the MIT notice](reconcile-stocktake-by-location.LICENSE).

## Which rows need a recount?

Start with the [example worksheet](fixtures/review.csv). `LAMP-204` totals 19 on both sides. Check East and West separately before investigating a transfer. For three other lines the next step depends on the evidence.

| Item | Physical count | Next step |
| --- | --- | --- |
| DESK-110, East | 0 entered | Recount the three-unit shortage. |
| TRAY-040, West | Row present, quantity blank | Get the missing quantity. |
| HOOK-007, East | Row missing | Check whether the shelf was in scope. |

[Open the same example in a browser](https://feedlatch.pages.dev/stocktake?demo=1&src=workflow). The workflow and its CSV and JSON exports are free for commercial use under the MIT license.

For a separate client deliverable, [preview the ten review rows with your own heading](https://feedlatch.pages.dev/report?case=count&src=workflow). The example uses fictional data. To evaluate your own files, select the original stock export and count again. No records are transferred from n8n. The report editor is free for private evaluation. Business use is covered by the optional [Agency Kit](https://feedlatch.pages.dev/kit?src=workflow#license), $299 once per business for 1.x.

## Source and repeatable tests

The source includes a JavaScript adaptation of the original MIT stocktake parser and reconciliation logic, an n8n Code node adapter, the graph builder and fictional CSV fixtures. This standalone version uses Node's built-in Buffer for text sizing and lowers the per-file caps to 1 MiB and 5,000 records. No packages are needed for the build and unit tests. Use Node.js 22 or newer in this folder.

```sh
node build.mjs
node --test workflow.test.mjs
```

The tests execute the embedded JavaScript with a minimal input harness and check the exported graph, download metadata, exact sample worksheet, corrected and stopped counts, column selection, file limits, integer precision and potentially ambiguous spreadsheet identifiers. They do not start an n8n instance.

For a separate runtime check, import the inactive workflow into a clean, private n8n test instance. Run the default example first. Replace only the text in `countedCsv` with [corrected.csv](fixtures/corrected.csv) to obtain **agrees**, then with [duplicate.csv](fixtures/duplicate.csv) to obtain **stopped**. In each run, check both final nodes and their binary outputs. The original worksheet is [fixtures/review.csv](fixtures/review.csv).

For the catalog contribution, only the matching JSON, Markdown and LICENSE files belong in the ecommerce workflow directory. The proposed single CSV row is in [catalog-row.csv](catalog-row.csv). Keep the builder, fixtures and tests together with the source distribution.

## Runtime verification

On 31 December 2026 the n8n 2.50.23 CLI on Node.js 24.24.0 imported the JSON into an isolated SQLite instance. The exported name, nodes, connections, settings and inactive flag matched the source. All five workflows remained inactive. The local sandbox allowed the JavaScript broker on a single loopback port. The CLI warned that the optional Python runner was unavailable. The workflow uses JavaScript only.

| Synthetic input | Status | Review rows |
| --- | --- | ---: |
| Default example | review | 10 |
| Corrected count | agrees | 0 |
| Duplicate pair | stopped | 1 |
| Invalid quantity | stopped | 1 |
| Custom headers with large numbers and a formula-like SKU | review | 2 |

A separate component run used n8n-core 2.50.21, n8n-workflow 2.50.16, n8n-nodes-base 2.50.20 and @n8n/task-runner 2.50.21. An offline adapter supplied task data to the official JavaScript runner. All ten stored files matched their CLI counterparts byte for byte. The default JSON is 835 bytes. Its accompanying 1,801-byte CSV matches the original sample worksheet. These checks cover CLI and component execution. The browser editor, n8n Cloud and n8n 3.x were outside the test.

## Update for quantity mappings

An additional check on the same CLI used two inactive copies and the [Chinese one-row example](../stocktake/current/). With the expected quantity set to 现货（当前）, the workflow reported one row and two units short. With the expected quantity set to 现货（新值）, execution stopped with a mapping error. Older downloads can lack this check. Use the current JSON for new tests. Recheck any prior work where proposed, committed or sellable stock might have been mapped to either quantity. Use only a separate physical observation for the count.
