# R12 第四批成果复评后待确认清单

基线为已推送至 main 的 fbe1854，前一批十笔不在本清单内。共 5 笔、14 个文件，其中修改 10 个、新增 4 个。下列 A 和 M 为拟提交状态。本轮未暂存，待负责人确认后再提交。构建包、浏览器原图、演练档案和临时副本不入库。

## 1. 作者包｜按原始完整清单重打包并区分交接与备份

逐文件核对说明、依赖、测试模板及固定文件，保留原清单。文档引导跨机验收只传受信移交件。共 3 个文件。

- M `workshop/author/tools/pack.mjs`
- M `workshop/author/docs/EXPORT.md`
- A `workshop/tools/author-repack.test.mjs`

## 2. 批验决定｜缺证时保留退回并锁定已关联旧修订

按最新决定投影批准与退回，禁止已审核输出消失后从头执行。补充旧批准恢复和返修关联反例。共 2 个文件。

- M `workshop/workbench/batch/review.ts`
- M `workshop/workbench/batch/review.test.ts`

## 3. 失败归类｜分清未送达和反例观察不足

根据结构化诊断识别技术受阻，保留真实误抓、意图不符、正向超时及混合失败。共 2 个文件。

- M `workshop/workbench/batch/evidence.ts`
- M `workshop/workbench/batch/evidence.test.ts`

## 4. 批验演练｜验证缺收据、断链、输出消失及恢复

在新演练目录构造三种缺证，恢复后比对完整状态，明确重启时批次编号不得复用。共 2 个文件。

- M `workshop/experiments/check-desk-holds.mjs`
- M `workshop/experiments/R12-45.md`

## 5. 复评交接｜登记正式版回归与第四批整改候选

保留首败、原始证据摘要和复测记录，列明工程适用范围、交付物及后续安排。共 5 个文件。

- M `05-后续工作任务计划.md`
- M `21-R12工坊发行与AI生产可靠性专项.md`
- A `reports/r12-clean-fbe1854.json`
- A `reports/r12-clean-fbe1854.md`
- A `reports/r12-review-commits.md`
