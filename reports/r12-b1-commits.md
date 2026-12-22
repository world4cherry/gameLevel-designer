# R12 第一批分 COMMIT 清单

本地 main 基线 7fd494d。共 77 份文件，23 份修改、54 份新增。按顺序拆分，待确认，未暂存、未提交。制品另行保存。

## 1. docs(r12): 确定主线发行规范与分批验收边界

补齐产品、验收、进度和分工，登记 REL01–12、G01–10 及后续批次设计。 共 5 份。

- 修改 `01-产品需求.md`
- 修改 `02-验收标准.md`
- 修改 `05-后续工作任务计划.md`
- 修改 `06-游戏开发团队.md`
- 新增 `21-R12工坊发行与AI生产可靠性专项.md`

## 2. feat(author): 迁入独立作者入口和离线使用材料

迁入 CLI、预览、打包、导出、使用手册、许可及作者自测模板，不复制旧编译物。 共 34 份。

- 新增 `workshop/author/.gitattributes`
- 新增 `workshop/author/.gitignore`
- 新增 `workshop/author/AGENTS.md.template`
- 新增 `workshop/author/README.md`
- 新增 `workshop/author/docs/ASSETS.md`
- 新增 `workshop/author/docs/CAPABILITIES.md`
- 新增 `workshop/author/docs/EXPORT.md`
- 新增 `workshop/author/docs/INTERACTION.md`
- 新增 `workshop/author/docs/LAYOUT.md`
- 新增 `workshop/author/docs/LEVEL-DESIGN.md`
- 新增 `workshop/author/docs/LEVEL-FORMAT.md`
- 新增 `workshop/author/docs/LIMITATIONS.md`
- 新增 `workshop/author/docs/QUICKSTART.md`
- 新增 `workshop/author/docs/TESTING.md`
- 新增 `workshop/author/docs/TROUBLESHOOTING.md`
- 新增 `workshop/author/licenses/ASSETS.md`
- 新增 `workshop/author/licenses/LIBRARIES.md`
- 新增 `workshop/author/licenses/ajv.txt`
- 新增 `workshop/author/licenses/esbuild.txt`
- 新增 `workshop/author/licenses/fast-deep-equal.txt`
- 新增 `workshop/author/licenses/fast-uri.txt`
- 新增 `workshop/author/licenses/json-schema-traverse.txt`
- 新增 `workshop/author/licenses/rapier3d-compat.txt`
- 新增 `workshop/author/licenses/require-from-string.txt`
- 新增 `workshop/author/licenses/three.txt`
- 新增 `workshop/author/licenses/vite.txt`
- 新增 `workshop/author/package-lock.json`
- 新增 `workshop/author/package.json`
- 新增 `workshop/author/tests/author.test.mjs.template`
- 新增 `workshop/author/tools/files.mjs`
- 新增 `workshop/author/tools/level.mjs`
- 新增 `workshop/author/tools/pack.mjs`
- 新增 `workshop/author/tools/play.mjs`
- 新增 `workshop/author/tools/site.mjs`

## 3. refactor(player): 统一双播放器入口和回放采集时序

保留主线镜头与内部导航，作者无隐式旧项目，拖动期间调整证据采集时机，动作和时限不变。 共 11 份。

- 新增 `workshop/author-player/index.html`
- 修改 `workshop/player/main.ts`
- 修改 `workshop/player/navigation.test.ts`
- 修改 `workshop/player/navigation.ts`
- 新增 `workshop/tools/drag-clock.test.ts`
- 新增 `workshop/tools/release-players.mjs`
- 修改 `workshop/tools/replay-browser.ts`
- 修改 `workshop/tools/replay-core.ts`
- 修改 `workshop/tools/replay.test.ts`
- 修改 `workshop/tools/replay.ts`
- 修改 `workshop/tools/serve.mjs`

## 4. refactor(author): 共享作者与受控流程的组合、采集及诊断

分离入口及权限语义，保留受控工单校验，编译独立工具，显式绑定 TypeScript 交接模块并补回归。 共 14 份。

- 修改 `workshop/contracts/author-guide.ts`
- 修改 `workshop/contracts/author.ts`
- 修改 `workshop/contracts/cli.ts`
- 新增 `workshop/tools/author-capture.ts`
- 新增 `workshop/tools/author-diagnosis.ts`
- 新增 `workshop/tools/author-kit.ts`
- 新增 `workshop/tools/author-tools.test.ts`
- 修改 `workshop/tools/compose.ts`
- 修改 `workshop/tools/kit-diagnosis.ts`
- 修改 `workshop/tools/kit.ts`
- 修改 `workshop/tools/layout-assist.ts`
- 修改 `workshop/tools/production.ts`
- 新增 `workshop/tools/release-tools.mjs`
- 修改 `workshop/workbench/catalog/production.ts`

## 5. feat(release): 从主线生成可复现的独立作者 ZIP

按白名单和锁定依赖装配，复核素材、凭据、双包、脱敏与清单，区分工程候选和正式构建。 共 7 份。

- 新增 `workshop/R12.md`
- 修改 `workshop/package.json`
- 新增 `workshop/tools/author-archive.mjs`
- 新增 `workshop/tools/author-archive.test.mjs`
- 修改 `workshop/tools/kit-materials.ts`
- 新增 `workshop/tools/release-author.mjs`
- 新增 `workshop/tools/release-catalog.mjs`

## 6. test(release): 增加实包回读、作者迁移和玩家复开验证

提供独立 ZIP 校验、既有工程副本的双端自测及三类玩家入口复开；内部测试不随包分发。 共 3 份。

- 新增 `workshop/experiments/check-author-cli.py`
- 新增 `workshop/experiments/check-author-player.mjs`
- 新增 `workshop/experiments/verify-author-zip.py`

## 7. docs(qa): 登记 R12 第一批候选验收与复审证据

归档实测范围、首败和修复、复核摘要及本清单。排除二进制制品、原始轨迹和本地路径。 共 3 份。

- 新增 `reports/r12-b1-commits.md`
- 新增 `reports/r12-b1.json`
- 新增 `reports/r12-b1.md`
