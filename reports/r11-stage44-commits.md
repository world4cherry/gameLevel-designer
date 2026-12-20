# 第四批 4.1–4.4 分 COMMIT 清单

以 `246158bc52` 为基线，共 60 个文件，拟分 9 次提交。以下标题和备注均为建议，待负责人确认后再执行。清单自身归入第 9 组。

## 01 · 登记 246158bc52 干净重建与第三批复评证据（2 个文件）

记录两份检出比对、187 局、90 局触摸、独立 QA、隔离接收和恢复，区分正式提交和工程演练。

- 新增 `reports/r11-clean-246158b.json`
- 新增 `reports/r11-clean-246158b.md`

## 02 · 补齐第四批制作与审批需求、验收标准和排期（8 个文件）

明确 L1–L4、I1–I3、F1–F3、P1–P3 和 Agent 分工，限定授权范围至 4.4。

- 修改 `01-产品需求.md`
- 修改 `02-验收标准.md`
- 修改 `05-后续工作任务计划.md`
- 修改 `06-游戏开发团队.md`
- 修改 `14-R10正式生产交接需求与验收.md`
- 修改 `15-R11AI自主制关需求与验收.md`
- 修改 `16-R10与R11联合开发计划.md`
- 新增 `17-第四批制作与审批需求验收.md`

## 03 · 增加布局求解、物理稳定与可操作性预检（6 个文件）

在作者侧推导模型和碰撞空间关系，输出摆放建议与风险，保留原始数据。

- 新增 `workshop/tools/LAYOUT.md`
- 新增 `workshop/tools/layout-assist.test.ts`
- 新增 `workshop/tools/layout-assist.ts`
- 新增 `workshop/tools/layout-geometry.ts`
- 新增 `workshop/tools/layout-inspect.ts`
- 新增 `workshop/tools/layout-solver.ts`

## 04 · 核验回放动作、真实输入与正反例证据（13 个文件）

校验冻结顺序、投影、时间、拖动与反例。区分提前结算和物理停滞，核对成功页和结算步。

- 新增 `workshop/tools/INPUT.md`
- 修改 `workshop/tools/REPLAY.md`
- 新增 `workshop/tools/input-proof.test.ts`
- 新增 `workshop/tools/input-proof.ts`
- 修改 `workshop/tools/replay-browser.ts`
- 修改 `workshop/tools/replay-cadence.test.ts`
- 修改 `workshop/tools/replay-core.ts`
- 修改 `workshop/tools/replay.ts`
- 修改 `workshop/tools/runs.ts`
- 新增 `workshop/tools/trace-audit.test.ts`
- 修改 `workshop/tools/trace-audit.ts`
- 修改 `workshop/workbench/catalog/audit.ts`
- 修改 `workshop/workbench/catalog/author.ts`

## 05 · 接入作者包四视口检查和交件复核（10 个文件）

签发包提供布局与输入手册，保存原图、碰撞图及实测数据，接收时核查报告、实收和版本。

- 修改 `workshop/experiments/h10-author.sh`
- 修改 `workshop/tools/TASK-DELIVERY.md`
- 修改 `workshop/tools/kit-boundary.mjs`
- 修改 `workshop/tools/kit-boundary.test.ts`
- 新增 `workshop/tools/kit-inspection.test.ts`
- 新增 `workshop/tools/kit-inspection.ts`
- 修改 `workshop/tools/kit-launch.mjs`
- 修改 `workshop/tools/kit-pack.mjs`
- 修改 `workshop/tools/kit.ts`
- 修改 `workshop/workbench/catalog/handoff.ts`

## 06 · 统一多区域目标进度与规则反馈（8 个文件）

按初始身份去重，覆盖错投、取消、移出、保持中断、清区与消灭组合以及重开。

- 修改 `workshop/capabilities/rules.ts`
- 修改 `workshop/engine/world.ts`
- 新增 `workshop/player/FEEDBACK.md`
- 修改 `workshop/player/collection.css`
- 新增 `workshop/player/feedback.test.ts`
- 新增 `workshop/player/feedback.ts`
- 修改 `workshop/player/main.ts`
- 修改 `workshop/player/placement.ts`

## 07 · 复核审批交件的原签发包、接收凭据与父版（2 个文件）

复核受理时刻、双包、交付、授权限额和不可变副本，拒绝替换及来源错配。

- 新增 `workshop/tools/approval-intake.test.ts`
- 新增 `workshop/tools/approval-intake.ts`

## 08 · 按合集审批并恢复完整修订链（7 个文件）

批准前核算预算，绑定原交件及矩阵，复建历史身份并校验回退。提供独立审批命令与两版演练。

- 修改 `workshop/H10.md`
- 新增 `workshop/experiments/h10-approval.mjs`
- 修改 `workshop/experiments/h10-flow.mjs`
- 新增 `workshop/tools/HANDOFF-APPROVAL.md`
- 新增 `workshop/tools/handoff-approval.test.ts`
- 新增 `workshop/tools/handoff-approval.ts`
- 修改 `workshop/tools/release.ts`

## 09 · 登记第四批回归、故障整改与独立复审结果（4 个文件）

交付工程候选验收报告、公开证据与本轮提交清单，保留未通过的首次记录及待验边界。

- 修改 `README.md`
- 新增 `reports/r11-stage44-commits.md`
- 新增 `reports/r11-stage44.json`
- 新增 `reports/r11-stage44.md`

## 排除范围

未纳入原有团队确认稿 MD 和 DOCX、reports/ai-author-review-20261220、workshop/experiments/christmas 和 christmas3d。隔离检出、私有交件、回放原件、体验站点、缓存与依赖均不提交。未更改正式关卡、验收决定、Git 暂存区或历史。
