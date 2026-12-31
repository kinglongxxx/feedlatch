# Eight top-20 lists, 142 recount jobs

A store and a yard need a second physical count. The supervisor wants the twenty largest shortages and overages at each location, once by units and once by value. A picker needs one job for each item at each location. How many sheets should the supervisor print?

The [synthetic input](dispatch-9600.csv) deliberately mirrors the same 4,800 item codes across two locations. It contains 9,600 item-location rows. This symmetry makes an incorrect key easy to spot. Real stores will have different overlaps and ties.

## Reproduce the result

Run from the root of the repository with Python 3.9+ and SQLite 3.25+ using the standard library. The [reader](check.py) verifies the exact fixture and loads it into an in-memory database. It reads no customer files. The [query](ranks.sql), [tests](test_ranks.py) and synthetic data are available under the repository's MIT license.

```sh
python3 -B stocktake/ranks/check.py
python3 -B stocktake/ranks/test_ranks.py
```

| Selection rule | List places | Distinct item and location pairs | Sheets of up to eight, one site per sheet |
| --- | ---: | ---: | ---: |
| Cap each list at 20, use file order for ties | 160 | 142 | 18 |
| Include every tie at the cutoff | 180 | 160 | 20 |

The first run sends 71 jobs to each site. Grouping by item code alone across the two sites would leave just 71 jobs in total. A different file could produce very different counts.

## Trace one code

Count the header as record 1. Code `0001689` appears at Store on record 691 and at Yard on record 5491. Each site is short 89 units. In this example both sites have the same negative extended value of 22,962.00. The code occupies four places across the lists. It needs two visits.

The SQL uses `UNION ALL` so both reasons survive. It assigns places **within each location and list** before collapsing duplicates. The grouping key below is valid because the fixture enforces one row per item per location. Check whether a real file also needs a bin, lot, owner or serial number in its key.

```sql
SELECT location, sku, min(place) AS best_place, count(*) AS slots
FROM places
WHERE place <= 20
GROUP BY location, sku;
```

## Choose a tie rule before printing

At Store, six items are each short 86 units. They occupy positions 19 through 24 in file order. A strict limit selects the first two from that group. A supervisor who wants all six can rank by score alone and include all tied positions. Keeping the record number inside the second window would break the tie.

```sql
row_number() OVER (PARTITION BY location, bucket ORDER BY score DESC, src)
rank()       OVER (PARTITION BY location, bucket ORDER BY score DESC)
```

File order is reproducible only with the same input order. If records may be reshuffled, agree on a stable secondary key. Keep a log of decisions about items deferred to the next pass.

## Account for the rest

Of 9,600 input rows, 7,008 match, 96 have no count, and 2,496 have a quantity difference. The first run selects 142 and leaves 2,354 mismatches for a later decision. Missing counts still need follow-up. Neither a blank count nor a blank value means zero.

The file uses a single currency, consistent stock units, and one cutoff. A signed extended amount is supplied directly. The reader converts it to integer cents. Of the 2,496 differing rows, 96 have no amount. For instance, record 200 is 87 units over and ranks 13th for quantity at Store. It enters neither value list. The query never invents a unit cost.

The demo answers a scheduling question. It cannot verify the underlying movement history, authorize an adjustment or establish a loss. If using paper, record who took each sheet and check it back in before replacing it.

## Optional paper examples

See a [blind sheet](https://feedlatch.pages.dev/samples/blind-sample.html) and an [issue and return register](https://feedlatch.pages.dev/samples/register-sample.html) for a smaller fictional count. The separate [Recount Desk](https://feedlatch.pages.dev/sheets) browser trial can reproduce the capped example and produce printable sheets. It is part of a paid kit for business use. The SQLite example runs independently and requires no account or purchase.
