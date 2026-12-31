# Why an all-pages CSV can still be incomplete

This is an isolated browser experiment with fictional inventory, loosely based on the English Inventory Summary in [Open Source Point of Sale 3.4.4](https://github.com/opensourcepos/opensourcepos/releases/tag/3.4.4). It exercises the table and export libraries at that revision. We did not run a store database, OSPOS itself or its access controls. Verify the actual report you receive. No store connector or write-back is involved.

## One change at a time

All four tables used a page size of three, local pagination, search, CSV export and `exportDataType: 'all'`. Each CSV was saved in a Chromium browser before spreadsheet software could reinterpret the fields.

| Synthetic input or change | Actual file | What to check |
| --- | --- | --- |
| Seven inventory records across three pages | [7 rows](books.csv) | Confirm row count, scope, units and cutoff against an independent control. |
| Same table, with Stock Location hidden | [7 rows, 9 headers](hidden.csv) | Check required headers before the join. A row-count test passes here. |
| Same table, with “Lamp” in Search | [2 rows, 10 headers](search.csv) | Clear the search and recheck filters. A header test passes here. |
| Four boundary records | [4 rows](edge.csv) | A null barcode appeared as `'-`, negative two as `'-2`, and the strings `2.50` and `12345678901234567890` retained their digits. |

Quarantine blank or placeholder IDs until verified. A literal dash could belong to a real identifier. Do not strip arbitrary characters, reuse a placeholder across products or infer a zero balance. Import barcodes as text. Fractional and negative stock need a separate workflow from the whole nonnegative counts used here. Confirm precision at the source. It may have been rounded for display.

## The two cases on the shelf

In [the model](https://github.com/opensourcepos/opensourcepos/blob/8cf716421a207f0a725fc8c9a467aa1cb5ebfb47/app/Models/Reports/Inventory_summary.php#L18-L71), the low-sell figure is the stored quantity multiplied by the number per pack. In this example, the stock unit for barcode `000874` is one case of twelve. East has two cases and the counter found two cases. Matching 24 loose units to two cases would create a spurious difference of 22. Confirm the counted unit on every line before selecting a column.

The [floor sheet](floor.csv) contains six observations. Match the books' `Barcode` and `Stock Location` to `SKU` and `Location` only after confirming the identifier mapping. This exercise compares `Quantity` with `Counted`. The two sheets describe the same cutoff. Header = record 1.

| Book record | Floor record | Result |
| ---: | ---: | --- |
| 2 | 2 | Two cases agree in East. |
| 3 | 3 | One case short in West. The counter entered zero. |
| 4 | 4 | Two lamps short in East. |
| 5 | 5 | Two lamps over in West. Check both locations. |
| 6 | 6 | The tray has a row but no quantity. Ask for the count. |
| 7 | — | No hook row. Confirm shelf coverage. |
| 8 | 7 | One bowl short. Unit cost unconfirmed. |

With the fictional assumptions of $36 per case and $18.50 per lamp, comparable shortages amount to $73 and overages to $37. Two counts and one unit cost remain unresolved. Keep the two totals separate and investigate the source records. A store's price fields, inventory valuation and corrective entries need independent approval.

## Reproduce

From the repository root with Node.js 20+ and no packages, check the four saved exports against these expectations.

```sh
node --test stocktake/pos/export.test.mjs
```

To repeat the export step, copy the [browser](browser/) directory to a private, disposable directory. In that copy, install the pinned browser packages and serve only that directory on loopback. The page uses fixed test data, never customer data. Stop the local server with Ctrl+C when finished.

```sh
npm install --ignore-scripts --no-fund --no-audit --package-lock=false --no-save jquery@3.7.1 bootstrap@3.4.1 bootstrap-table@1.27.3 file-saver@2.0.5 tableexport.jquery.plugin@1.33.0
python3 -m http.server 8954 --bind 127.0.0.1
```

Open http://127.0.0.1:8954/ and use **Export local CSV** for each example. Compare each `qa-*.csv` with the corresponding file above. The same seven fictional rows are used for the first three cases. They are in a fixed illustrative order, and the empty cost is deliberate. Do not infer the POS application's default sort order or null handling from the fixture.

## Implementation references

- [Header definitions and filters](https://github.com/opensourcepos/opensourcepos/blob/8cf716421a207f0a725fc8c9a467aa1cb5ebfb47/app/Models/Reports/Inventory_summary.php#L18-L71), [English labels](https://github.com/opensourcepos/opensourcepos/blob/8cf716421a207f0a725fc8c9a467aa1cb5ebfb47/app/Language/en/Reports.php), [formatting in the report controller](https://github.com/opensourcepos/opensourcepos/blob/8cf716421a207f0a725fc8c9a467aa1cb5ebfb47/app/Controllers/Reports.php#L1973-L2019).
- [Display precision](https://github.com/opensourcepos/opensourcepos/blob/8cf716421a207f0a725fc8c9a467aa1cb5ebfb47/app/Helpers/locale_helper.php#L377-L402), [table settings](https://github.com/opensourcepos/opensourcepos/blob/8cf716421a207f0a725fc8c9a467aa1cb5ebfb47/app/Views/reports/tabular.php#L48-L75) and [saved column visibility](https://github.com/opensourcepos/opensourcepos/blob/8cf716421a207f0a725fc8c9a467aa1cb5ebfb47/app/Views/partial/visibility_js.php#L28-L51).
- [Locked package versions](https://github.com/opensourcepos/opensourcepos/blob/8cf716421a207f0a725fc8c9a467aa1cb5ebfb47/package-lock.json). Only the relevant browser libraries were used. This independent fixture omits the surrounding application, sticky header, localization and other extensions.
