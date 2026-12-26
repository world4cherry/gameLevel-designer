# ed3aaba 后续修订分组

本清单汇总主线三轮尚未提交的工作，建议 13 笔、50 个不同文件。路径相对 main。第 9 笔合并同一回放器前后两阶段的修订和反例，第 12 笔保留前轮原结论，第 13 笔登记[第二阶段验收](l03-dispatch2-ed3aaba.md)。仅供评审，未暂存或提交。

| 顺序 | 建议中文备注 | 文件 |
|---|---|---|
| 1 | 调整 REDMI 设备矩阵与 R12 移动验收计划 | `02-验收标准.md`、`05-后续工作任务计划.md`、`21-R12工坊发行与AI生产可靠性专项.md` |
| 2 | 同步选材示例与选择器输出，防止重建遗漏匹配说明 | `art-review/catalog/selected.json`、`art-review/catalog/choose.test.mjs` |
| 3 | 登记 M0 原型与六版样板，封存 13 项历史缺证替代复验 | `reports/m0-ed3aaba.md`、`reports/c03-ed3aaba.md`、`reports/m0-replacement.md` |
| 4 | 提供绑定干净作者包的无题目云端探测与去答案复查 | `workshop/experiments/R11-CLOUD.md`、`workshop/experiments/r11-cloud-probe.mjs`、`workshop/experiments/check-r11-cloud.py`、`reports/r11-readmission-ed3aaba.md` |
| 5 | 区分轨道受阻和到界，保持目标进度与撤销一致 | `workshop/player/input.ts`、`workshop/player/feedback.ts`、`workshop/player/feedback.test.ts`、`workshop/player/orbit.test.ts`、`workshop/player/main.ts`（仅撤销与提示两块） |
| 6 | 修正移动端切屏后轻触重开丢失并保留原点击入口 | `workshop/player/restart.ts`、`workshop/player/restart.test.ts`、`workshop/player/main.ts`（仅导入与重开绑定两块） |
| 7 | 增加手机拾取、镜头和通关复测脚本及作者指引 | `workshop/author/docs/LEVEL-DESIGN.md`、`workshop/experiments/mobile-surfaces.mjs`、`workshop/experiments/mobile-rail.mjs`、`reports/r12-redmi-rehearsal.md` |
| 8 | 登记原版干净重建、移动候选实测和首败证据 | `reports/r12-clean-ed3aaba.md`、`reports/r12-clean-ed3aaba.json`、`reports/r12-mobile-ed3aaba.md` |
| 9 | 修正动态目标选点与触摸派发时效，保留首败并补充转向及传输延迟反例 | `workshop/tools/replay-browser.ts`、`workshop/tools/replay-browser.test.ts`、`workshop/experiments/dispatch-delay.mjs`、`workshop/experiments/dispatch-timer.ps1`、`workshop/tools/replay-cadence.test.ts`、`workshop/tools/basics.mjs`、`workshop/player/main.ts`（仅绘制记录类型和观测分支）、`reports/l03-stability-ed3aaba.md` |
| 10 | 修复工作台丢失结算前首败明细，补齐 A09.4a 独立复验 | `workshop/workbench/catalog/audit.ts`、`workshop/workbench/catalog/audit.test.ts`、`reports/a09-independent.md`、`reports/a09-independent-qa.json`、`reports/a09-independent.json`、`reports/a09-observed.md`、`reports/a09-observed-qa.json`、`reports/a09-observed.json` |
| 11 | 准备 M0 设备预演与 D02 冷启、呈现帧离线复算 | `workshop/experiments/m0_performance.py`、`workshop/experiments/test_m0_performance.py`、`reports/m0-device-prep.md` |
| 12 | 登记四项补充验收和第五版连续触摸首败证据 | `reports/closure-ed3aaba.md`、`reports/closure-ed3aaba.json` |
| 13 | 登记 L03 派发时延第二阶段回归、X26 独立复审及提交清单 | `reports/l03-dispatch2-ed3aaba.md`、`reports/l03-dispatch2-ed3aaba.json`、`reports/l03-dispatch2-review.md`、`reports/r12-ed3aaba-commits.md` |

第 5、6、9 笔共享入口文件。按当前差异的原行号，第 5 笔为 86、139，第 6 笔为 10、317，第 9 笔为 102、227、237。确认后按修改块拆分并分别检查类型与相关测试。第 10 笔保留旧批次摘要及独立结论，禁止将其套用至新跑次。

临时副本、原始记录、独立 QA 断言、手机原图、局域网地址、演练库、ZIP、外层作者分支和用户文件均不入库。提交后应在新提交上重新登记干净环境结果，候选证据仍与原源码摘要绑定。
