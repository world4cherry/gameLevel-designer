# R12 第四批前段拟提交清单

共 38 个文件，新增 14 个，修改 24 个。按顺序提交。A 为新增，M 为修改。当前待负责人确认，未暂存、未提交。ZIP、运行目录和原始证据留本机。

## 01 需求与计划｜明确 R12 第四批前段的输入、验收与暂停范围

锁定 X01–X15、职责、回归分母、验收边界和后续准入条件。

- M `01-产品需求.md`
- M `02-验收标准.md`
- M `05-后续工作任务计划.md`
- M `21-R12工坊发行与AI生产可靠性专项.md`

## 02 美术｜提高 Cozy 选材精度，检查朝向、局部碰撞和吸附净空

支持精确语义选材、等比适配、正反朝向、顶点至复合代理偏差和已有落位物体的净空提示。保留需人审的风险。

- M `art-review/catalog/choose.mjs`
- M `art-review/catalog/choose.test.mjs`
- M `workshop/author/docs/ASSETS.md`
- M `workshop/author/docs/VISUAL-QUALITY.md`
- M `workshop/tools/cozy-geometry.test.mjs`
- M `workshop/tools/visual-quality-geometry.ts`
- M `workshop/tools/visual-quality-plan.ts`
- M `workshop/tools/visual-quality.test.ts`
- M `workshop/tools/visual-quality.ts`
- A `reports/r12-cozy-production.md`

## 03 生产校验｜消除正负零引起的布局误判，校正展示关测试坐标

复建、预览、导出使用一致的数值语义，保持字节摘要校验。驱动从实际模型取得目标高度，复开检查区分本地纹理和外部请求。

- M `workshop/tools/production.ts`
- M `workshop/tools/production.test.ts`
- M `workshop/author/tools/play.mjs`
- M `workshop/experiments/check-author-cli.py`
- M `workshop/experiments/check-author-player.mjs`

## 04 R12 4.1｜分层探测运行环境与真实图形输出

报告依赖、浏览器、字体、WebGL 2、读回、最小场景和截图的独立状态，保留首错。

- A `workshop/tools/environment.mjs`
- A `workshop/tools/environment.test.mjs`

## 05 R12 4.2｜按修订移交纯数据并在可信工具中复建

绑定工具、双播放器、源文件、任务和未验清单。检查摘要及路径，防止覆盖。

- A `workshop/tools/transfer.mjs`
- A `workshop/tools/transfer.test.mjs`

## 06 R12 4.3｜增加分卷批验、恢复与脱敏反馈

按关划卷、预算检查、独立尝试与凭据复核。增加成功、失败、暂停和恢复的实包测试。

- A `workshop/tools/batch.mjs`
- A `workshop/tools/batch.test.mjs`
- A `workshop/experiments/check-author-43.mjs`

## 07 发行｜将环境、移交和批验接入独立作者包

按发行白名单装包，公开统一命令入口与操作说明，保留原自检和二次打包能力。

- M `workshop/tools/release-catalog.mjs`
- M `workshop/author/tools/level.mjs`
- M `workshop/author/tools/pack.mjs`
- M `workshop/author/tests/author.test.mjs.template`
- M `workshop/author/README.md`
- M `workshop/author/docs/QUICKSTART.md`
- A `workshop/author/docs/TRANSFER.md`

## 08 验收｜登记 d14ed20 重建、候选整改与复审证据

分别保存干净基线、撤下版本、最终工程候选、判定范围及后续门槛。

- A `reports/r12-clean-d14ed20.md`
- A `reports/r12-clean-d14ed20.json`
- A `reports/r12-43.md`
- A `reports/r12-43.json`
- A `reports/r12-43-commits.md`
