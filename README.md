# gameLevel-designer · AI 互动游戏工坊

修订 22 · 2026-12-21 · 基线 `09b2b32`。第五批仅授权 5.1，[环境与工具包复验](reports/r11-stage51.md)记录候选和限制。5.2 尚不具备准入条件，未发题。M0 收尾、C03、P01 冻结及新关制作暂缓。

[正式版复测](reports/r11-clean-c87a65f.md) · [第四批复审](reports/r11-stage4-review.md) · [第五批需求与验收](19-第五批AI无答案独立制关验证需求与验收.md) · [分工与排期](20-第五批AI无答案独立制关验证工作计划.md)

[第四批验收报告](reports/r11-stage44.md) · [证据索引](reports/r11-stage44.json) · [审批与恢复](workshop/tools/HANDOFF-APPROVAL.md) · [拟提交清单](reports/r11-stage44-commits.md)

[第三批验收报告](reports/h10-stage3.md) · [证据登记](reports/h10-stage3.json) · [四份交件快照](reports/h10-inbox.html) · [交接运行手册](workshop/H10.md)

**历史 · 正式提交 `26e21c9`**　首轮 186/187，当前三关完整复测 41/41，独立触摸系列 89/90。[干净复测](reports/r10-clean-26e21c9.md) · [证据登记](reports/r10-clean-26e21c9.json) · [联合评审与确认项](reports/r10-r11-review.md)。

[H10 正式交接](14-R10正式生产交接需求与验收.md) · [R11 自主制关](15-R11AI自主制关需求与验收.md) · [联合开发与分工](16-R10与R11联合开发计划.md) · [后续工作](05-后续工作任务计划.md)

**历史 · M1 已确认及 R10 复评**　[团队复审及待确认项](reports/r10-plan-review.md) · [需求规格](11-R10游戏生产复用能力需求规格.md) · [验收标准](12-R10游戏生产复用能力验收标准.md) · [开发与分工](13-R10游戏生产复用能力开发计划.md)。[工程验收报告](reports/r10-acceptance.md) · [运行和恢复](workshop/R10.md) · [原九组提交](reports/r10-commits.md)。M0 收尾、P01 和新关卡继续暂缓。

**历史 · R10 干净版 `06e943f` 与提交前候选**　[本轮验收与结论](reports/r10-clean-review.md) · [证据登记](reports/r10-clean-06e943f.json) · [工作台及游戏体验](reports/r10-experience-review.md) · [正式生产准备度](reports/r10-production-readiness.md) · [已提交七组清单](reports/r10-clean-commits.md)。两份构建分别登记。暂不进入正式生产。

**干净版 `fd7d8da`**　四套首轮 180/187，复测后 187/187，当前三关独立复核 41/41。负责人确认现有成果，保留正式阶段门槛。[原总复审](reports/m1-final-review.md) · [逐项矩阵](reports/m1-acceptance-matrix.md) · [L03 专项](reports/l03-touch-replay.md)。[本机干净版工作台](http://127.0.0.1:4196/desk/)仅对应服务运行时可用，使用独立演练库。下方默认入口与原档案保持不变。

**R09 游戏验收工作台 · 本机演练版**　Windows 双击 [R09.cmd](workshop/R09.cmd)，或按[运行手册](workshop/workbench/README.md)构建启动，打开[工作台](http://127.0.0.1:4192/desk/)。[验收报告](reports/r09-workbench.md)记录实测结果和手机端未留图的说明。[M1 体验复评](reports/m1-experience.md)中的调车组已升级为第 6 修订正式验收候选。第 4 修订归入历史，第 5 修订仍为可选体验稿。

**M1 生产与回归工具** · [操作手册](workshop/tools/OPERATOR.md) · [R07/R08 验收报告](reports/m1-tools.md) · [分提交清单](reports/m1-tools-commits.md)。在 workshop 下运行 `npm run workshop -- --help` 查看统一入口。默认回归和发布选择三关第 6 修订，尚未冻结。

**当前可玩版本** · [三关第 6 修订](reports/r09-workbench.md) · [历史第 4 修订](reports/interaction-phase3.md) · [专项计划](07-R04-R05通用三维物理交互专项.md) · [工作任务计划](05-后续工作任务计划.md) · [团队职能与交接](06-游戏开发团队.md) · [第二阶段记录](reports/interaction-phase2.md)。已完成第 6 修订演练，M0 收尾仍暂缓。

在 workshop 目录完成安装与构建后，运行 `node tools/serve.mjs --play L01@6`，打开[整理书桌](http://127.0.0.1:4183/?id=L01&v=6)或[积木实验场](http://127.0.0.1:4183/?id=interaction&v=3)。拖空白处转镜，拖物品推动，按住半秒垂直拿起。用滚轮或第二指调高，观察落点轮廓和吸附提示后松手。第 1 关的书可任选顺序排齐，蜡笔按颜色从筒口放入。第 2 关沿箭头移动滑块让出主轨，第 3 关最后一只蜜蜂会加速。

M0 技术候选。目标是复用同一 3D H5 播放器、能力和数据工具生产互动关卡，不是为每个场景单独写游戏。美术对照 `gallery` 的 6 个修订不抵扣正式 L01–L06 或 P05。C03、真机及人工验收以负责人记录为准，未签收。

## 快速运行

在仓库根目录使用 Node.js 24、npm 11。以下为 PowerShell 示例。本仓库是集成快照，不需要拉取 Git 子模块。

```powershell
cd workshop
npm ci
npm run check
npm test
npm test -- --mode observe
npm run build
# 系统 Edge，临时本机服务，不需要提前运行 preview
npm run test:browser
$env:SHOWCASE='1'
npm run preview
```

访问 http://127.0.0.1:4183/?id=gallery&v=1 ，底部切换六个修订。物理原型地址为 http://127.0.0.1:4183/?id=lab&v=1 。4184 是仅供本机测试的观测包。美术试关测试命令 `node tools/gallery-smoke.mjs 1 2 3 4 5 6` 需要系统 Edge。[通用回放器](workshop/tools/REPLAY.md)自行启动随机端口，执行 `npm run replay` 即可复跑 lab 两版。外置工作区参见[基座手册](workshop/README.md)。

## 资产与数据

```powershell
# 从仓库根目录另开终端
cd art-review/catalog
npm ci
npm run check
npm test
node library.mjs search "书桌" "*" 50000 5
# 本地资源不足时只查来源，不下载、不入库；来源不是可部署模型
node sources.mjs --query "书桌" --gallery 1
node choose.mjs plan.json
cd ../../workshop
1..6 | ForEach-Object { node --import tsx tools/compose.ts ../production/levels/gallery/$_ --check }
```

- [产品需求](01-产品需求.md) · [验收标准](02-验收标准.md) · [协作规范](03-AI团队协作规范.md) · [评审](04-独立评审报告.md)
- [数据协议](workshop/contracts/README.md) · [Cozy 迁移评审](reports/cozy-migration.md) · [资产库手册](art-review/catalog/README.md) · [六关实拍](art-review/Gallery.png) · [集成记录](reports/README.md)
- `art-review/catalog` 包含 480 件 Grab3D 来源模型和 19 件拆分部件（CC0），`production/models` 是 47 件部署子集。原始厂商下载包、制作缓存不入库；使用现有目录、校验、选材及组合无需原包。从原件重建需另备素材。模型许可不代表项目源代码授权。
- 发布白名单仅为 `workshop/dist` 内容、所需 `level.json`、`art.json` 及引用模型，HTTPS 部署；不得整仓上线。解法、制关自检、受保护的独立测试库和私有证据不得打入播放器。
- 本仓库用于集成和查阅，不替代基座、制关、独立 QA 的隔离工作树。不要向生产或盲测会话授予整仓写权限。原文中 `evidence`、`independent`、`qa`、ZIP 及历史目录链接指向本地归档，非本快照文件；完整证据由负责人另存。
