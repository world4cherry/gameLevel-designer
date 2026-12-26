# M0 独立 QA 复核与现版替代封存

2026-12-23（UTC+8） · 独立 QA 会话 independent_m0 · [原判据](../02-验收标准.md) · [计划 0.1–0.6](../05-后续工作任务计划.md) · [原缺件对照](m0-ed3aaba.md) · [历史记录](../workshop/M0.md)

**0.1 中的 13 项现版替代通过，0.2 的 C01、C02、A01/A03 单物体原型通过。** 负责人于 12 月 23 日允许同项复验。本次签注只适用于干净候选 `ed3aaba9b199a289120be27162e137cb1cd51f0e`，运行时 0.2.0、协议 1、lab@1/2、seed 42。现场 Windows、Python 3.12、Node 24.16.0、npm 11.13.0、Edge 159.0.4402.72。13 个历史路径在本次干净副本与主线仍缺失。不改写旧结论，不复原旧提交，不沿用至播放器改动后的候选。

此处仅签注替代范围。0.3–0.4 沿[美术专报](c03-ed3aaba.md)分别核账，C03b 原版失败和工作树复测通过分列，六版样板决定已登记。0.5 设备登记和 0.6 技术与 QA 会签须查当期设备记录，未由本报告授予放行。D01、D02 真机与限速、云隔离、P01、H01 均不计入。

## 逐项对照

编号沿原 `m0/inventory.json`。下表 O 指独立留存的 `observations.zip`，Q 指 `qarecord.zip`。均位于主线私有目录 `.cache/closure-m0/`。库内仅登记相对定位与摘要。

| 编号 | 原缺件 | 结果 | 核验与查找 |
|---|---|---|---|
| 01 | 综合验证日志 | 通过 | O 的 steps.jsonl、a-clone/ci/check/build、default、observe、lab、basics 和 negative-timeout 日志，Q 的 ci02、check02、build、unit 与 review01 日志。核对退出状态、成功与故意失败分母 |
| 02 | 正式清单 | 通过 | O 的 m0/dist.tsv，重建全部 5 件逐字节一致 |
| 03 | 观测清单 | 通过 | O 的 m0/dist-test.tsv，重建全部 5 件逐字节一致 |
| 04 | 核心清单 | 通过 | O 的 m0/protected.tsv 完整 225 件。清洁原件、独立重建和恢复副本均一致。另核 extensions 8 件、schemas 5 件、lab 两版各 4 件及成本记录 |
| 05 | 源码归档 | 通过 | source.zip 收齐该提交 workshop 下 376 个 Git 文件，包含锁文件、引擎、能力、工具、五协议和测试。Q 的 tree.bin 记录源树对象。逐文件核对 Git blob。另存 fixtures.zip 中的 129 个其他关卡 JSON 供测试编译 |
| 06 | 数据归档 | 通过 | data.zip 保存 production/levels/lab 整树 9 件。解压、逐文件对账、回放中使用的实际数据再核对 |
| 07 | 双构建归档 | 通过 | players.zip 收齐正式和观测两棵树。复建后逐字节比对源包，未用作者包替代 |
| 08 | 篡改拒绝 | 通过 | O 的 m0/drill-gotFhQ 原隔离子集清单与日志复核。Q 的 drill02 对完整核心清单复跑，正常、改写、恢复退出依次为 0、1（E_HASH）、0 |
| 09 | 浏览器原始结果 | 通过 | O 的 src/workshop/evidence/basics-1797950961213 全目录，核对 26 条、请求、异常、截图与构建。Q 的 edge-1797956986539 新增单球鼠标和 CDP 触摸轨迹、时标和画面 |
| 10 | 故意超时 | 通过 | O 的同级 replay-1797950959094-84jolg，命令退出 1，50 ms 预算，实测 59.898 ms，/steps/0 报 E_TIMEOUT。12 帧无输入、零结算，失败报告结构通过 |
| 11 | 独立报告 | 通过 | 本报告及 Q 的 results.json、trace01.log、protocol.json、review01.log。独立几何预期与程序结果分开 |
| 12 | 独立源码清单 | 通过 | independent.tsv 覆盖 Q 的 qa/ 全部 14 件。另将恢复程序修订 restore2.py 与两次恢复日志纳入 signed.tsv |
| 13 | 错误判胜变异 | 通过 | O 的 m0/drill-gotFhQ、Q 的 drill02 各保存变异、逐步轨迹、检出和恢复。原演练 311 步误胜，正常和恢复 340 步。QA 另用不同输入，401 步误胜，正常和恢复 430 步 |

## 判据与复算

- **C01 通过。** 对两版原型执行加载规则校验，重新验证 29 条注册能力。五类协议每类 1 正例、1 错字段、1 未知主版本，重复输入的协议名、路径、错误码和详情稳定。Level /seed、Capability /version、Solution /timeoutMs 均报 E_MINIMUM，Acceptance /cases 报 E_MINITEMS，Report /buildHash 报 E_PATTERN。主版本 999 均在 /schemaVersion 报 E_VERSION。逐份复核 19 份报告、原始帧、解法、反例、截图引用与构建和数据清单。
- **C02 通过。** [职责、目录与换题规则](../workshop/GOVERNANCE.md)与[协作规范](../03-AI团队协作规范.md)对应。C 保护引擎、播放器、协议与注册表、工具、入口、包清单、锁文件、类型和属性配置。B 单列 capabilities。A 限版本数据。其余默认保护。仅 QA 副本变异，作者不得访问独立库。盲题由负责人私选，范围外先换题，揭题或核心改动后须重审、重新冻结、换等难未见题。这里验证流程和检测能力，同机账户只读属性与摘要不能证明跨账号权限隔离。
- **A01 通过。** 原干净安装、类型、普通模式 1,187 通过另 6 跳过、观测模式 1,194 通过和双构建均有原始记录。本次从归档额外执行离线锁文件安装、类型、双构建和 6 个文件 155/155 专项。复核既有浏览器 26/26 的原始结果与测试代码，未将其标作本次重跑。两端暂停 2,050 ms 步数不变、单步 +1、恢复无补时跳变，切版往返与重置不重载。41 个生命周期样本逐点复核两版几何、纹理、刚体、碰撞体，监听断言通过。404 后 200，WebGL 2 和 WASM 启动故障均有提示并重试就绪，未知主版本拒绝。无未捕获页面错误。
- **A03 通过。** 单球 y=3 m 释放，独立引擎第 200 步 y=0.599931 m，速度为零。重新执行并比较两轮 8 组原始量全部一致。半径 0.5 m 对照球最终 y=0.499930 m。重力 −3/−9.81 m/s² 下半秒速度 −1.500/−4.905 m/s，质量 1/3 kg 同冲量后速度变化 6/2 m/s，摩擦升高使滑距 4.069→1.011 m，弹性升高使回弹 0.0716→1.5746 m。传感器第 39、84 步进出，速度 2 m/s，实体对照为零。阻尼令线速度和角速度各由约 4 降至 0.559，轴锁压制 X 位移和绕 Y 转动而保留约 1 m 的 Z 位移。

**真实浏览器输入与独立断言。** 已阅读历史摘要，原始记录产生在本次独立工作之前。00:28:43 在打开原始轨迹前封存 qa/expect.py，摘要 `a0f2574a46af74e9c5f6a5c51a5926c0f2d543bfe07d40e2dd7c07e36af4ff56`。球半径 0.6、0.5 m，传感盒中心 (0,1,0)、半尺寸 (1.2,1.5,2.5) m。逐帧以球心到闭盒最近点距离严格大于半径判完全分离，核验对象和碰撞体有效、在界内、未复位且均未抓持，连续 30 步才允许当步或下一步一次成功。预期不读程序计时、占区数或派生胜负。

| 输入 | 计划 / 实测 | 逐帧结果 |
|---|---|---|
| 原套件 390×844，鼠标及触摸 | 单球 8/8，双球 10/10 | 4 正例均恰在第 30 个有效步结算一次。鼠标、触摸首事件分别为单球 197、209 和双球 233、262。无输入、边缘相交、抓持、只移一球共 14 反例零结算 |
| 独立补测鼠标 1280×720 | 1/1 | 边缘松手 106 步、区外抓持 108 步均无胜利，第 451 步首次结算。成功后再点并等待 1.75 秒，无重复。初始至抓持约 60.08 物理步/秒 |
| 独立补测 CDP 触摸 390×844 | 1/1 | 对应 103、110 步，第 467 步首次结算，再点无重复。初始至抓持约 59.77 物理步/秒 |

原套件为 suite-1797949330395-L2csuc。补测从原干净副本提供的本机回环观测包运行，先后两段各 10 次移动，再点成功页外侧。抽看鼠标边缘图、触摸抓持及再次点击后画面，分别显示余量 1/1、松开手指和成功提示。物理步率不代表手机呈现 FPS。超时、补测、引擎注错均另计。

## 首败与恢复

1. [历史 M0](../workshop/M0.md) 的图标 404、胜利停表和单位错误按原文保留。原资料中的协议预检把数组长度读成 size，O 保留报错。QA 首次沙箱启动 Edge 退出、离线 npm 缓存缺件，Q 的 edge01.log、ci.log 留存。另开授权环境复测，仍用回环地址和离线锁文件。
2. 首次仅恢复源码和 lab，类型检查报缺其他测试引用的场景。补存同提交非 lab 关卡 JSON 后复测，check.log、check02.log 分列。归档覆盖 M0 编译与验证，未包含全库模型或全部 Git 历史。
3. QA 首轮额外假设任何时刻球底都不得低于台面 5 cm。drill01 正常组在第 48 步碰撞附近球心 y=0.532723 m 触发该假设。原 A03 检查碰撞阻挡和停止，未规定该瞬间阈值。保留原脚本与首败。00:33:44 再封存 expect2.py，摘要 `46c4dc5cc85ce2e1e772e6271bf536861ae52e83cfde4482e39173775455a211`。按 Level 空间边界核验，初落额外检查穿入量不超过一自由落体步、必须仍在区内、未抓取且无事件。满 60 步后的轨迹再交初版原断言交叉复核。碰撞、释放、计时与判胜要求均沿原标准。
4. 首次归档恢复程序仅将 lab 解压到复建路径，复算程序还要求原始证据相邻的数据副本，遇到缺路径。保留 restored.log。独立修订 restore2.py 只补解压位置，新目录从六份 ZIP 复原并重新计算，结果与 results.json 逐字节相同，见 restored2.log。

## 私有封存与复查

QA 在主线私有目录保管只读文件。按 UTF-8 路径字节排序、原字节 SHA-256、大小和路径以制表符分隔、LF 结尾。清单自身摘要如下，独立复查前先比对。signed.tsv 是附加摘要清单，无身份签名。迁移时一并保留两层清单、所列文件和 qa/，原材料不删。

| 清单 | SHA-256 |
|---|---|
| signed.tsv | `3dcd1b562964c4d8c29a4bb84e484b954c0bfdc78afa7b45dcbc675f9e53f092` |
| seal.tsv | `87b8c2ab472d5b64fb125753352fc2382aa483d1af65f7b741b7f6b7e0161fa7` |
| independent.tsv | `862e3fb890ed416527690cd58f20342acddbba72fbe6a14218fbd8c9b9ca4a86` |
| O 原始文件清单 | `a2b531650f531d8d9b67f726b5d55d13da92bd75a03704473b79132acc4aeb4a` |
| Q 独立记录清单 | `d84bc2c4b93fa178baf76f690967c8643f2b9b7d668cef05ffe15f57fd96dd24` |

在私有目录执行，使用全新输出名。复建须另开目录解压 source、data、fixtures，避免覆盖原始双包。浏览器复演取原提交及[原操作步骤](m0-ed3aaba.md)，从私有目录调用 qa/desktop.mjs。故障必须在隔离副本复演。

```powershell
Get-FileHash signed.tsv, seal.tsv, independent.tsv
python -B restore2.py restore-new 87b8c2ab472d5b64fb125753352fc2382aa483d1af65f7b741b7f6b7e0161fa7
python -B -m zipfile -e source.zip rebuild-new
python -B -m zipfile -e data.zip rebuild-new
python -B -m zipfile -e fixtures.zip rebuild-new
Set-Location rebuild-new/workshop
npm.cmd ci --offline --no-audit --no-fund
npm.cmd run check
npm.cmd run build
npm.cmd test -- experiments/physics.test.ts contracts/validate.test.ts engine/world.test.ts player/player.test.ts player/navigation.test.ts tools/replay.test.ts --maxWorkers=1 --no-cache --reporter=verbose
```

离线安装需要已缓存依赖。独立复核签注人为本次 QA 会话，未代替技术负责人或产品负责人签收。
