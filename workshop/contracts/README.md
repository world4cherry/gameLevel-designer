# M1 数据契约 · v1

本目录是受保护的基座，不属于制关写区。五个 `*.schema.json` 是 JSON Schema draft-07；`$id` 用作离线标识符，不访问网络。第三方工具应将五份同时按 `$id` 注册（共用 Solution 的 ID、修订、种子与输入定义），再做引用和语义校验；只用 Schema 不等于完成联调。`validate.ts` 适用于 Vite 和 tsx，不导入 Node 文件 API、解法实例、断言库或测试数据。`cli.ts` 仅 Node 使用。

## R10 · 查询已装配能力与验证引用

以下为仓库开发者命令，在 workshop 目录执行。公开包作者只用发放的 `author-run.mjs`，详见[作者指引和一页设计单](AUTHOR.md)。`list` 保留原描述符数组，`search` 附命中字段和限制，`inspect` 检查同对象依赖与冲突，`assets` 单列素材。能力表来自当前静态装配，检索词和建议不参与装配。预审 `assess` 只给分类建议。

### 既有任务复盘（开发侧）

以 L01 第 6 修订的中文指令作案例，目录依据为同一候选的静态装配。依赖实际输入、松手和持续稳定，假设默认视角可看清目标。A 类建议限现有能力及已批准资源，范围和预算由接收方核验。候选验证见 `author-guide.test.ts`。不将此复盘作为新任务的独立生产记录。

| 编号与要求 | 能力与依据 | 正反验证 | 反馈和纠错 |
|---|---|---|---|
| 1 三本书横排对齐，顺序不限 | drag@1、row@1，按 X 排序 | 换序后整齐可过，错行应拒绝。查深度差、间距与姿态 | 对齐后显示完成，移出即回退，可继续推齐 |
| 2 蜡笔按色入筒 | drag@1、snap@1、at@1、angle@1 | 正确入筒，近筒或姿态不符不计。查位置和角度 | 显示两笔进度，偏差时重新拿起 |
| 3 杯放垫 | drag@1、snap@1、at@1、angle@1 | 杯到位且直立，缺杯或手托不胜。查中心和倾角 | 识别垫位，重新放置 |
| 4 长按拿起并完成整理 | hold@1、all@1、targetsValid@1、allReleased@1、still@1 | 单指或鼠标长按提起，全部释放并静止保持才结算。中断后重新计时 | 指令和长按进度帮助辨识推提，可重放和重置 |

无提示观察重点是玩家能否区分推动和提起、理解横排无需指定书位、主动纠正被挡物。增大横排容差会降低操作难度，需反测过宽导致的误判。体验意见未采集，不代替人工签收。

```powershell
node --import tsx contracts/author.ts list
node --import tsx contracts/author.ts list rule hold@1
node --import tsx contracts/author.ts refs contracts/examples/level.json
node --import tsx contracts/author.ts list rule hold@2
```

前三条成功退出。最后一条是未知版本反例，预期退出 1 并报 `E_CAPABILITY`。关键词允许模糊匹配，完整 `ID@主版本` 按大小写精确查找。七类为 scene、object、material、behavior、interaction、rule、feedback。空单位表示无单位，空状态或事件列表表示未单独声明。对象的 ID、标签、刚体类型和行为列表由 Level 结构定义，颜色归 solid。单独校验 Capability 描述符只证明格式和引用合法，不能安装代码。

`refs` 先完成 Level 校验，返回 ref、category 和引用路径 paths，依赖沿用引入它的路径。例中 rock@1 经 ball@1 使用 solid@1，drag@1 使用 pointer@1。缺省组件版本沿用 1，场景和模板始终写完整引用。冲突按同一对象检查，另一个对象可以使用其他手势。此表仅说明已装配和引用情况，完整交付还须另验美术许可、资源、实际输入和画面。

### 受信谓词接口与 E02 复核

生产追加清单 `contracts/assembly.ts` 当前为空。仅基座维护者在获准扩展时可追加经审查的静态导入及新 ID。包遵循 `contracts/predicates.ts` 的 PredicatePackage，提供主版本、说明、来源、许可、依赖、冲突、状态、参数与同步布尔函数 evaluate。禁止覆盖旧 ID、引入外部依赖、环境读取及写入世界。纯度需代码审查，冻结输入无法隔离任意 JavaScript。关卡不能指定模块路径或提供实现。

Level 的扩展节点必须同时给出 `type="predicate"`、id、version、target 和 params。当前生产版会拒绝所有此类引用。参数只接受布尔或有限数值，数值须声明单位和闭区间。无默认值即必填。校验及执行共用同一约束，有默认值时仅为调用补齐，不改写数据。函数只收到目标声明字段的冻结副本及参数。可选字段有 position、rotation、velocity、angularVelocity、alive、dragging、locked。规则详情 actual 给出本步实测值，expected 给出 ref 和生效参数。松手、保持、中断与一次结算仍由公共解释器负责。

在源码工作区执行 `node node_modules/vitest/vitest.mjs run contracts/e02.test.ts contracts/predicates.test.ts`。测试构建单独替换静态清单，检查双向判定、原始物理步、非法参数、依赖环及旧语义，并在内存比对两份规则构建的输入图。发布时还要分别核对正式、观测和公开工具整包，排除测试夹具及其标识。这里的测试不构成实际 B 类制关或正式验收。

## M1 体验稿新增参数

- `angle.axis="up"` 以物体局部 +Y 与世界 +Y 的实际夹角判断直立程度。目标角为 0–180°，容差含边界。绕竖直方向转动不影响直立判定，原 x、y、z 轴判定保留。
- `row` 通过 tag 选择至少两个有显式尺寸、无固定吸附锚点的动态物体。按 X 排序，中心高度距 centerY 不超过 0.04 m。整排 Z 跨度不得超过 tolerance，各轴角差不得超过 angle，相邻 X 净距须在 −0.015 m 至 maxGap 之间。进度取最长连续段，单件不计入。可选 assist 为拿起后松手时的邻行辅助距离，要求根条件为 hold → all，成员使用 vertical 且只属于一个启用辅助的组。松手和静止需在关卡中另行声明。
- `snap.viaTop` 要求有 aimHeight 的竖直拿放。释放时中心必须高于目标中心。转向后依次扫掠至目标正上方、再竖直下降，任何一段受阻均不吸附。
- `drag.rail=[最小中心坐标,最大中心坐标,站距]` 仅适用于单水平轴可动的运动学物体，单独使用 drag，单位为米。两端及初始位置须为整站。沿轨拖动遇阻停止，松手停靠，取消还原，实际换站计一步。仅滑车移动进入撤销记录。
- `wander.lastSpeed` 要求同一物体可点击消灭。全场初始多个可消灭目标降至最后一个时使用该速度，单位为 m/s。未设置时沿用原速度。

## 重现（在 workshop 目录安装锁定依赖后）

```sh
npx tsx contracts/cli.ts Capability contracts/registry.json
npx tsx contracts/cli.ts Level contracts/examples/level.json
npx tsx contracts/cli.ts Solution contracts/examples/solution.json contracts/examples/level.json
npx tsx contracts/cli.ts Acceptance contracts/examples/acceptance.json contracts/examples/level.json
npx tsx contracts/cli.ts Report contracts/examples/report.json contracts/examples/level.json contracts/examples/acceptance.json
npx vitest run contracts --reporter=verbose
```

错误演练：`npx tsx contracts/cli.ts Solution contracts/examples/level.json contracts/examples/level.json` 必须退出 1，stderr 含 `Solution /levelId E_REQUIRED`；正常退出 0。Vitest 为每类构造有效、错字段、未知主版本样本并测试交叉引用；随目录附带的 Level 是产品 §5 原文，工作区有基线时对照原文检验。所有 examples **只测数据契约**，不是独立验收、输入回放或性能证据。示例 Report 标记未测，零哈希是占位符，不纳入验收。

## 查询能力与编辑对象

在 `workshop` 运行以下 PowerShell 命令。查询匹配类别及 ID 或描述中的关键词，输出 JSON。示例在本地缓存目录使用数据副本，不写入正式关卡。

```powershell
node --import tsx contracts/author.ts list
node --import tsx contracts/author.ts list object 书本
node --import tsx contracts/author.ts list rule
$folder = New-Item -ItemType Directory -Path ".cache/edit-$([guid]::NewGuid().ToString('N'))"
$second = Join-Path $folder.FullName '2.json'
$third = Join-Path $folder.FullName '3.json'
node --import tsx contracts/author.ts edit contracts/examples/level.json contracts/examples/edits.json $second
node --import tsx contracts/author.ts edit $second contracts/examples/remove.json $third
node --import tsx contracts/cli.ts Level $third
```

第一批[编辑](examples/edits.json)通过 `add` 新增书本、`clone` 复制、`update` 改副本颜色、尺寸、质量和标签。第二批[编辑](examples/remove.json)通过 `remove` 删除副本。操作按数组顺序执行。修改 `physics` 时逐字段合并，数组和独立碰撞体整体替换，既有 ID 不允许用 `fields` 覆盖。每批校验通过后修订号递增一次，只写入新文件。尝试重复运行最后一批会因文件已存在退出 1。正式制关还要同步解法、反例、截图和美术清单，本工具只生成 Level。

## M1 运行配置

- 场景可指定 `title`、`task`、`camera`（默认 `orthographic`，也可用 `perspective`）。没有检测区时传 `zones: []`。保留旧关卡对 `art@1` 的可选引用。
- `rotation` 为 XYZ 角度。非固定刚体的初始位置、吸附位置与随机移动范围受 X ±4、Y [−3,10]、Z ±3.5 约束。轴开关 `physics.translations`、`physics.rotations` 按 XYZ 顺序给出三个布尔值，true 表示允许。后者优先于 `lockRotation`。
- 默认使用模板碰撞形状及物体尺寸。可通过 `physics.collider` 指定单独的 `shape` 和全尺寸 `size`，或用 `physics.parts` 声明 1–16 个局部碰撞体，两项互斥。每个部件需要 `shape`、`size`、相对于刚体的 `offset`（米）。碰撞形状可选 `box`、`ball` 或 `cylinder`。球体三轴等径，圆柱沿局部 Y 轴，尺寸为 [直径, 高度, 直径]。多部件相交按对象 ID 去重。
- 同一对象的每种行为最多一次。非固定物体可用 `drag`，`plane` 为 XZ，`lift` 为提起高度。`snap` 依赖拖拽，释放点与 `position` 的三维距离不超过 `radius` 时归位，可选 `rotation` 和 `lock`。`click` 的 `action` 可为 `toggle` 或 `eliminate`，仅前者可声明初始开关 `initial`。`wander` 只支持运动学刚体，使用 `min`、`max` 和 `speed`。点击和随机移动可以共存，二者和同一物体的拖拽互斥。
- `winCondition` 支持 `all`、`any` 的非空 `children` 及 `not`、`hold` 的 `child`，最多 32 层、1024 节点。按初始标签选择的集合不得为空。`still` 默认线速度上限 0.05 m/s、角速度上限 0.1 rad/s。`at`、`angle` 校验目标锚点距离和指定轴的最短角差。两个条件均需显式 `tolerance`。
- `compare` 支持 `x/y/z/speed/angularSpeed` 数值属性和 `on/alive/locked/dragging` 布尔属性。布尔值仅允许 `==`、`!=`，坐标禁用这两个运算符。数值可用大小比较、`between` 闭区间或 `approx` 及显式容差。`eliminated`、`countInZone` 的比较值使用非负整数。空区可达成的清理条件必须在同一个 `hold → all` 下直接列出同标签的 `targetsValid`、`allReleased` 和对应区域 `countInZone == 0`，参见[协议示例](examples/level.json)。
- 读取 `on` 的目标必须有 `click` 行为且 `action` 为 `toggle`。`eliminated` 的标签组中至少要有一个 `click` 目标的 `action` 为 `eliminate`。这两项在加载前检查，避免把无交互物体的默认值当作有效状态。
- `onWin` 仅一次 `showSuccess`，可配置 `message` 及 `motion`。动画通过 `target` 指定现有物体，`to` 为世界坐标终点，`seconds` 最多 5 秒。使用 `art@1` 时，动画目标和有行为的物体必须各自绑定模型。
- 要验证整个模型越线时，在 `motion` 内声明 `"finish":{"axis":"x","direction":1,"line":1}`。轴为世界坐标 x/y/z，方向为 1 或 -1，终点线坐标在 ±100 米内。以模型实际渲染几何包围盒在该轴的最小值（负向取最大值）为尾端。起始尾端不可已越线，终点中心和尾端都须严格越线，否则报错并提供重试。演出只平移，保持获胜时的姿态。观测包 `presentation.history` 按渲染帧记录物理步、单调时间（毫秒）、呈现时间（秒）、世界位置及边界，末条 `pageShown` 表示成功页打开。暂停区间见 `pauses`。逻辑成功使用物理帧的 `events`，不依赖弹窗时间。

### R04/R05 三维交互

- `scene.framing` 是 `studio@1` 和 `railway@1` 的可选取景参数。省略时沿用原镜头，默认正交，原有透视也不变。填写时须显式指定 `scene.camera`。正交 `orthographic` 对应 `profile: "parallel@1"`，透视 `perspective` 可选 `"mild@1"` 或 `"natural@1"`。预设名属于参数值，查询能力时用 `author search scene 取景`。
- `framing.min` 和 `framing.max` 为世界坐标三元组（米，每轴 ±10000 以内）。下界逐轴严格小于上界，闭区间须包含 `orbit.center` 或默认中心（美术场景 `[0,0.4,0]`，其余 `[0,0.6,0]`）。使用取景参数时缩放范围须包含 1。校验通过后还须在实际视口验证近远裁剪、初始物体、抬升路径与遮挡。
- `scene.orbit` 是可选对象，省略时固定镜头，空对象启用默认环绕。`center` 可指定世界内三维坐标。`yawLimit` 为单侧水平角上限，0–180°，默认 180° 连续转动。仰角 `minPitch/maxPitch` 各 5–89°，默认 25–85°。缩放 `minZoom/maxZoom` 各 0.1–5，默认 0.75–1.8。下限不能高于上限。
- `physics.material` 可选 wood、paper、ceramic、metal、plastic、stone 或 rubber。`physics.pushable` 默认 false，仅动态刚体可开启。主动推动由拖拽物的 `drag.canPush` 控制，默认 false。开启后可指定 `maxPushForce`，大于 0 且不超过 500 N，默认 15 N。锁定和固定优先于推动。
- `physics.stackSurface` 默认 false，供自适应提升寻找可放置面。`drag.liftMode` 默认 fixed，指定 adaptive 时要求允许竖向平移。两者仅影响移动辅助，实际落地由刚体与支撑面决定。
- 第三阶段用 `gesture:"pushLift"` 配合 `liftMode:"vertical"`，省略 `lift`。按原始命中高度平面求水平意图，提起和调高沿世界 Y。搬运的目标中心、实际抓取点、指针、首接触轮廓分开观测。旧模式保持原有抓取行为。
- `snap.heightTolerance` 可选，0–13 m。提供时分别比较 XZ 距离与 radius、垂直距离与 heightTolerance，省略时继续比较三维距离。`snap.aimHeight` 仅为 vertical 提供可见入口的世界 Y 值，范围 -3 至 10 m。靠近高位入口时逐渐校正水平瞄准偏差，实际归位仍检查距离、旋转和扫掠。普通桌面轮廓不需设置此项。
- `{"type":"stack","tag":"blocks","floor":"mat"}` 必须与同标签的 `targetsValid`、`allReleased`、`still` 同置于 `hold → all` 中。指定水平固定单箱体地板和至少两个等尺寸、直立、无高度锁定和吸附锁定的动态单箱体。允许绕 Y 轴转动。物理后按中心高度排序，逐层核对地板到顶层的真实接触，上向法线分量 ≥0.9，接触间隙绝对值 ≤0.02h，水平投影重叠面积 ≥25%，堆顶距地板 ≥(层数−0.2)h，h 为单层高度。观测详情 `actual.links` 记录从地面起连续成立的支撑关系，`heightRatio` 为堆顶相对高度。三层连续一秒的完整配置见[实验场](../../production/levels/interaction/1/level.json)。

### 移动推动与长按拿起

- `{"type":"drag","plane":"XZ","gesture":"pushLift","canPush":true,"carryHeight":2.8}` 启用新版手势。长按 500 ms 拿起，超过位移阈值先进入推动时保持推动。省略 `gesture` 保留旧控制。新版要求动态刚体、允许竖向平移、三轴可转、`canPush:true` 且禁用 `adaptive`。新版默认开放旋转，显式配置时须用 `lockRotation:false`，轴开关须全部允许。
- `carryHeight` 是新版必填的搬运目标高度，取世界坐标中刚体中心的 Y 值，范围 0.05–6 m。`releaseSpeed` 是搬运释放时的速度上限，范围 0–5 m/s，默认 0。省略新手势时不可提供这两项。推动结束保留物理惯性。
- 可选 `physics.angularDamping` 范围 0–1000 s⁻¹，默认沿用线性阻尼 `damping`。新版组合碰撞体按体积分配总质量，旧版保留各部件均分。
- 若 `stack` 标签中含有 `pushLift` 物体，同组方块须全部可自由旋转。翻转后允许等高的面着地，面法线与竖直方向偏差上限 1°。每一步使用各层碰撞体上下接触面的实际水平投影计算重叠多边形。在每处承重接触上，将直接承托的方块及其上所有层的 `worldCom` 按 `mass` 加权，投影须落在重叠多边形内或边界上。缺失质量或重心时不累计时间。通过的支撑关系在 `actual.links[].loadXZ` 记录组合重心投影。越界时 `actual.unsupported` 记录该层物体、投影和支撑多边形。面积、法线、间隙、高度、静止和连续时长仍须满足原约束。

### 程序化美术与关卡导航

`art@1` 支持在 layout.json 使用 `models`。每组可用 `bind` 绑定一个物体，未绑定组采用世界坐标。一个物体最多绑定一组程序几何或一个 GLB。所有组共不超过 600 个部件。纯程序几何场景的 placements 和派生 assets 为空数组，自行提供底板和危险区标识。物理以 Level 为准。导航条目支持跨关卡 `id`、`revision` 与 `label`，省略 id 保持原修订切换行为。

每个部件以米为单位给出 `at` 中心、`size` 全尺寸、`color` 六位十六进制色和 `shape`。形状包括 box、ball、cylinder、cone、torus、ring、capsule。可选参数有 XYZ 角度 `rotation`、圆角 `radius`、环管半径 `tube` 和按物理步绕 Z 轴摆动的角度 `flutter`。程序几何与外部 GLB 来源分开记录，示例见 [L01 美术布局](../../production/levels/L01/1/layout.json)。

## 接口与边界

`validate(name: string, data: any, level?: any): void` 成功不改输入，失败抛 `ContractError`（`protocol`、JSON Pointer `path`、`code`）。`name` 大小写敏感。主版本均必填 `schemaVersion: 1`。`default` 为作者和引擎提供约定，不会填补缺失的必填字段或静默迁移。未知主版本 `E_VERSION`：保留原文，建立新修订，按已批准映射显式迁移再复测，禁止单改版本号跳过迁移。结构错误码为 `E_` 加 Schema 关键字大写，如 `E_REQUIRED / E_TYPE / E_ENUM / E_MINIMUM / E_ADDITIONALPROPERTIES`；引用、重复、依赖与冲突分别为 `E_REF / E_DUPLICATE / E_DEPENDENCY / E_CONFLICT`；文件错误 `E_FILE`。

- **Capability** 支持单条和目录解析，数组作为封闭目录检查重复、未知引用、依赖环和冲突。描述符不能注册可执行代码。`parameters` 记录类型、单位、默认值及范围，`default:null` 表示无固定默认值。必填项以 Level Schema 为准。七类内置能力及程序化几何来源见 `registry.json`，内部使用标识不授予第三方发布权。`railway@1` 和 `rock@1` 是产品示例的 `studio@1` 和 `ball@1` 兼容别名，不含专关行为。
- **Level** 使用米、千克、秒，Y 向上、XZ 拖动，全尺寸三元组、球等径。初始内置能力省略 `version` 表示 1。默认尺寸见模板 `geometry.size`，书本为 `[1,0.2,1.4]`，其余为 `[1,1,1]`。默认颜色 `#ff784e`、质量 1、摩擦 0.6、弹性 0.2、阻尼 1。默认锁旋转，`pushLift` 默认开放旋转。对象与区域共用 ID 空间。固定 1/60 秒，物理后先标记失效和复位，再采样、判条件、连续计时、单次结算和反馈。暂停冻结，中断清零。检测按碰撞体相交、按对象去重，不以中心点代替。运行行为还需要实测。
- **Solution**：与后两种文档一样，必须提供第三参 Level（`E_CONTEXT`），核对 `levelId/revision/seed`。按顺序 `click/down/move/up/wait`，等待不带位置，其他动作可给对象 `target`、屏幕 CSS px 的 `x,y` 或世界坐标 `world`，点击还可用 `repeat: true` 重用上次按下点。按下后方可移动、抬起；标准解不留悬空按压。`durationMs`、单步和全局 `timeoutMs` 都显式填写。预算不足是可执行的超时负例，不能判 Schema 错；执行器必须按真实时钟判超时失败。连续移动由输入端插值，T02 的实际轨迹、时长和命中另行留证。
- **Acceptance**：单文件只有一种 `source`（`author` 或 `independent`），`initial:reset`，可空步骤或保持按下，`observeMs` 观察；`expected.raw` 为原始数值/布尔量，数值按绝对容差、布尔量精确匹配，另验 `settlements`。缺量不可通过。该标记不能代替独立仓库权限隔离。
- **Report**：一局一条。`caseId` 可为执行器的解法/故障实验编号；反例报告用 `validateCaseReport(report,level,acceptance)` 或 CLI 第四个参数额外校验用例归属。`input` 是实际输入记录，可带对象 `target/hitId` 或空命中 null。允许保留运行器扩展观测量；不执行其中内容。通过要求非空证据路径及空错误码，其余结果给错误码。`manual` 和 `failures` 是字符串历史，不得因重试删除。校验器不访问证据文件、不重算构建清单、不复判结果、不代签；集成和独立测试需核实路径、哈希、真实输入与原始量后再作阶段结论。
