# Ten counted and ten available can still mean two short

A warehouse exports a **current on-hand balance of 12**. Two units are already committed, leaving **10 available**. A follow-up edit proposes setting the balance to 10. The count team independently finds **10 units**. Comparing either ten to the observed ten would conceal a two-unit shortage against the book balance.

| 1 row per file | Stock snapshot | Independent physical count |
| --- | --- | --- |
| English | [levels.csv](levels.csv) | [count.csv](count.csv) |
| 中文 | [levels-zh.csv](levels-zh.csv) | [count-zh.csv](count-zh.csv) |

These are fictional, reduced test files that follow the [Shopify inventory CSV field definitions](https://help.shopify.com/en/manual/inventory-and-locations/setup/inventory-csv). They are not import templates. The extra columns make it easy to choose a misleading number. The item code is text and includes leading zeros. Each file has a UTF-8 byte order mark.

From the repository root with Node 22.18+ run either command.

```sh
node stocktake/run.mjs stocktake/current/levels.csv stocktake/current/count.csv
node stocktake/run.mjs stocktake/current/levels-zh.csv stocktake/current/count-zh.csv
```

Look for one short pair, SKU 00124 at East or 东仓. The finding is on record 2 of each CSV. The command should exit 2. Check shipment timing and count coverage before acting. Rerun prior comparisons if an updated balance or committed quantity was used as the reference. For other input formats, verify the meaning of each mapped column at its source.

[Try the browser comparison](https://feedlatch.pages.dev/stocktake?src=github) · [Local test for rejecting incorrect column choices](../reconcile.test.mjs)

## 中文复核步骤

下载上面同一行的两张表，在[中文盘点页](https://feedlatch.pages.dev/zh?src=github#work)选“用我的文件”。确认账面表选择“现货（当前）”，实盘表选择“实盘数量”。东仓账面 12 件，已有订单占用 2 件，可售 10 件。实际数出 10 件，仍需复核少的 2 件。“现货（新值）”只是准备更新的数量。请核对出库记录和两张表的截止时间。以上为[库存字段说明](https://help.shopify.com/zh-CN/manual/inventory-and-locations/setup/inventory-csv)中的部分字段，数量均为虚构。
