# M1 验收追踪矩阵

**M1 尚未正式签收。** 原提交 `be37fdc` 上复现 G01 含端点误拒，本轮修复后聚焦测试通过。新构建的整套实跑、首次失败、重跑、独立 QA 与剩余缺口统一以[本轮总复审](m1-final-review.md)为准。M0 收尾及 C03 暂缓，阶段准入仍阻塞。工作台里的三条演练签收不构成 H01。

## 如何查证

本表的 B 表示早期基座报告。总复审中 A、B、C 分别表示干净检出、首次修复和最终复测，两处 B 的含义不同。

按[01 产品需求](../01-产品需求.md)第 4–6 节和增补 02–08、[02 验收标准](../02-验收标准.md)同号用例及第 1–4 节、[05 任务计划](../05-后续工作任务计划.md)第 4、7 节核对。下表“通过”限于该行写明的开发检查、独立复算或演练。未复测的构建不继承历史结果。测试脚本和实现路径相对 [workshop](../workshop/)，未列人名的责任按 05 对应任务分工。

| 索引 | 对象与证据边界 |
|---|---|
| B | [基座开发](m1-basics.md)、[制关前复核](m1-preflight.md)、[首版三关](m1-levels.md)，负责定位早期实现、数值与失败记录 |
| U | [生产工具专项](m1-tools.md)、[机器摘要](m1-tools.json)，三关第 4 修订与实验场 3。独立操作包、故障与当时的 161 局分开统计 |
| J1 / J2 / J3 | [碰撞与拖拽](interaction.md)、[推动与长按](interaction-phase2.md)、[旋转视角](interaction-phase3.md)，三关分别为第 2、3、4 修订，实验场分别为 1、2、3 |
| E | [体验复评](m1-experience.md)，外置稿验证。已逐关以深比较核对 `candidate(id,true).level` 与生产第 6 修订相同。第 5 修订第一、三关的关卡配置只差修订号，第二关挡栏与滑车不能互证 |
| V | [R09 第 6 修订升级](r09-workbench.md)上半部，正式播放器 `30d68b54…`、观测包 `8ee95948…`。原机独立公开摘要 `.cache/qav6spec/public/v6-final-1797687659092.json` 及 `.cache/qav6a/public/v6-faults.json`。不调用私有断言 |
| F | 本轮同一工作区的[书桌与手感夹具](../workshop/tools/m1-review.test.mjs)、[调车搜索与撤销](../workshop/tools/rail-yard.test.mjs)、[新增生产版边界夹具](../workshop/tools/m1-boundaries.test.mjs)。完整干净检出见[总复审](m1-final-review.md) |
| C | [本轮最终复测](m1-final-review.md)和[机器索引](m1-final-review.json)。`be37fdc` 加本轮修复，正式包 `0f2324d3…`，观测包 `8d51ed8a…`。下列 V、U、J 等保留历史数据，当前结果以 C 同版记录为准 |

[版本清单](../workshop/tools/suites.json)的 current 仅含 [L01@6](../production/levels/L01/6/)、[L02@6](../production/levels/L02/6/)、[L03@6](../production/levels/L03/6/)。三关均有 level、solution、acceptance、layout、art、resources 和 preview.webp。V 原批 41/41，历史 12 个修订 104/104，lab 18/18，gallery 24/24，共 187/187。后两套按既有固定坐标用 390×844，不抵扣三关桌面或 C03d。第 5 修订不计入。初次 32/41、后续 40/41 等失败保留在 V，不拼装成功局。

## A 系列与 R01–R08

**本轮 C 对照**　A01–A06 的运行、配置、物理、输入和规则由 普通模式 631 项、观测模式 632 项测试、基础浏览器和交互专项复核，A07.1–A07.4 与 A08.1–A08.3 另核新操作包、错误恢复、双包隔离和独立故障。下面保留早期数值，以便重查版本来源。

| 02 编号 | 01 需求 / 05 任务 | 开发或演练结果 | 实现、测试与判据核对 |
|---|---|---|---|
| A01 | R01 / 1.2 | 通过 B、U | `player/main.ts`、`clock.ts`、`tools/basics.mjs`、`preflight.mjs`。依锁安装、类型、双模式与双构建。暂停 2050 ms 冻结，恢复无补时，同页重开、切关清除旧对象与监听。缺配置、模型、WebGL2、WASM 可见报错并重试，坏版本拦截 |
| A02 | R02 / 1.3 | 通过 B、U、F | `contracts/Level.schema.json`、`validate.ts` 与同目录测试。有效例可载入，重复 ID、未知行为、越界、悬空目标、缺标签、缺依赖、脚本、缺清空保护拒绝并定位。排齐辅助冲突、滑车非整站和多轴另验 |
| A03 | R04 / 1.2 | 通过 U | `engine/world.ts`、`experiments/physics.test.ts`。第 44 步碰桌，球心稳定于 0.49993 m。重力 −3/−9.81 时半秒降 0.3781/1.2365 m，6 N·s 对 1/3 kg 增速 6/2 m/s。摩擦 0.2/0.8 滑行 4.0692/1.0110 m，恢复系数同组回弹 0.0716/1.5746 m，阻尼 0/2 一秒后速度 4/0.5593 m/s。X 限位为零，Z 行 1 m。传感器第 39/84 步进出，实体阻于 X −0.75 m |
| A04 | R03 / 1.3 | 通过 B、U | `contracts/registry.json` 现有七类 29 条，`author.ts`、`m1.test.ts`、`tools/basics.mjs` 覆盖建书、复制、改色尺寸质量标签、删副本重载。原件 1 kg、副本 3 kg。碰撞尺寸可分设，`tools/publish.ts`、`contracts/art.ts` 校验模型与来源。完整外部资产库 C03a/b 单列 |
| A05 | R05 / 1.4 | 通过 B、U、V | `player/input.ts`、`effects.ts`、`engine/world.test.ts`。鼠标与浏览器触摸点击、拖放、吸附锁定、取消、越界复位、快速输入及重置，移动与开关行为、消灭去重、反馈和静音可通关。实际听感未测 |
| A06 | R06 / 1.3–1.4 | 基础通过 B、U，端点失败后通过 F | `capabilities/rules.test.ts`、`engine/world.test.ts`。比较、区间、近似、359° 与 1° 差 2°、ALL/ANY/NOT、复合体去重、空集和缺目标、暂停、中断、同一步内抓放。第 29 步不胜，第 30 步一次，胜后锁输入。新增端点见 G01 |
| A07 | R07 / 1.5 | 通过 U 的公开包演练 | [操作手册](../workshop/tools/OPERATOR.md)、`tools/workshop.ts`，按以下四项分查。第 6 修订原批回放只覆盖其中一部分 |
| A07.1 | R07 生产 / 1.5 | 通过 U | `tools/operator-kit.mjs`。新会话查询、从 lab@1 初始化、改书、校验、预览 HTTP 200、截图、单关触摸 1/1、sample 双输入 8/8、报告、静态构建、恢复比对，无手改正式数据。演练命令见 U 的 checks.operator |
| A07.2 | R07 生产 / 1.5 | 通过 U | `tools/production.test.ts`、`runs.test.ts`、`publish.test.ts`。重复初始化 E_EXISTS、坐标错类型 E_TYPE 均退出 1。悬空对象、错版错种子、缺件、空选和调用失败拒绝。恢复 equal=true、changes=[] |
| A07.3 | R07 自检 / 1.5 | 通过 V | `tools/suites.json`、`runs.ts`，四套按计划分别核对版本、种子、输入与失败项，正式缺件不得静默跳过。实验场、基座、发布、隔离故障和追加局另计 |
| A07.4 | R07 自检 / 1.5 | 通过 U、V 的自动报告 | `tools/replay-core.ts`、`runs.ts`、`site-check.mjs`。运行目录留计划、命令、工作树、版本摘要、设备、预期、实测、首败和新目录复测，发布仅保留运行文件。生产成本见下文 |
| A08 | R08 / 1.5、1.7 | 通过 U、V 对应检查 | `player/diagnostics.ts`、`debug-view.ts`、`tools/observe-check.mjs`。可查目标、实测与期望，正式发布隔离。新构建独立结果单列 |
| A08.1 | R08 可观测 / 1.5 | 通过 U | 位姿、投影、命中、可见性、接触、手势、性能和单位。U 红书距锚点 4.1246 m 对 0.06 m 仅适用于旧版。暂停 2.05 s 物理步/保持步 148/6，单步 149/7，恢复 150/8 |
| A08.2 | R08 隔离 / 1.5 | 通过 U、V | 50 ms 超时 E_TIMEOUT 定位 /steps/0，保留画面、输入、轨迹，正常预算重跑 1/1。缺证据或改件不能报告成功。正式静态清单与请求无观测入口、解法和脚本 |
| A08.3 | R08 独立复核 / 1.7 | 通过 V 原批复算和故障演练 | 18 正向、20 反例、3 偏移，另有双输入前景遮挡，三类变异检出及同种子恢复。两个封存批次分列，详见 T01、T02。新构建不得沿用旧故障摘要 |

## G、T 系列与体验回查

| 02 编号 / 05 任务 | 开发或复算结果 | 01 第 5–6 节判据与证据 |
|---|---|---|
| G01 / 1.6–1.7 | C、V 各 13/13，端点失败后通过 F | `capabilities/row.ts`、`rules.ts`、`player/placement.ts`。六种书序、整排平移，单本不计、整排偏差、书距上下限、书角与杯倾 10° 过、10.1° 拒。杯绕竖轴仍直立。两支笔互换入孔次序，低位侧推挡在筒外。推杯进出进度 0→1→0，推书成排再散 0→3→0。缺杯、错排、持杯不胜。六件有效归位松手、线速 ≤0.05 m/s 且角速 ≤0.1 rad/s 连续 30 步仅胜一次 |
| G02 / 1.6–1.7 | C、V 各 15/15，F 通过 | `engine/world.ts`、`player/orbit.test.ts`、`tools/m1-review-browser.mjs`。3 黄车、5 调度车按实际矩形和所有可达停靠位广搜，最短 10 步，7 局通关均 10 步。长拖不穿车，第二指取消 0 步，撤销占区与保持同步，全撤还原。受阻、未清空、持车、回轨不胜。车尾过线后展示，V 最长 3631.3 ms，C 最长 3667.6 ms，低于 5 s。不可达边界见下 |
| G03 / 1.6–1.7 | C、V 各 13/13，反向另 6/6，F 通过 | `engine/world.ts` 的 wanderStep、click、resetOutside 和 `tools/restart.mjs`。42/43/44 两种先后，测得 3.35、4.10 m/s，剩余 5.10 m/s。背景、只中一只、原位复点、越界复位或禁用不多计。0→1→2 后仅胜一次。重开回到原种子和两只存活 |
| T01 / 1.1、1.7 | 通过 C、V 独立复算 | C 首轮 41/41，19,501 帧、2,532 输入、10,017 次进度对照零差异，隔离三变异均检出且恢复正常。V 从非规则清单与原始世界量独立复算。18,652 帧、2,532 条输入、170,064 条接触，9,530 次可见进度无差异。21 局达标当步仅胜一次，20 局无误胜。隔离 L01 配置一本即胜、L02 实现留一辆即胜、L03 配置打一只即胜，分别在 218/570/32 步检出，基线和同种子恢复无事件 |
| T02 / 1.1、1.7 | 通过 C、V 真实输入 | `tools/replay-browser.ts`、`tools/basics.mjs`。1280×720 鼠标与 390×844 浏览器触摸，各关各输入连续三局。最短拖动 C 581.2 ms、V 559.5 ms、最少 10 个移动采样，附加三局首目标按下偏移均为 (+4,0) CSS px。移动目标按事件时刻核对。两种输入遮挡均命中 front，前景测试另计。360×800、430×932 为布局核查 |

**原批独立性限制。** V 初版预期清单 `f31494cc…` 用于故障注入。首次书距异议保留，按明确规格重封的 `149b6c3c…` 早于最终 41 局，晚于早期试跑。其 24 项端点自验验证的是复算程序，不能证明游戏本体的闭区间正确。共享账号、分目录和只读归档没有独立 ACL。历史归档不能证明新构建已经按 05 的 1.1 重新封存。

**本轮修复与边界。** 在原提交第 6 修订静止快照上，三书 X 为 −1.335、0、1.335 m 时净距算成 −0.015000000000000124 m。Z 为 0.70、0.80、0.92 m 时整排跨度算成 0.22000000000000008 m。金笔 X=2.56 或杯 X=2.48 m 也分别误拒 0.06、0.22 m 的端点。均可在合法的其余条件下连续 30 步复现。属于规则夹具失败，未发现对应的真人失败记录。本轮 `capabilities/geometry.ts` 处理双精度舍入，F 对含端点及超限 1e−10 m 分别断言，校验进度与首次事件。

V 两局回轨只连续清空 10 步，旧滚筒夹具只测第 1、4 修订。F 使用第 6 修订实车，清空 18 步即 0.300 s 后把末车拖回，第 19 步占区 1、保持归零。重新清空第 29 步仍不胜，第 30 步胜。另在第 29 步后分别移除、禁用、移出边界触发复位、置于相切位置或重叠 0.0001 m，均中断且未误胜。最后五项为隔离物理夹具，不计浏览器局数。

F 新增文件首次 3/10，六项因夹具读取无标签对象，一项因种子 43 的首个加速步先到转折点。修正标签筛选并断言目标正好三辆，转折点核对实际到达位置和下一完整步的 5.10 m/s。新文件普通与观测各 10/10，连同书桌、调车搜索共三文件各 51/51。两种模式不相加。在 workshop 下复现：

```powershell
node node_modules/vitest/vitest.mjs run tools/m1-review.test.mjs tools/rail-yard.test.mjs tools/m1-boundaries.test.mjs --no-cache
node node_modules/vitest/vitest.mjs run tools/m1-review.test.mjs tools/rail-yard.test.mjs tools/m1-boundaries.test.mjs --mode observe --no-cache
```

## I01–I52 交互专项

依据 01、02 增补 02–04，归入 05 的 1.2、1.4、1.7 及[专项计划](../07-R04-R05通用三维物理交互专项.md)。以下是 J1、J2、J3 和 U 在指定版本上的开发结果。固定书位、自由清障、旧笔筒等仅验证兼容性。实验场叠放不抵扣 G05。表内省略测试文件的 `.test.ts` 或工具的 `.mjs` 后缀。

| ID | 结果及依据 | 实现对应测试与实测重点 |
|---|---|---|
| I01 | 通过 J1、J3 | player/orbit、tools/desk-drag。正交与透视原地按下，边缘提起不误复位，四条笔路径初始漂移 <0.001 px |
| I02 | 通过 J1、J3 | player/orbit、landing。偏心锚点和转镜缩放后拾取保留，区分物体实点与指针 |
| I03 | 通过 J1、J3 | player/orbit、tools/view-review。匀速跟随误差 <2 px，竖提后的纵向分离由连线表示 |
| I04 | 通过 J2、U | engine/world、tools/desk-drag。正顶固定物与锁定杯，杯位不变 |
| I05 | 通过 J3、U | tools/desk-drag。鼠标及触摸两笔绕杯，横移 0.8 m 得 0.723–0.775 m，均超过 0.45 m |
| I06 | 通过 J2 | engine/pushLift、player/orbit。受阻反向可立即退，不消耗墙后指针历史 |
| I07 | 通过 J3、U | tools/desk-drag、engine/vertical。每 0.1 m 横移回拉，最大单步 <0.119 m，原地松手不追赶 |
| I08 | 通过 J1、J2 | engine/world、interaction。复合体斜撞、内角和第二面墙再次扫掠 |
| I09 | 通过 J1、J2 | engine/world、interaction。薄墙快速移动与同帧释放不越墙，传感器可通过 |
| I10 | 通过 J2、J3 | engine/world、productionPhysics。重复拿放、取消、越界归位不悬高，抽底后上层自然下落 |
| I11 | 通过 J1、J2 | engine/interaction。1/4 kg 对照，重复输入共用单步冲量预算，主动与被动开关可分别停用 |
| I12 | 通过 J2 | engine/interaction、world。固定、锁定、禁用、分轴限制及传感器不受非法推动 |
| I13 | 通过 J1、J2 | engine/interaction、player/effects。扫掠、落地、持续接触去重、分离重撞、材质、轻重与并发、静音暂停切关。听感另验 |
| I14 | 通过 J1、J2 | player/orbit、tools/interaction。鼠标与触摸拾取、转镜、取消及释放。失焦、丢捕获、第二指不粘手 |
| I15 | 通过 J2、U、V 各版 | tools/desk-drag、restart、replay-browser。历史绕杯、自由清障回区、追拍及重玩。V 改为相对排齐和调车，见 G01–03 |
| I16 | 通过 J2 | player/orbit、engine/productionPhysics。30/60/120 Hz 步进、接触、释放和结算一致 |
| I17 | 通过 J1、J2 | player/orbit、tools/interaction。横纵转镜、滚轮及双指限位，复位保留进度，经过可抓物不串手势 |
| I18 | 通过 J2、J3 | capabilities/stack、tools/interaction。鼠标和单指三层约 2.998h 稳定 60 步，59 步、平铺、手托、浮空、侧靠、塌落及中断不胜 |
| I19 | 通过 J1、J3 | player/orbit、landing、tools/covers。遮挡拾取、支撑阴影、四档布局、碰撞与抓点调试层及正式版隔离 |
| I20 | 通过 J1、U | contracts/interaction、tools/interaction-offline。旧版兼容，新参数错型、越界、冲突和引用有路径。类型、双测、双构建、离线回归 |
| I21 | 通过 J2 | player/orbit。鼠标超过 4 px、触摸超过 8 px 转推动，停满半秒不切换 |
| I22 | 通过 J2 | player/orbit。499 ms 等待，500/501 ms 可提起，排队的提前抬手不误抓 |
| I23 | 通过 J2 | player/orbit、tools/interaction。进度环随长按变化，完成、提前松开、推动和取消后清除 |
| I24 | 通过 J2 | player/orbit。空白转镜、点按、推动、搬运互斥，区分空闲缩放与持物调高 |
| I25 | 通过 J2、J3 | engine/productionPhysics、pushLift。非固定动态实体三轴自由，抓持临时定姿，释放恢复，锁定物不受影响 |
| I26 | 通过 J2 | engine/pushLift。等宽块搭边 10%、30% 均倒，中心可稳定 |
| I27 | 通过 J2 | capabilities/stack。逐层检查组合重心，面积合格但重心越界仍失败，居中连续 60 步方胜 |
| I28 | 通过 J2 | engine/pushLift。中心、偏心 0.35 m 的冲量与转动对照，单步重复输入 20 次不倍增 |
| I29 | 通过 J2 | engine/pushLift。驱动力无垂直分量，允许实际倾斜与滚动 |
| I30 | 通过 J2 | engine/pushLift、world。受压可抽出，受阻不重复爬升，调高、搬运及旋转吸附弧线检查实体 |
| I31 | 通过 J2、J3 | tools/oblique。重建蓝块斜撞黄块与杯子夹角，单向移动、停住、释放无周期反弹 |
| I32 | 通过 J2 | player/orbit、engine/productionPhysics。默认、斜视、30° 低角拾取与边缘提起，补偿无反向循环 |
| I33 | 通过 J2 | engine/pushLift。推动保留惯性，慢放落下，实验场快放上限 0.35 m/s，取消和锁定无附加冲量 |
| I34 | 通过 J2 | player/orbit、tools/basics。等待、推动和搬运中失焦、暂停、取消、重置、切关清除状态 |
| I35 | 通过 J2、U | tools/interaction、restart、covers、interaction-offline。双模式、构建、基座、实验场、三关正反和偏移、重玩、离线及布局分开统计 |
| I36 | 通过 J3 | player/orbit、tools/view-review。八方位缩放，平移误差 <0.001 mm，指针误差 <0.001 px |
| I37 | 通过 J3 | engine/vertical。无平移长按提升 XZ 偏差 ≤0.01 m，低角度不撞侧邻 |
| I38 | 通过 J3、U | engine/vertical、tools/view-review。U 六组落稳最大横漂 5.61 mm，J3 另扫 57 档小于 20 mm |
| I39 | 通过 J3 | player/orbit、engine/vertical。滚轮或辅助指升降，主指容差内水平偏移 ≤0.01 m |
| I40 | 通过 J3 | engine/vertical。定高平移，无遮挡高度误差 ≤0.01 m |
| I41 | 通过 J3 | tools/view-review、engine/vertical。六组方位俯角提起至 2.235 m，调高后 2.11 m |
| I42 | 通过 J3 | engine/vertical、engine/bounds.ts。四边四角仅限 XZ，主动越界复位 |
| I43 | 通过 J3 | player/landing。取向下首个实体接触，跳过自身和传感器，搭边提示不修改规则 |
| I44 | 通过 J3 | player/landing。横笔、杯底和偏心杯柄按姿态显示，局部抓点随物体走 |
| I45 | 通过 J3 | tools/view-review、engine/vertical。旧可见书位 6 组、笔孔 5 组、偏心 2 组，提示与释放一致，原地、过高、阻挡不误吸 |
| I46 | 通过 J3 | tools/oblique、desk-drag。斜推及搬运接触两物，超过 2 px 回弹均为零，笔可横滑绕行 |
| I47 | 通过 J3 | player/orbit、engine/vertical。转镜、缩放、按压、推动、调高互斥，取消无残留 |
| I48 | 通过 J3 | tools/view-review。1280→1000 改宽后原地取消，落稳偏移 ≤1.31 mm，无误吸附复位 |
| I49 | 通过 J3 夹具 | player/orbit。转屏、可视区变化及画布偏移清理旧坐标，可重新按下。实体手机转屏未测 |
| I50 | 通过 J3 | tools/view-review。用可见标记投影与物体定位，不读解法或搬运高度反算 |
| I51 | 通过 J3 | engine/productionPhysics。相同轨迹按 30/60/120 Hz 调度，连续稳定 60 步，同步且仅胜一次 |
| I52 | 通过 J3 | player/orbit、landing。正交与透视都测拾取、位移、调高，近平行射线拒绝远跳 |

## 缺口与优先级

| 优先级 | 结果与责任 | 后续核查 |
|---|---|---|
| P0 阶段准入 | 阻塞，负责人、集成与独立 QA | 05 明确 M0 收尾、C03 未解除。样板 1、2、4、5 退回，3、6 只作对照。不能据此宣布 M1 签收或开始冻结 |
| P0 同构建证据 | 原提交 G01 失败，修后 F 通过，完整结果见[总复审](m1-final-review.md) | 集成与独立 QA 对新双包分别绑定三关、遮挡、故障恢复与回归记录。V 的旧哈希和 U 的操作包仅能证明当时结果。凡总复审未覆盖的必测项仍为未测 |
| P1 体验 | 未测，产品负责人、设备测试 | 新版低角度抓笔绕杯、双孔可读性、推动与进度反馈、极窄横屏调车误触及解谜难度、末只追拍、听感与转镜发现性需人工实玩。44 px 热区为建议。R09 的 REDMI 微信第三关反馈单列，A09.5a 只保留手机画面未归档备注，按负责人意见不追补 |
| P1 最终交付 | D01/D02 阻塞，正式 D03、T03、H01 未测 | 由测试者与负责人另按七关口径执行。工作台 20 轮、浏览器触摸与单机关卡演练均不抵扣 |
| P2 生产观察 | 未测，集成记录 | 按 05 第 7 节，三关升级首轮作者回放 32/41，修订后整套 41/41。首次制关耗时、正式人工首过率、人工介入和成本未见可核实的第 6 修订逐关记录，记未知。测试耗时不折算开发成本 |
