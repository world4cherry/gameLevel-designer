# 第四批 4.5、4.6 分 COMMIT 清单

以 `f574e2d` 为基线，共 69 个文件，拟分 10 次提交。以下标题和备注均为建议，待负责人确认后再执行。清单自身归入第 10 组。

## 01 · 登记 f574e2d 正式回归及触摸偏移首败（2 个文件）

记录远程检出、历史回放中断与完整复跑、独立 QA、隔离交接和恢复。保留偏移检查 87/90 的原始结论。

- 新增 `reports/r11-clean-f574e2d.json`
- 新增 `reports/r11-clean-f574e2d.md`

## 02 · 更新第四批退回返修与体验验收范围（9 个文件）

明确双轮样例、工作台决定与体验记录、独立复核及暂缓事项。

- 修改 `01-产品需求.md`
- 修改 `02-验收标准.md`
- 修改 `05-后续工作任务计划.md`
- 修改 `06-游戏开发团队.md`
- 修改 `14-R10正式生产交接需求与验收.md`
- 修改 `15-R11AI自主制关需求与验收.md`
- 修改 `16-R10与R11联合开发计划.md`
- 修改 `17-第四批制作与审批需求验收.md`
- 新增 `18-第四批退回返修与体验验收.md`

## 03 · 修正移动目标首次转向后的偏移采样时机（2 个文件）

在稳定刷新时限制过晚外推，保留漂移校正和匀速回退。增加连续转向及持续直线测试，维持实收判据。

- 修改 `workshop/tools/replay-browser.test.ts`
- 修改 `workshop/tools/replay-browser.ts`

## 04 · 补齐作者诊断、授权字段与两阶段复测（14 个文件）

按脱敏意见检查实际差异，记录失败分层、响应和移交。接收端核对原种子局部重放、完整全检和原始材料。

- 修改 `workshop/tools/TASK-DELIVERY.md`
- 修改 `workshop/tools/handoff.test.ts`
- 修改 `workshop/tools/handoff.ts`
- 修改 `workshop/tools/kit-boundary.mjs`
- 修改 `workshop/tools/kit-boundary.test.ts`
- 新增 `workshop/tools/kit-diagnosis.test.ts`
- 新增 `workshop/tools/kit-diagnosis.ts`
- 修改 `workshop/tools/kit-launch.mjs`
- 修改 `workshop/tools/kit-refresh.ts`
- 新增 `workshop/tools/kit-repair.ts`
- 修改 `workshop/tools/kit-task.ts`
- 修改 `workshop/tools/kit.ts`
- 修改 `workshop/workbench/catalog/handoff.ts`
- 修改 `workshop/workbench/catalog/intake.test.ts`

## 05 · 绑定工作台父事件、角色证据与报告重出（16 个文件）

按批准交件定位父决定，防止跨批覆盖，复导找回原批。重出绑定原报告、计划和索引，复核新旧回执。

- 修改 `workshop/tools/handoff-register.ts`
- 修改 `workshop/tools/runs.ts`
- 修改 `workshop/workbench/catalog/README.md`
- 修改 `workshop/workbench/catalog/approved.test.ts`
- 修改 `workshop/workbench/catalog/approved.ts`
- 修改 `workshop/workbench/catalog/audit.ts`
- 修改 `workshop/workbench/catalog/index.ts`
- 新增 `workshop/workbench/catalog/production.ts`
- 修改 `workshop/workbench/catalog/snapshot.ts`
- 修改 `workshop/workbench/records/store.test.ts`
- 修改 `workshop/workbench/records/store.ts`
- 修改 `workshop/workbench/server.ts`
- 修改 `workshop/workbench/shared/reports.ts`
- 修改 `workshop/workbench/shared/types.ts`
- 修改 `workshop/workbench/start.ts`
- 新增 `workshop/workbench/verify-reissue.mjs`

## 06 · 核对已登记的退回事件并签发脱敏指令（3 个文件）

校验原基座、反例集合和父子身份，分离内部原文与作者公开单，拒绝错误事件、敏感路径及多余字段。

- 修改 `workshop/tools/handoff-cli.ts`
- 新增 `workshop/workbench/authorize.test.ts`
- 新增 `workshop/workbench/authorize.ts`

## 07 · 展示双版对照与无提示试玩手记（8 个文件）

分列自检、集成、独立和人工结果。支持八项体验、未采集值、冲突保稿、历史导出和重出对照。

- 新增 `workshop/workbench/repair-browser.mjs`
- 修改 `workshop/workbench/ui/decision.tsx`
- 修改 `workshop/workbench/ui/details.test.tsx`
- 修改 `workshop/workbench/ui/evidence.tsx`
- 新增 `workshop/workbench/ui/experience.tsx`
- 修改 `workshop/workbench/ui/main.tsx`
- 修改 `workshop/workbench/ui/runtime.ts`
- 修改 `workshop/workbench/ui/style.css`

## 08 · 按修订保留生产时间线和返修归因（3 个文件）

补齐首次可玩证据及独立回执、人工待验节点，区分完整复测、代改与有证据的自主修复。

- 修改 `workshop/tools/BATCH-METERING.md`
- 修改 `workshop/tools/ledger-batch.test.ts`
- 修改 `workshop/tools/ledger.ts`

## 09 · 串联隔离样例两轮退回重送和审批演练（8 个文件）

使用原批准、工作台真实批次与合成退回生成授权任务，复核交件和三组矩阵，提供可重复运行的命令。

- 修改 `workshop/H10.md`
- 修改 `workshop/experiments/h10-approval.mjs`
- 修改 `workshop/experiments/h10-author.sh`
- 新增 `workshop/experiments/h10-cycle.ps1`
- 修改 `workshop/experiments/h10-flow.mjs`
- 新增 `workshop/experiments/h10-review.mjs`
- 新增 `workshop/experiments/h10-timeline.mjs`
- 修改 `workshop/tools/HANDOFF-APPROVAL.md`

## 10 · 登记 4.5、4.6 候选回归和独立终审（4 个文件）

更新项目入口、验收报告、机器证据和本次分提交清单，区分工程验证与待确认事项。

- 修改 `README.md`
- 新增 `reports/r11-stage46-commits.md`
- 新增 `reports/r11-stage46.json`
- 新增 `reports/r11-stage46.md`

## 排除范围

未纳入原有团队确认稿 MD 和 DOCX、reports/ai-author-review-20261220、workshop/experiments/christmas 和 christmas3d。隔离检出、私有交件、回放原件、体验站点、缓存与依赖均不提交。未更改正式关卡、验收决定、Git 暂存区或历史。
