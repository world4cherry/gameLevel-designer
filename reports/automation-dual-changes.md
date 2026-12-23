# 自动化测试体系重构｜本轮变更清单

以开工前 53 文件快照为界。下列 82 个路径含 15 个与前轮重叠文件，另有 38 个前轮路径本轮未再修改。按职责建议九组，相互依赖的提交应按完整候选复验。所有内容均未暂存、未提交。接电复验前不建议提交。

星号表示已有前轮修订，分组时仅取本轮增量。旧清单见 [上批建议](r12-ed3aaba-commits.md)。验收原件、隔离副本和发行 ZIP 不纳入 Git。QA 文件只用于工坊内部，不放入作者包。

## 1　修订双轨需求、验收分母及实施计划（6）

- `01-产品需求.md`
- `02-验收标准.md` ＊
- `05-后续工作任务计划.md` ＊
- `22-自动化测试体系评审与需求规格.md` ＊
- `23-自动化测试体系验收标准.md` ＊
- `24-自动化测试体系开发计划与分工.md` ＊

## 2　接入受控时间、事件屏障与生产时钟对照（6）

- `workshop/engine/world.ts`
- `workshop/player/controlled.test.ts`
- `workshop/player/controlled.ts`
- `workshop/player/input.ts` ＊
- `workshop/player/main.ts` ＊
- `workshop/player/orbit.test.ts` ＊

## 3　拆分实时取点策略并封闭过期输入和超时路径（13）

- `workshop/experiments/dispatch-delay.mjs` ＊
- `workshop/tools/author-kit.ts`
- `workshop/tools/basics.mjs` ＊
- `workshop/tools/kit.ts`
- `workshop/tools/replay-browser.test.ts` ＊
- `workshop/tools/replay-browser.ts` ＊
- `workshop/tools/replay-cadence.test.ts` ＊
- `workshop/tools/replay-deadline.test.ts`
- `workshop/tools/replay-deadline.ts`
- `workshop/tools/replay-ordinary.ts`
- `workshop/tools/replay-precision.ts`
- `workshop/tools/replay.ts`
- `workshop/tools/runs.ts`

## 4　锁定工程与工单环境，校验接电、计时及预检（6）

- `workshop/experiments/dispatch-timer.ps1` ＊
- `workshop/experiments/touch-environment.json`
- `workshop/experiments/touch-policy.mjs`
- `workshop/experiments/touch-policy.test.mjs`
- `workshop/experiments/touch-window.ps1`
- `workshop/tools/REPLAY.md`

## 5　接入只读工作台双轨视图并区分观察窗受阻（10）

- `workshop/workbench/README.md`
- `workshop/workbench/catalog/audit.ts` ＊
- `workshop/workbench/catalog/ct-display.test.tsx`
- `workshop/workbench/catalog/ct-display.ts`
- `workshop/workbench/catalog/ct-export.ts`
- `workshop/workbench/catalog/short-window.ts`
- `workshop/workbench/server.ts`
- `workshop/workbench/shared/types.ts`
- `workshop/workbench/start.ts`
- `workshop/workbench/ui/evidence.tsx`

## 6　增加受控专用构建、重演、复算与边界夹具（8）

- `workshop/experiments/ct-extra.mjs`
- `workshop/package.json`
- `workshop/qa/build.mjs`
- `workshop/qa/ct-check.mjs`
- `workshop/qa/ct-drive.mjs`
- `workshop/qa/ct-plan.mjs`
- `workshop/qa/ct.mjs`
- `workshop/qa/ct.test.mjs`

## 7　验证双根作者包与离线交付隔离（2）

- `workshop/experiments/at18-browser.mjs`
- `workshop/experiments/at18-unpack.py`

## 8　登记独立预期、物理对照、原件核查与反证（28）

- `reports/dual-qa/README.md`
- `reports/dual-qa/attach.mjs`
- `reports/dual-qa/clock-compare.mjs`
- `reports/dual-qa/ct-review.mjs`
- `reports/dual-qa/dispatch-timer.test.ps1`
- `reports/dual-qa/extra-proof.mjs`
- `reports/dual-qa/history.mjs`
- `reports/dual-qa/motion-matrix.mjs`
- `reports/dual-qa/power-proof.mjs`
- `reports/dual-qa/rt-README.md`
- `reports/dual-qa/rt-base.mjs`
- `reports/dual-qa/rt-challenge.mjs`
- `reports/dual-qa/rt-controls.mjs`
- `reports/dual-qa/rt-data-v2/plan.json`
- `reports/dual-qa/rt-data/plan.json`
- `reports/dual-qa/rt-data/rt.json`
- `reports/dual-qa/rt-fault.mjs`
- `reports/dual-qa/rt-observe.mjs`
- `reports/dual-qa/rt-oracle.mjs`
- `reports/dual-qa/rt-power-events.ps1`
- `reports/dual-qa/rt-power.md`
- `reports/dual-qa/rt-power.mjs`
- `reports/dual-qa/rt-power.test.mjs`
- `reports/dual-qa/rt-registration.mjs`
- `reports/dual-qa/rt-registration.test.mjs`
- `reports/dual-qa/rt-review.mjs`
- `reports/dual-qa/rt-seal.mjs`
- `reports/dual-qa/view-guard.mjs`

## 9　记录阶段验收、首败与接电复验计划（3）

- `reports/automation-dual-acceptance.md`
- `reports/automation-dual-changes.md`
- `reports/automation-dual-evidence.json`
