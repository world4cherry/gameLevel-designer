# R12 第二、三批待确认提交清单

基线 `919964f`，主线工作树共 59 份文件。建议按以下 8 组依次提交。本轮代码和证据均未暂存、未提交。按顺序在独立克隆叠加文件，第 3 至 7 组每组结束时均通过类型检查。全面回归对应完整工作树。

## 1. docs(R12)：登记 919964f 干净构建、回放首败与连续复测证据

备注　保留原始失败和后续完整轮次，按主线提交和制品摘要查询。

- `reports/r12-clean-919964f.json`
- `reports/r12-clean-919964f.md`

## 2. docs(R12)：更新三维质量与输入诊断的范围、验收和交接计划

备注　锁定 2.1–2.7、3.1–3.4，分开同机试用和后续跨机、移动、合集计划。

- `01-产品需求.md`
- `02-验收标准.md`
- `05-后续工作任务计划.md`
- `06-游戏开发团队.md`
- `21-R12工坊发行与AI生产可靠性专项.md`

## 3. feat(R12)：增加等比选材与三维样板、支承和运动净空检查

备注　合并 G01–G09、样板结构指纹、局部轴、变换与几何正反例。

- `workshop/tools/layout-geometry.ts`
- `workshop/tools/layout-assist.ts`
- `workshop/tools/layout-assist.test.ts`
- `workshop/tools/kit-inspection.ts`
- `workshop/tools/visual-quality.ts`
- `workshop/tools/visual-quality-geometry.ts`
- `workshop/tools/visual-quality-plan.ts`
- `workshop/tools/visual-quality.test.ts`

## 4. feat(R12)：采集多角度原图及碰撞叠图并核验相机证据

备注　接入隔离的观察会话、模型基准方向和 G10 完整性检查。

- `workshop/player/camera-projection.ts`
- `workshop/player/debug-view.ts`
- `workshop/player/gallery.ts`
- `workshop/player/main.ts`
- `workshop/player/stage.ts`
- `workshop/player/visual-session.ts`
- `workshop/tools/visual-views-audit.ts`
- `workshop/tools/visual-views.ts`

## 5. feat(R12)：记录输入意图、实收动作和首个偏差并验证反例

备注　联通相机投影、命中、动作索引、观察窗口与历史诊断。

- `workshop/engine/world.ts`
- `workshop/player/input.ts`
- `workshop/tools/author-diagnosis.ts`
- `workshop/tools/input-diagnosis.test.ts`
- `workshop/tools/input-diagnosis.ts`
- `workshop/tools/replay-browser.test.ts`
- `workshop/tools/replay-browser.ts`
- `workshop/tools/replay.ts`

## 6. feat(author)：接入样板送审、双端实收复核和作者包指引

备注　增加选材、三维检查、视图和输入预检，绑定自检与修订，更新发行清单和作者测试。

- `workshop/author/AGENTS.md.template`
- `workshop/author/README.md`
- `workshop/author/docs/EXPORT.md`
- `workshop/author/docs/INTERACTION.md`
- `workshop/author/docs/QUICKSTART.md`
- `workshop/author/docs/VISUAL-QUALITY.md`
- `workshop/author/tests/author.test.mjs.template`
- `workshop/author/tools/level.mjs`
- `workshop/author/tools/pack.mjs`
- `workshop/tools/author-kit.ts`
- `workshop/tools/author-quality.ts`
- `workshop/tools/release-catalog.mjs`
- `workshop/tools/visual-picks.ts`
- `workshop/tools/visual-views-probe.ts`
- `workshop/tools/visual-views.test.ts`

## 7. feat(workbench)：增加本机三维样板和实例复核工作台

备注　支持逐件确认、退回、变更失效、证据校验与演练记录隔离。

- `workshop/workbench/art/review.test.ts`
- `workshop/workbench/art/review.ts`
- `workshop/workbench/art/server.ts`
- `workshop/workbench/server.ts`
- `workshop/workbench/start.ts`
- `workshop/workbench/ui/art.css`
- `workshop/workbench/ui/art.tsx`
- `workshop/workbench/ui/main.tsx`

## 8. test(R12)：登记 1.1.0 集成候选、专项演练与独立复审

备注　从实际 ZIP 验证失败与恢复，附同机操作手册、结果、限制和文件清单。

- `reports/r12-110-commits.md`
- `reports/r12-110.json`
- `reports/r12-110.md`
- `workshop/R12-110.md`
- `workshop/experiments/check-author-110.mjs`

作者 ZIP、依赖、解压和复建副本、逐帧录像数据、个人记录与本地工作台数据库均不纳入 Git。
