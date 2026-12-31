# 分批盘点时，选了五个货号，交回四行，哪两个还得补数？

仓库有六种物料。领班本轮勾选五种，交回的纸单录了四行。这里有三个不同的数。用哪一个来检查有没有漏盘？

对照[本轮任务](assigned.csv)和[交回的记录](returned.csv)。两张表的观察时点都是上午 11 点。数据完全虚构，地点 W1-B01 表示一仓一个货位，按件、无批次、无序列号。D 只在[全仓基准](all.csv)里。

| 物料 | 11 点账面 | 本轮任务 | 交回记录 | 下一步 |
| --- | ---: | --- | --- | --- |
| A | 10 | 已选 | 10 | 该时点相符。中午还要核对一笔出库。 |
| B | 3 | 已选 | 0 | 已清点，少 3 件。复查是否拿错货位。 |
| C | 4 | 已选 | 有行，数量空白 | 找盘点人补数。 |
| D | 7 | 未选 | 无行 | 本轮不催盘。另查后续任务是否覆盖它。 |
| E | 0 | 已选 | 2 | 多 2 件。只筛正库存会漏掉这个任务。 |
| F | 1 | 已选 | 无行 | 确认该行是否漏录，或纸单尚未交回。 |

**本轮有 5 项任务，3 项明确给数，2 项未确认。** 把交回的 4 行都当成已盘，会多算 C。把仓库的 6 行当作本轮范围，会把 D 误报成漏盘。B 和 E 各自复核，不相抵。

## 在本地验证

从仓库根目录运行 Node.js 22.18 或以上版本。无额外依赖。[五项检查](../scope.test.mjs)只读仓库中的样例。

```sh
node --test stocktake/scope.test.mjs
node stocktake/run.mjs stocktake/scope/assigned.csv stocktake/scope/returned.csv
node stocktake/run.mjs stocktake/scope/all.csv stocktake/scope/returned.csv
```

两次对表分别返回 4 条、5 条待核记录，退出码均为 2。第二次多出 D。若任务外的 D 反而有实盘结果，应单列核对来源，不能悄悄把它剔除。把 C 直接填成账面的 4 会让相符行从 1 增至 2，却没有新增观察证据。

## A 什么时候出库会改变结论

只看 A 的另一张记录。9 点账面 10，11 点实盘 10，12 点账面 8。假定仓库未冻结，数量按实物交接时间核对，账面两端可比。

| 现有凭证 | 推到 11 点的预计数量 | 从实盘推到 12 点 | 后续处理 |
| --- | ---: | ---: | --- |
| 11 点 20 出 2 件 | 10 | 8 | 三处核对都相符，仍需确认流水完整。 |
| 10 点 20 出 2 件 | 8 | 10 | 11 点实物比预计多 2 件，回查交接与实盘。 |
| 空流水表 | 10 | 10 | 期初也推不到 8，检查漏记或其他业务。 |
| 11 点整出 2 件 | 未算 | 未算 | 只有分钟精度，先查先后顺序。 |

这些是独立的情形。**不要把推算结果写回原始盘点单。** 没有时间戳、凭证不完整、需要金额估值或库存单位不一致时，先保留原始记录并交给主管处理。

## 与柠檬 ERP 现有流程的对应关系

[分批选择的公开需求](https://github.com/MakeSomeFakeNews/lemon-erp/issues/123#issuecomment-6940738318)及其[维护者答复](https://github.com/MakeSomeFakeNews/lemon-erp/issues/123#issuecomment-6941448361)说明了为什么单独保存本轮清单有用。以下按 980053f 版本源码核对。

- [明细表单](https://github.com/MakeSomeFakeNews/lemon-erp/blob/980053fc0ff74568a4a39f95bc23024b1a6bc2e7/lemon-web/src/components/wms/CheckForm.vue#L229-L236)分别统计已数和有差异的行，同一仓库还要区分库位、物料和批次。[物料展开](https://github.com/MakeSomeFakeNews/lemon-erp/blob/980053fc0ff74568a4a39f95bc23024b1a6bc2e7/lemon-modules/lemon-wms/src/main/java/com/lemon/erp/modules/wms/service/WmsCheckService.java#L212-L250)可能带出多个库存位置，也可带出零账面行。实际核对时以展开后的任务明细为准。
- [确认校验](https://github.com/MakeSomeFakeNews/lemon-erp/blob/980053fc0ff74568a4a39f95bc23024b1a6bc2e7/lemon-modules/lemon-wms/src/main/java/com/lemon/erp/modules/wms/service/WmsCheckService.java#L462-L512)区分空白与已填数量，并检查重复位置。上表的 C 和 F 描述外部纸单回收阶段，没有尝试提交一张缺数的单据。
- [实际调整](https://github.com/MakeSomeFakeNews/lemon-erp/blob/980053fc0ff74568a4a39f95bc23024b1a6bc2e7/lemon-modules/lemon-wms/src/main/java/com/lemon/erp/modules/wms/service/WmsCheckService.java#L384-L406)读取当时的账面。若启用冻结，还应遵守[普通出入库的冻结检查](https://github.com/MakeSomeFakeNews/lemon-erp/blob/980053fc0ff74568a4a39f95bc23024b1a6bc2e7/lemon-modules/lemon-wms/src/main/java/com/lemon/erp/modules/wms/service/StockService.java#L161-L170)。本例出库时间对照仅适用于未冻结的情形。

这里仅做独立的业务算例，未安装或运行 ERP，也未接入商户数据。样例工具不能代替按批次、序列号或小数数量进行的原系统校验。输入为外部构造的 CSV。公开代码按 [MIT 许可](../../LICENSE)使用。
