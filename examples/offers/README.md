# Two reports, five offers, five questions

**A seller-fulfilled listing went from zero units to seven. Was a restock approved?** Another listing dropped from six to zero. A row-count check says both files have five entries. It misses both changes, a shifted decimal point and a change of assortment.

This is an independent, local review for Amazon merchants who already have two **Inventory Reports**. It uses the tab-separated fields documented for [GET_FLAT_FILE_OPEN_LISTINGS_DATA](https://developer-docs.amazon/sp-api/docs/report-type-values-inventory). The [earlier](approved.tsv) and [later](later.tsv) extracts are reduced, fictional UTF-8 files with a byte order mark. All references and prices are invented. The tool has never been connected to a seller account. It reads local reports only and cannot tell whether an offer was buyable, who changed a quantity or whether an order occurred.

## Try it with no store data

From the repository root with Node.js 20+ installed, run the following. Both commands use the [local script](check.mjs) and [MIT engine](../../engine.mjs) without installing any dependencies.

```sh
node --test tests/offers.test.mjs
node examples/offers/check.mjs --demo
```

The example intentionally exits **2**. The report contains five findings. File record numbers count the header as 1.

| Earlier → later record | SKU | Observation | Check before taking action |
| --- | --- | --- | --- |
| 2 → 2 | 000124 | 49.00 → 4.90 | Confirm currency, standard price and any approved promotion. |
| 3 → 3 | CLAY-02 | 6 → 0 | Match orders and feed acknowledgments to the export times. |
| 4 → 4 | STAND-9 | 0 → 7 | Ask for the receipt or approved relist. Check whether a later update replaced an earlier one. |
| 6 → absent | CAP-5 | Missing in the later file | Verify the report covers this offer before assuming it was removed. |
| absent → 6 | PIN-6 | New in the later file | Verify the intended SKU and ASIN before treating this as a replacement. |

TRAY-04 drops from 20 to 18. It triggers no flag because both quantities stay positive. Two different SKUs in the sixth records stay separate. The script does not try to match them by row number.

## Check two real snapshots locally

1. Confirm the same seller, store, currency, scope and units on both sides. Use a single merchant-fulfilled (FBM) assortment that you can verify independently. The columns alone cannot establish that scope. Skip mixed fulfillment, FBA, multiple locations, partial changes, physical counts and All Listings Reports. Check export freshness, filters and time zones.
2. Keep the two original files in a private folder. Use plain filenames ending in `.tsv` or `.txt`. Do not upload merchant files to a public issue or paste rows into a chat. Work inside the folder and supply the full path to the script.
3. Confirm unquoted UTF-8 TSV with exact English headers `sku`, `asin`, `price`, `quantity`. Column order is flexible. `Business Price`, quantity tiers and other columns are ignored. One row per SKU, ten alphanumeric ASIN characters, a nonnegative integer quantity and a positive decimal standard price are required. No embedded tabs or blank lines. Limit per report is 5 MiB and 50,000 data records. Do not convert a blank quantity to zero.
4. Only when scope is confirmed, run this command. Substitute the actual script path.

```sh
node /path/to/feedlatch/examples/offers/check.mjs --same-store-fbm earlier.txt later.txt
```

The result goes to standard output as JSON and contains identifiers. Keep it private. Read data as untrusted text. Do not use any output as a store upload or instruction to change a listing.

| Exit | Interpretation |
| --- | --- |
| 0 | None of the selected flags fired. Review other business rules separately. |
| 2 | Review the findings with the operator. Check `omitted` before using the list. At most 5,000 findings are included. |
| 3 | Stopped. Check the error on standard error. Invalid quantities, duplicate SKUs or a change of ASIN on the same SKU stop the run. |

Both directions across zero, price changes of at least 25% relative to the earlier price, missing and new SKUs, a row-count fall of at least 20% and unchanged mapped values are flagged. An unchanged file calls for a freshness check and may be legitimate. Items missing in **both** reports cannot be detected.

## Related tools

This example is free under the [MIT license](../../LICENSE). The [general browser checker](https://feedlatch.pages.dev/check?demo=1&src=github) has a different scope. Use the script above when checking for returns above zero and ASIN changes. For agencies that also review supplier files, a [sample branded client report](https://feedlatch.pages.dev/report?src=github) shows the separate paid reporting workflow. The reporting kit does not include this Amazon-specific comparison.
