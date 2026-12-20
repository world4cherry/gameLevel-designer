# M1 总复审与 R10 准备 · 拟提交清单

基于 `be37fdc`，共 6 组 21 个文件。清单用于负责人审阅，尚未暂存或提交。分组以变更意图为准。文档跨组链接在第六组后统一核验。

## 1 · `fix(r06): 修正排齐、锚点和静止判定的浮点端点误拒`

在计算差值和向量模长后处理双精度舍入，保留零容差与原始比较符的语义。为整排偏差、净距、角度、笔杯位置、线速和角速补充端点及超限测试。

- 新增 [workshop/capabilities/geometry.ts](../workshop/capabilities/geometry.ts)
- 修改 [workshop/capabilities/row.ts](../workshop/capabilities/row.ts)
- 修改 [workshop/capabilities/rules.ts](../workshop/capabilities/rules.ts)
- 修改 [workshop/capabilities/rules.test.ts](../workshop/capabilities/rules.test.ts)
- 修改 [workshop/tools/m1-review.test.mjs](../workshop/tools/m1-review.test.mjs)

## 2 · `test(m1): 补齐越杯、回轨中断与追拍顺序回归`

为第 6 修订单列双输入越杯入筒，记录轨迹和版本，保留第 4 修订低位阻挡检查。用现有生产数据覆盖 18 步返回、边缘相交、异常目标和三个种子的两种击打顺序。

- 修改 [workshop/tools/desk-drag.mjs](../workshop/tools/desk-drag.mjs)
- 新增 [workshop/tools/m1-boundaries.test.mjs](../workshop/tools/m1-boundaries.test.mjs)

## 3 · `docs(r10): 提交生产复用架构和工具链评审意见`

记录能力组合、隐藏依赖、保护边界、目录登记及发布入口差异。按实际演练和三关画面列出工具与体验改进项。

- 新增 [reports/r10-architecture-review.md](../reports/r10-architecture-review.md)
- 新增 [reports/r10-production-readiness.md](../reports/r10-production-readiness.md)

## 4 · `docs(r10): 细化十项复用需求、验收设计及分工计划`

对照既有 A10、P01–P05、G04–G06 和 T01–T02，列明正反检查、证据、失败处置和八批拟实施安排。方案待负责人确认。

- 新增 [11-R10游戏生产复用能力需求规格.md](../11-R10游戏生产复用能力需求规格.md)
- 新增 [12-R10游戏生产复用能力验收标准.md](../12-R10游戏生产复用能力验收标准.md)
- 新增 [13-R10游戏生产复用能力开发计划.md](../13-R10游戏生产复用能力开发计划.md)

## 5 · `docs(m1): 汇总同版回归、三关验收矩阵与独立复审`

将干净检出、首次修复及最终修复分别列证。归档公开构建摘要、回归范围、独立结论、工作台记录保护与未满足项。

- 新增 [reports/m1-acceptance-matrix.md](../reports/m1-acceptance-matrix.md)
- 新增 [reports/m1-final-review.md](../reports/m1-final-review.md)
- 新增 [reports/m1-final-review.json](../reports/m1-final-review.json)

## 6 · `docs(plan): 更新产品与验收口径及后续任务排期`

增补 M1 同版检查和 R10 方案索引，修订计划与职责，交付导航和按提交分组的清单。M0 收尾、P01 和新关继续暂缓。

- 修改 [01-产品需求.md](../01-产品需求.md)
- 修改 [02-验收标准.md](../02-验收标准.md)
- 修改 [05-后续工作任务计划.md](../05-后续工作任务计划.md)
- 修改 [06-游戏开发团队.md](../06-游戏开发团队.md)
- 修改 [README.md](../README.md)
- 新增 [reports/m1-r10-commits.md](../reports/m1-r10-commits.md)

## 范围与提交后核对

- 排除本机缓存、独立断言与故障副本、原始轨迹、截图、包体、演练库和负责人信息。生产关卡、解法、反例、资源与候选目录均不变。
- 提交获批后按上列路径逐组暂存，核对差异与最终文件集，重新绑定新提交的构建和四套回归。推送及 R10 开发按负责人后续指令执行。
- [验收报告](m1-final-review.md)记录各套构建的适用范围。当前的未提交复测记录不能改写为后续提交的干净证据。
