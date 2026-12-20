# R10 提交后复评及整改 · 待确认的提交清单

基线 `06e943f`。共 35 个文件，29 个修改、6 个新增。以下各组互斥。未暂存、未提交、未推送。原始回放、构建、工具包、临时脚本、QA 私有资料和演练库不入库。

## 1 · `fix(isolation): 拒绝隔离目录重叠和不合规挂载源`

检查三个目录的六种包含方向、同目录、文件和符号链接，加入启动前复验脚本及运行说明。

- 修改 `workshop/R10.md`
- 新增 `workshop/experiments/author-roots.sh`
- 修改 `workshop/tools/isolated-author.sh`

## 2 · `fix(production): 前置交件预算校验并收紧时间和用量校验`

检测空交件也必须校验的限额。安装量验收通过后再公布完整清单，拒绝日期越界及无效 token 数量。

- 修改 `workshop/tools/kit-pack.mjs`
- 修改 `workshop/tools/ledger.test.ts`
- 修改 `workshop/tools/ledger.ts`
- 修改 `workshop/tools/production.test.ts`
- 修改 `workshop/tools/production.ts`

## 3 · `fix(workbench): 区分独立复验与自检记录并修正版本说明`

仅展示已核实的独立执行号，补齐自检状态与决定页的报告关联，限制历史说明适用范围，保留旧批次身份。

- 修改 `workshop/workbench/catalog/approved.test.ts`
- 修改 `workshop/workbench/catalog/approved.ts`
- 修改 `workshop/workbench/catalog/index.ts`
- 修改 `workshop/workbench/catalog/intake.test.ts`
- 修改 `workshop/workbench/records/store.ts`
- 新增 `workshop/workbench/shared/reports.ts`
- 修改 `workshop/workbench/shared/types.ts`
- 修改 `workshop/workbench/ui/common.tsx`
- 修改 `workshop/workbench/ui/decision.tsx`
- 修改 `workshop/workbench/ui/details.test.tsx`
- 修改 `workshop/workbench/ui/evidence.tsx`

## 4 · `fix(player): 提示清场松手、等待稳定和移动目标落空`

按交互类型提供反馈，沿用原命中及判胜条件。加入取消、拖离、过期与重开检查，扩充浏览器体验对照。

- 修改 `workshop/experiments/r10-input.mjs`
- 修改 `workshop/player/input.ts`
- 修改 `workshop/player/main.ts`
- 修改 `workshop/player/player.test.ts`

## 5 · `fix(replay): 优先在转向稳定后采样精确触摸偏移`

调整取点的等待窗口，保留时限、实收坐标精判、遮挡及原矩阵。补测转向与持续匀速两条路径。

- 修改 `workshop/tools/offset.test.ts`
- 修改 `workshop/tools/replay-browser.test.ts`
- 修改 `workshop/tools/replay-browser.ts`

## 6 · `docs(r10): 登记提交版与修订版回归证据和独立复审结论`

分开登记双包、运行号、异常与整改复测，保留原失败与演练边界，附工作台体验和正式生产准备度评审。

- 新增 `reports/r10-clean-06e943f.json`
- 新增 `reports/r10-clean-review.md`
- 新增 `reports/r10-experience-review.md`
- 修改 `reports/r10-production-readiness.md`

## 7 · `docs(plan): 更新工坊复评进度、职责和后续准入计划`

更新项目入口、任务计划修订 15 及分工。后续提交、正式交接、设备验收及冻结分别决策。

- 修改 `05-后续工作任务计划.md`
- 修改 `06-游戏开发团队.md`
- 修改 `13-R10游戏生产复用能力开发计划.md`
- 修改 `README.md`
- 新增 `reports/r10-clean-commits.md`
