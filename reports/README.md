# 开发记录与历史快照

[M1 三关体验修订与代码复评](m1-experience.md) · [分提交清单](m1-experience-commits.md)

[M1 生产与回归工具验收](m1-tools.md) · [测量与证据摘要](m1-tools.json) · [分提交清单](m1-tools-commits.md) · [操作员手册](../workshop/tools/OPERATOR.md)

[当前试玩版本与多视角复审](interaction-phase3.md) · [第三阶段测量与版本摘要](interaction-phase3.json) · [第二阶段验收](interaction-phase2.md) · [第二阶段测量与版本摘要](interaction-phase2.json) · [第一阶段](interaction.md) · [三关首版](m1-levels.md)

[M1 基座首轮开发报告](m1-basics.md) · [浏览器用例与失败历史](m1-basics.json)。以下历史快照的构建清单仅用于复现旧版。

## M0 集成快照说明 · 2026-12-18

本目录为非敏感摘要，不取代封存证据。历史提交号属于各自独立的本地仓库，不是本集成快照的 Git 引用。

| 来源 | 本地版本 | 本次范围 |
|---|---|---|
| 播放器 | af3615e | 物理原型与美术扩展。M0 技术报告 f5865ed 对应前一构建，不是当前构建哈希。 |
| 制关数据 | d966e43 | lab 两修订、gallery 六修订、真实封面、48 个模型文件 |
| 资产目录 | 005984b | 739 件模型、索引、选材和审批工具 |

独立 QA 仅输出 [脱敏统计](gallery-summary.json)。完整原始量、截图、故障副本、封存断言、设备和签收记录保留在隔离环境。该批为 Edge 桌面鼠标与 CDP 触摸模拟，非真机。不能据此宣告 C03 或 M0 通过。

[正式包清单](gallery-release.tsv) 和 [同源观测包清单](gallery-test.tsv) 是美术分支的历史构建记录。清单格式和比对方法见 [治理规范](../workshop/GOVERNANCE.md)。重新构建时不要覆盖历史清单。
