# Check supplier inventory and price CSVs in n8n

[Download the workflow JSON](feedlatch-supplier-check.json). It runs only when you click **Execute workflow**. The first run compares two synthetic snapshots, finds six issues and creates a CSV and a JSON report. It uses built-in nodes, has no credentials, calls no external services and never changes stock.

## What to send back to the supplier

In the fictional run, the lamp price falls from 49.00 to 4.90. Desk stock drops from 12 to 0. The tray price rises from 32.00 to 40.00, exactly the 25% threshold. Before accepting the new file, ask for a confirmed price list and stock count, and check why `CHAIR-510` and `SHELF-611` disappeared. The two missing rows also trigger the 20% row count threshold. Those five item changes produce six findings.

[Review the same six findings in a browser](https://feedlatch.pages.dev/check?demo=1&src=workflow) with no n8n setup. The MIT workflow and its exports are free for commercial use.

If you send reports to clients, [try a branded supplier review](https://feedlatch.pages.dev/report?case=supplier&src=workflow). The editor starts with the same fictional inputs. For a private trial with local data, select the two original snapshots again. Nothing is transferred from n8n. The editor is part of the optional [Agency Kit](https://feedlatch.pages.dev/kit?src=workflow#license), $299 once per business for 1.x. There is no charge to evaluate it privately.

## Try it in n8n

1. Create a blank workflow. Use the workflow menu and select **Import from File**. Choose `feedlatch-supplier-check.json`. Inspect the nodes before running.
2. Click **Execute workflow**. Open **Issues CSV** and download **data** in the **Binary** output. **Inspection report JSON** has the machine-readable result.
3. In **Choose CSV snapshots**, change `scenario` from `files` to `corrected`. Execute again. **Clear report JSON** should be the only output file.

A successful n8n execution means the checks ran. Read the report’s `status` before using its results.

| Scenario | Status | Issues | Expected behavior |
| --- | --- | ---: | --- |
| `files` with the original inputs | hold | 6 | Two missing SKUs, two price changes, a stockout and a 20% drop in rows |
| `corrected` | clear | 0 | All ten SKUs present and changes below the thresholds |
| `new` | review | 1 | One additional SKU |
| `repeated` | hold | 1 | Identical values despite reordered rows and fresh timestamps |
| `invalid` | hold | 5 | Missing and negative quantities, a zero price, a duplicate and a blank SKU |
| `empty` | hold | 11 | A header with no records and ten missing SKUs |

## Adapt it

Set `scenario` to **files**. In the Edit Fields node replace `approvedCsv` and `incomingCsv` with two complete UTF-8 CSV strings. Set `skuColumn`, `quantityColumn` and `priceColumn` to the exact header names used in **both** snapshots. A blank price column setting skips price checks. For built-in scenarios, restore the original approved snapshot, mapping and thresholds.

- Compare a single location and currency. Use unique SKUs, whole non-negative quantities and positive prices with a decimal point. The defaults flag absolute price changes of at least 25% and row count drops of at least 20%.
- Use small test files. The engine allows up to 5 MiB, 50,000 records and 512 columns per snapshot. n8n can impose lower execution or payload limits. Reports retain the first 5,000 issues, prioritizing holds. See `omittedIssues` in JSON.
- Keep the two branches separate. Only `status === "clear"` follows the true branch. Both `hold` and `review` go to inspection. Malformed files or invalid mappings stop execution. Leave the Code node’s error behavior set to stop.
- To integrate with an existing import, supply one item with the same fields to **Compare supplier data**. Test on a copy. Inspect the clear branch before allowing any downstream changes. The two file nodes on the inspection branch are terminal.
- **Privacy:** Input strings pasted into the workflow become part of the saved workflow. Your n8n instance can retain history, logs and binary files. The template requests no saved execution data, but instance policies can differ. Use synthetic data for sharing. Protect downloaded reports, and import SKU columns as text in spreadsheets to preserve leading zeroes.

## Compatibility

The exported workflow was imported and executed with the n8n **2.49.9** and **2.50.23** CLIs. Six scenarios also ran in a local harness using the core, workflow, built-in node and JavaScript runner packages from the **3.7.9** release. File bytes matched across all three runs for each scenario. The harness supplied the runner transport locally. The full 3.x application, editor downloads and n8n Cloud were not tested.

The Code node needs JavaScript execution enabled. No community nodes, Python runtime or extra npm modules are required in n8n. Read [verification notes](VERIFICATION.md) for package versions, test scope and reproducible checks.

MIT licensed. The standalone JSON embeds the comparison code. The remaining files let developers rebuild and check it.
