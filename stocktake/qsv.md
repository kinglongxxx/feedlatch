# Four empty counts, two different jobs

A left join can leave an empty count when a counter skips the quantity **or** the entire record. Number the floor export before joining. A retained number tells the reviewer which record to reopen. A missing number tells them to check the scope of the export or scan the item.

Run the commands below from `stocktake/fixtures` with [qsv](https://github.com/dathere/qsv). Tested with qsv 29.0.0 on fictional data. [Books](fixtures/stocktake-expected.csv) and [floor](fixtures/stocktake-counted.csv) each have nine records and a header. Each SKU appears at most once per location in each file. The exports represent one frozen moment and use whole units. No files are modified.

## Why two keys matter

```sh
qsv join SKU stocktake-expected.csv SKU stocktake-counted.csv | qsv count
qsv join SKU,Location stocktake-expected.csv SKU,Location stocktake-counted.csv | qsv count
```

The inner joins return 8 and 6. Both files list one lamp SKU in two locations. Joining by SKU alone invents two cross-location pairs. Adding the location removes those pairs. The exact matches still omit unmatched records on both sides.

## Carry a record number

The header counts as record 1. Enumerate the unfiltered data, then select positions 1–3 from the books and 6–7 from the floor. The positions depend on the exact column order of these samples. For other exports check the schema before selecting positions. A CSV record may span several text lines.

```sh
qsv enum --start 2 -c FloorRecord stocktake-counted.csv |
  qsv join --left SKU,Location stocktake-expected.csv SKU,Location - |
  qsv select 1,2,3,6,7 |
  qsv search -s Counted '^$'
```

| SKU | Location | Expected | Counted | FloorRecord | Follow up |
| --- | --- | ---: | --- | ---: | --- |
| TRAY-040 | West | 6 | | 5 | Reopen record 5 and ask for an actual count. |
| HOOK-007 | East | 20 | | | Confirm coverage at East. |
| 00124 | East | 8 | | | Look for a code stripped of its leading zeros. |
| Vase-102 | West | 4 | | | Check capitalization at the source. |

Two explicit zeros also deserve different treatment. `DESK-110` has 0 against 3, while `BOWL-026` has 0 against 0. Check the floor records that the left join missed as well.

```sh
qsv join SKU,Location stocktake-expected.csv SKU,Location stocktake-counted.csv |
  qsv select 1,2,3,6 |
  qsv search -s Counted '^0$'
qsv enum --start 2 -c FloorRecord stocktake-counted.csv |
  qsv join --right-anti SKU,Location stocktake-expected.csv SKU,Location -
```

The second command returns `124`, `VASE-102` and `RUG-308` at records 7, 8 and 9. Two resemble codes on the previous list. Keep the keys separate until the original labels have been checked.

## Limits

These commands illustrate evidence collection only. On real files, stop for blank identifiers, repeated SKU/location keys, invalid quantities or mismatched cutoffs. A repeated pair can multiply results. Investigate duplicate scans before deciding whether they can be added. Check whitespace first because qsv join trims leading and trailing spaces. Treat identifiers as text. Never send the joined rows into a stock updater.

For comparison, the [review CSV](fixtures/review.csv) from the [local example](README.md) lists two short, one over, four uncounted and three unknown pairs. The [browser example](https://feedlatch.pages.dev/stocktake?demo=1&src=github) loads the same fictional inputs. It does not need qsv.
