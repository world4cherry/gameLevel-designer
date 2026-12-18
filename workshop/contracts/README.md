# M1 数据契约 · v1

本目录是受保护的基座，不属于制关写区。五个 `*.schema.json` 是 JSON Schema draft-07；`$id` 用作离线标识符，不访问网络。第三方工具应将五份同时按 `$id` 注册（共用 Solution 的 ID、修订、种子与输入定义），再做引用和语义校验；只用 Schema 不等于完成联调。`validate.ts` 适用于 Vite 和 tsx，不导入 Node 文件 API、解法实例、断言库或测试数据。`cli.ts` 仅 Node 使用。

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
- 默认使用模板碰撞形状及物体尺寸。可通过 `physics.collider` 指定单独的 `shape` 和全尺寸 `size`，或用 `physics.parts` 声明 1–16 个局部碰撞体，两项互斥。每个部件需要 `shape`、`size`、相对于刚体的 `offset`（米），形状为 `ball` 或 `box`，球体各轴相等。多部件相交按对象 ID 去重。
- 同一对象的每种行为最多一次。非固定物体可用 `drag`，`plane` 为 XZ，`lift` 为提起高度。`snap` 依赖拖拽，释放点与 `position` 的三维距离不超过 `radius` 时归位，可选 `rotation` 和 `lock`。`click` 的 `action` 可为 `toggle` 或 `eliminate`，仅前者可声明初始开关 `initial`。`wander` 只支持运动学刚体，使用 `min`、`max` 和 `speed`。点击和随机移动可以共存，二者和同一物体的拖拽互斥。
- `winCondition` 支持 `all`、`any` 的非空 `children` 及 `not`、`hold` 的 `child`，最多 32 层、1024 节点。按初始标签选择的集合不得为空。`still` 默认线速度上限 0.05 m/s、角速度上限 0.1 rad/s。`at`、`angle` 校验目标锚点距离和指定轴的最短角差。两个条件均需显式 `tolerance`。
- `compare` 支持 `x/y/z/speed/angularSpeed` 数值属性和 `on/alive/locked/dragging` 布尔属性。布尔值仅允许 `==`、`!=`，坐标禁用这两个运算符。数值可用大小比较、`between` 闭区间或 `approx` 及显式容差。`eliminated`、`countInZone` 的比较值使用非负整数。空区可达成的清理条件必须在同一个 `hold → all` 下直接列出同标签的 `targetsValid`、`allReleased` 和对应区域 `countInZone == 0`，参见[协议示例](examples/level.json)。
- 读取 `on` 的目标必须有 `click` 行为且 `action` 为 `toggle`。`eliminated` 的标签组中至少要有一个 `click` 目标的 `action` 为 `eliminate`。这两项在加载前检查，避免把无交互物体的默认值当作有效状态。
- `onWin` 仅一次 `showSuccess`，可配置 `message` 及 `motion`。动画通过 `target` 指定现有物体，`to` 为世界坐标终点，`seconds` 最多 5 秒。使用 `art@1` 时，动画目标和有行为的物体必须各自绑定模型。
- 要验证整个模型越线时，在 `motion` 内声明 `"finish":{"axis":"x","direction":1,"line":1}`。轴为世界坐标 x/y/z，方向为 1 或 -1，终点线坐标在 ±100 米内。以模型实际渲染几何包围盒在该轴的最小值（负向取最大值）为尾端。起始尾端不可已越线，终点中心和尾端都须严格越线，否则报错并提供重试。演出只平移，保持获胜时的姿态。观测包 `presentation.history` 按渲染帧记录物理步、单调时间（毫秒）、呈现时间（秒）、世界位置及边界，末条 `pageShown` 表示成功页打开。暂停区间见 `pauses`。逻辑成功使用物理帧的 `events`，不依赖弹窗时间。

## 接口与边界

`validate(name: string, data: any, level?: any): void` 成功不改输入，失败抛 `ContractError`（`protocol`、JSON Pointer `path`、`code`）。`name` 大小写敏感。主版本均必填 `schemaVersion: 1`。`default` 为作者和引擎提供约定，不会填补缺失的必填字段或静默迁移。未知主版本 `E_VERSION`：保留原文，建立新修订，按已批准映射显式迁移再复测，禁止单改版本号跳过迁移。结构错误码为 `E_` 加 Schema 关键字大写，如 `E_REQUIRED / E_TYPE / E_ENUM / E_MINIMUM / E_ADDITIONALPROPERTIES`；引用、重复、依赖与冲突分别为 `E_REF / E_DUPLICATE / E_DEPENDENCY / E_CONFLICT`；文件错误 `E_FILE`。

- **Capability** 支持单条和目录解析，数组作为封闭目录检查重复、未知引用、依赖环和冲突。描述符不能注册可执行代码。`parameters` 记录类型、单位、默认值及范围，`default:null` 表示无固定默认值。必填项以 Level Schema 为准。七类内置能力及程序化几何来源见 `registry.json`，内部使用标识不授予第三方发布权。`railway@1` 和 `rock@1` 是产品示例的 `studio@1` 和 `ball@1` 兼容别名，不含专关行为。
- **Level** 使用米、千克、秒，Y 向上、XZ 拖动，全尺寸三元组、球等径。初始内置能力省略 `version` 表示 1。默认尺寸见模板 `geometry.size`，书本为 `[1,0.2,1.4]`，其余为 `[1,1,1]`。默认颜色 `#ff784e`、质量 1、摩擦 0.6、弹性 0.2、阻尼 1、锁旋转。对象与区域共用 ID 空间。固定 1/60 秒，物理后先标记失效和复位，再采样、判条件、连续计时、单次结算和反馈。暂停冻结，中断清零。检测按碰撞体相交、按对象去重，不以中心点代替。运行行为还需要实测。
- **Solution**：与后两种文档一样，必须提供第三参 Level（`E_CONTEXT`），核对 `levelId/revision/seed`。按顺序 `click/down/move/up/wait`，等待不带位置，其他动作只能给对象 `target` 或屏幕 CSS px 的 `x,y`。按下后方可移动、抬起；标准解不留悬空按压。`durationMs`、单步和全局 `timeoutMs` 都显式填写。预算不足是可执行的超时负例，不能判 Schema 错；执行器必须按真实时钟判超时失败。连续移动由输入端插值，T02 的实际轨迹、时长和命中另行留证。
- **Acceptance**：单文件只有一种 `source`（`author` 或 `independent`），`initial:reset`，可空步骤或保持按下，`observeMs` 观察；`expected.raw` 为原始数值/布尔量，数值按绝对容差、布尔量精确匹配，另验 `settlements`。缺量不可通过。该标记不能代替独立仓库权限隔离。
- **Report**：一局一条。`caseId` 可为执行器的解法/故障实验编号；反例报告用 `validateCaseReport(report,level,acceptance)` 或 CLI 第四个参数额外校验用例归属。`input` 是实际输入记录，可带对象 `target/hitId` 或空命中 null。允许保留运行器扩展观测量；不执行其中内容。通过要求非空证据路径及空错误码，其余结果给错误码。`manual` 和 `failures` 是字符串历史，不得因重试删除。校验器不访问证据文件、不重算构建清单、不复判结果、不代签；集成和独立测试需核实路径、哈希、真实输入与原始量后再作阶段结论。
