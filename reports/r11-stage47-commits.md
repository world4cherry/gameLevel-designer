# 第四批 4.7 与 L03 派发专项分 COMMIT 清单

以 `c0a0898` 为基线，共 41 个文件，拟分 9 次提交。以下标题和备注均为建议，待负责人确认后再执行。清单自身归入第 9 组。

## 01 · 登记 c0a0898 干净重建和全量回归（2 个文件）

核对远端、独立回执、交接与恢复，登记扩展触摸首轮 82/90 和失败轨迹。

- 新增 `reports/r11-clean-c0a0898.json`
- 新增 `reports/r11-clean-c0a0898.md`

## 02 · 明确第四批整链演练的范围和验收责任（9 个文件）

更新当前授权边界，区分技术拒收、合成决定和独立制关。

- 修改 `01-产品需求.md`
- 修改 `02-验收标准.md`
- 修改 `05-后续工作任务计划.md`
- 修改 `06-游戏开发团队.md`
- 修改 `14-R10正式生产交接需求与验收.md`
- 修改 `15-R11AI自主制关需求与验收.md`
- 修改 `16-R10与R11联合开发计划.md`
- 修改 `17-第四批制作与审批需求验收.md`
- 修改 `18-第四批退回返修与体验验收.md`

## 03 · 缩短触摸偏移取样回传路径并记录派发分段（4 个文件）

复用最近 24 次绘制，保留双步转向保护。通过同一 CDP 会话按值取样、发送真实触摸，事后校准页面和驱动时钟。保持实收精度及原时限。

- 修改 `workshop/tools/replay-browser.test.ts`
- 修改 `workshop/tools/replay-browser.ts`
- 修改 `workshop/tools/replay-cadence.test.ts`
- 修改 `workshop/tools/replay.ts`

## 04 · 补齐触摸连续复测和跨帧延迟对照（4 个文件）

提供控载入口、三对真实触摸延迟反例及测量说明，独立保留上轮未解决问题的优先级对照脚本。

- 新增 `reports/r11-stage47-dispatch.mjs`
- 新增 `workshop/experiments/dispatch-delay.mjs`
- 新增 `workshop/experiments/touch-window.ps1`
- 修改 `workshop/tools/REPLAY.md`

## 05 · 核验拒收依据并保护有效交件授权（5 个文件）

将任务、发包、尝试和缺件副本绑定。选错父版、尝试或任务仅作诊断，校验后方能关闭原授权。

- 修改 `workshop/tools/HANDOFF.md`
- 修改 `workshop/tools/handoff-register.ts`
- 修改 `workshop/tools/handoff.test.ts`
- 修改 `workshop/workbench/handoff.test.ts`
- 修改 `workshop/workbench/handoff.ts`

## 06 · 区分技术拒收与人工退回的统计（3 个文件）

按原任务和修订追踪续送，补齐拒收时间线，保留辅助返修及未知成本口径。

- 修改 `workshop/tools/BATCH-METERING.md`
- 修改 `workshop/tools/ledger-batch.test.ts`
- 修改 `workshop/tools/ledger.ts`

## 07 · 串联隔离签发、续送、独立核验与返修（4 个文件）

串行执行既有样例的两个批准周期，保护演练边界并核验双批次的封存和回执。

- 修改 `workshop/experiments/h10-author.sh`
- 新增 `workshop/experiments/h10-chain-root.mjs`
- 新增 `workshop/experiments/h10-chain.mjs`
- 新增 `workshop/experiments/h10-retry.mjs`

## 08 · 核验纯站发布、双版离线恢复和整链台账（4 个文件）

增加临时回环站点、归档重建和失败对照，接入分步执行入口并补齐复演说明。

- 修改 `workshop/H10.md`
- 新增 `workshop/experiments/h10-chain-ledger.mjs`
- 新增 `workshop/experiments/h10-chain.ps1`
- 新增 `workshop/experiments/h10-release.mjs`

## 09 · 登记 4.7 与 L03 专项的回归证据和独立终审（6 个文件）

保留原失败结论，登记新候选的分段对照、连续 90 局、全面回归、整链复演与独立复审，更新入口及本清单。

- 修改 `README.md`
- 新增 `reports/r11-l03-dispatch.json`
- 新增 `reports/r11-l03-dispatch.md`
- 新增 `reports/r11-stage47-commits.md`
- 新增 `reports/r11-stage47.json`
- 新增 `reports/r11-stage47.md`

## 排除范围

未纳入原有团队确认稿 MD 和 DOCX、reports/ai-author-review-20261220、workshop/experiments/christmas 和 christmas3d。隔离检出、私有交件、回放原件、体验站点、缓存与依赖均不提交。本轮 4.7 未更改正式关卡、验收决定、Git 暂存区或历史。
