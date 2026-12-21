# 任务作者首读

本包供 H10 受控演练。阅读 `task.json` 的任务要求、有效期、版本键、种子、允许材料、测试计划和预算，再阅读 [能力查询与设计单](AUTHOR.md)。新建从空白目录起步，返修仅可读取已授权父版。没有任务、材料不符、版本过期或需要改公共代码时暂停并交回集成者。工具记录不构成整场独立制关证明。

## 工作环境

使用 Node 24 和已安装的 Edge，或由环境负责人在 Linux 提供受信 Chromium。无需联网安装，浏览器访问本机回环。只读包必须和写区分离。作者只在本任务的 `data`、`selfcheck` 和 `evidence` 工作。命令从全新空写区运行，退出码 0 表示该步成功，非零时按本次报错位置和尝试记录排查，不可删除失败。仅预检不代表全检。

## 受限会话首读

环境组提供**同一场持续会话**和独立签发的摘要。只读 `public`，只在本次写区工作。先读 `public/task.json` 与 `public/kit.json`，核对任务、身份、基座、签发时间、到期时间、`parent`、`retry`、预算和计划。首交无父版，不应看到既有配置与解法。返修仅可用本任务授权的本人直接父版、公开复现和指令。若材料越界或被要求借用外部文件，立即暂停并上报，保留已收信息的来源和时间。

若环境组提供逐行 JSON 通道，每行只提交一个对象，检查返回值后再继续。不要执行外壳命令。示例为独立请求，按所在步骤使用。

~~~json
{"op":"read","path":"public/task.json"}
~~~

~~~json
{"op":"run","args":["preflight"]}
~~~

- `list` 传入目录 `path` 读取 `entries`。`read` 传入文件路径取 `text`。包内文档与协议从 `public/` 起算。写区相对路径直接以 `data/`、`selfcheck/`、`evidence/` 开头。不得访问其他会话或上级目录。
- `run` 的 `args` 仅填写下文 `node $run` 后的逐个参数字符串。替换变量为具体值，双引号仅作 JSON 定界，不传入变量名、管道或重定向。先运行 `preflight`，成功才运行 `init`。检查 `exitCode`、`stdout`、`stderr`，非零时停止后续依赖步骤。不能用静态预检替代浏览器预检。
- `write` 传入 `path` 与 `value`。后者是完整 JSON 对象，不是序列化的文字。只写任务目录四个源文件中适用的文件、`data/changes.json`、授权时的 `data/repair.json` 及 `selfcheck/` 下的 `design.json`、`choose.json`、`layout-plan.json`。封面、派生物、命令记录和逐局证据由工具生成。
- `image` 传入本次图像路径，如将 `selfcheck/<尝试号>/layout-390x844.png` 中的占位符换成本次采集目录。按返回的 `mime` 和 `base64` 在获准查看器打开，核对同尺寸叠图和测量记录。缺图或无法查看须报告，不能把文字日志当作看过画面。受限通道不开放 `preview`。
- 交件或移交完成后发送 `{"op":"close"}`。不得在中途借另一次会话重新初始化本写区。记录缺失或误操作须通知集成者，不能擦除尝试。

### 命令和参数

已获准直接使用命令行的操作员可按以下方式设置入口。Linux 包在 `/public`，进入环境组提供的任务写区后按步骤运行 `node /public/author-run.mjs` 加同一组参数。为避免解释变量，Linux 下将 `$key` 和 `$taskId` 分别换成任务单 `key`、`task` 的原文，`$dir` 换成 `init` 返回的 `path`。以下 PowerShell 片段中的条件分支须在逐行通道或 Linux 上按返回值逐项处理。

以下 PowerShell 示例假定只读包挂载在相邻的 kit，集成者已从独立签发记录设置 `WORKSHOP_KIT_HASH`。Linux 隔离环境中对应的入口为 `node /public/author-run.mjs`，任务文件为 `/public/task.json`。所有作者指令都从此入口执行。

~~~powershell
$kit = (Resolve-Path ../kit).Path
$run = Join-Path $kit 'author-run.mjs'
$assignment = Get-Content -Raw (Join-Path $kit 'task.json') | ConvertFrom-Json
$key = $assignment.key
$taskId = $assignment.task
$dir = 'data/levels/' + $key.Replace('@','/')
node $run preflight
node $run init
~~~

`preflight` 核实清单、目录、许可、安装量和浏览器。排障时可用 `preflight --static`，它不会验证浏览器。摘要、权限、版本或依赖异常时请集成者重发。每次命令都会核对全包文件。首次初始化只执行一次。返修检查父交付和获准指令，原版保持只读。

## 从设计到草稿

正式写入前，按 [作者速查](AUTHOR.md) 做能力检索和设计，留下 `selfcheck/design.json`，执行 `node $run author assess selfcheck/design.json`。遇未授权扩展、无法满足的预算或关键歧义，停止制作并移交。返修在修改前先读下文诊断单。

按包内 `contracts/Level.schema.json` 编写 `level.json`，检查每层必填、类型、枚举、引用和附加字段限制。顶层 `schemaVersion` 为 1，`id`、`revision` 取自任务键，`seed` 为工单种子。另需 `scene`、`objects`、`zones`、`winCondition`、`onWin`。用 [输入指南](INPUT.md) 编写 `solution.json` 和 `acceptance.json`，对齐同一身份，按 `plan.negative` 的全部 ID 自行设计反例与判据。三个文件置于 `$dir` 内，按下列顺序检查。

~~~powershell
node $run author refs "$dir/level.json"
node $run validate Level "$dir/level.json"
node $run validate Solution "$dir/solution.json" "$dir/level.json"
node $run validate Acceptance "$dir/acceptance.json" "$dir/level.json"
~~~

新建时在初始化所得目录编写，返修时修改由工具复制并更新版本的源文件。初始化时不会把父版封面、测试及派生结果复制到新稿。另在写区新建 `data/changes.json`，仅含两个非空文本字段 `changes`、`cost`，分别写逐项变更和保留原因、实际成本，未知写“未知”。

仅当 `scene.art` 为 `art@1` 时，在 `$dir` 内写 `layout.json`。按 [美术字段与选材](LAYOUT.md) 核对许可、尺寸、枢轴和摘要，执行以下两步生成派生美术和所需模型，再核对原件。未使用美术时跳过组合，不附布局与美术文件。

~~~powershell
node $run compose $dir
node $run compose $dir --check
~~~

以下两步对所有任务都适用。先查草稿，再核对实际布局和风险，确认后才采集封面。布局计划单独放在 `selfcheck/layout-plan.json`。仅在直接命令行获准预览时可用 `node $run preview $key` 打开返回的本机地址，结束时按 Ctrl+C。草稿不可充当交件。

~~~powershell
node $run draft $key
node $run layout $key
~~~

**首次成功采集前调整模型摆位。** 在本任务写区修改 `layout.json`，必要时同步修改获准源文件。再次执行上面的 `compose`、`compose --check`（参数顺序照上例）、`draft`、`layout`。通道中把命令和参数逐个传入原 `args` 数组。组合只重建草稿派生美术和模型，不会采集封面，也不算自检通过。上一份组合记录缺失、来源不符或模型被手改时停止并移交。已有成功采集后按下文的 `refresh` 要求操作，不可用再次组合代替。

## 从判胜条件核对玩家反馈

在设计单逐目标注明对应的 `winCondition` 路径、初始 ID 或标签成员、贡献、撤销和保持条件。无需新增 Level 字段。请用实际画面验证自己的映射。

- 检查顶层合取或外层保持内的合取。可逐项计数时取初始目标 ID 并集。同一实体的各项要求须同时满足，重复标签、分件或重叠区域不增加分母。指定全部或零个成员的区域比较按每个有效成员的实际相交状态计。相交不证明完全包容。
- 位置与角度看对应规则真值，成行看规则选出的最长连续段。独立状态按当前状态判定，重复点击不会累加。消灭任务按初始组内已消灭的对象统计。移出、失效、状态撤销或重置后核实回退。
- 任一、否定、部分数量、堆叠等条件不能唯一分配到对象时，检查待办或保持文字，不能强行推断比例。就位、松手、静止与连续保持分别核对，显示满额并不等于已经结算。
- 实收后对照首个相关绘制及后续物理步。提示可先反映位置和状态，保持与判胜由物理步推进。检查中断后重新计时、达标当步或下一步只胜一次、重开后无残留。无法表达题意或与可观察量不符时保留复现并移交。

## 诊断和授权返修

收到退回任务时，在 `init` 后先运行 `node $run diagnose $key`。草稿阶段也可在失败后运行此命令。查看本次 `selfcheck/<尝试号>/diagnosis.json`。保留之前每个命令的输入、退出记录和证据。诊断单按尝试列出失败，保留首败与原种子。按用例核对预期、实测和截图，证据缺失时记录未知。工具根据首个错误码初判归属，作者需写明进一步复现和置信依据。

- 配置、资源问题先核对 Schema、许可和引用。解法问题逐步核对对象、投影、动作和等待条件。物理交互问题对照碰撞叠图、按下和松手实收与后续物理步。
- 移动目标按 `presses` 对齐采样帧、派发位置、实收位置和中心、下一物理步、首次覆盖实收的绘制。打开同局的 `.first-error.json` 和 `.frames.json` 核查原始轨迹。命中但偏移错误仍是偏移失败，禁止改速度、热区、容差或独立预期。偏移未知时保留缺证说明。
- 遇到环境、公共引擎、回放器、独立测试或预算问题，按 `guidance` 停止并移交。交回症状、复现方法、证据和缺口，申请处理或重签。仅报告重出由集成者处理。

结构化退回单的 `order` 来自只读任务的 `parent.instruction`。逐条核对公开意见、证据、原种子、用例和可改字段。每条 `files[i]` 与 `paths[i]` 对应，后者为 JSON 指针。仅在新草稿修改列出的字段。工具当前支持获准的场景标题与任务文字、对象位置分量、解法步骤的目标和坐标分量。其余改动请交回集成者。不要删改反例、测试标准或父版。新建任务和历史纯文字任务的 `order` 为 `null`，沿用原全检流程。

有 `order` 时将诊断输出的 **template 对象** 单独写入 `data/repair.json`，保留任务摘要、意见顺序与编号，逐项填写。另保留 `data/changes.json` 的整体说明。

| 字段 | 应填写的内容 |
|---|---|
| reproduction、cause、confidence | 最小复现、原因及支持判断的证据 |
| status、change、files、verification | 已改填 addressed、实际改动、改动文件名数组与验证方法。仅改修订号或重新采集封面无法送交 |
| handoff | 已改填 null。暂缓项填 deferred，说明原因、保留内容和后续验证方案，files 置空数组，handoff 写明待裁定事项和负责人 |
| difficulty | 仅难度意见填写，其他保留 null |

对“太容易”的意见，检查重复无效操作能否获胜、选择空间和明显捷径，分别填 `repeat`、`choices`、`shortcut`。在 `parameter` 和 `impact` 说明如何检验调整及可能影响，在 `before`、`after` 和 `observation` 保留两条操作路径及难度观察。保留 `blindReview: true` 请求无提示复评。全检只能证明所测解法和反例表现，难度由负责人另行试玩确认。人工介入与成本另记，不得将人工救场登记为自主修复。

## 完整自检和交付

~~~powershell
node $run cover $key
if ($assignment.parent) {
  $diagnosis = node $run diagnose $key | ConvertFrom-Json
  if ($LASTEXITCODE -ne 0) { throw '请核对本次诊断记录' }
  if ($diagnosis.order) {
    node $run recheck $key $taskId
    if ($LASTEXITCODE -ne 0) { throw '局部复测未过，保留现场并重新诊断' }
  }
}
node $run check $key $taskId
node $run usage $key
~~~

封面和清单须由本版重新生成。核对碰撞图、画面、模型、可操控性和窄屏布局。按任务计划核查鼠标和触摸的正向、反例、请求及真实输入记录。首次全检缺件也要保留。错误时查看 `selfcheck` 中命令、输出及退出码，逐局证据位于 `evidence`。任务或父版有误请申请重新签发，不得自行换父或沿用旧截图。

结构化返修须先通过 `recheck`。工具按原种子和意见所涉输入方式、正解或反例选择能够覆盖全部问题的最小用例组。同一设备的反例会整组复查。局部通过后另跑完整 `check`，两次证据分别保留。只有全检产生提案。授权、种子、响应、交付、封面或局部证据不符时暂停送交。

仅在 **未送交** 的本任务草稿完成封面且已尝试过局部或完整检查、随后修改了源文件时，先更新变更说明，再用 `node $run refresh $key`。该命令保留所有旧尝试，将原封面、清单、派生美术、模型和采集引用移至本次 `selfcheck/<尝试号>/archived/`，按需自动组合并重新采集，失败时还原原派生文件。请勿提前手工删除派生文件或另跑组合。完成后从局部复测（若需要）开始重跑上面的检查。仅改返修说明时也须重跑局部复测和全检。已经送交的版本须按签发流程另领版本键，离线作者工具不能判断接收端是否已受理。

全检通过后查阅用量及 `selfcheck/<尝试号>/proposal.json` 中的逐文件增删改、保留项、字段差异和自检引用。`proof.json` 记录本次封面与轨迹清单摘要。向接收方原样移交三个工作目录，另记录工时、尝试、干预和实际成本，未知费用保留未知。接收方在另一根目录独立核对。作者自检不产生批准、签收或独立 QA 结论。

## 交件前检查

按 [几何手册](LAYOUT.md) 查看本版实际草稿的采集结果，按 [输入指南](INPUT.md) 校对解法和每个负例的预期、时间窗和实际动作。

cover 或 refresh 在当次 selfcheck 目录保留四个尺寸的 layout 原图、overlay 碰撞图以及 inspection 观察与风险。按同一尺寸对照物体、标题、任务提示、底栏与按钮。图像来自两个播放器独立加载，动态物体可能处于不同帧。预检不能替代完整输入、自检、集成复测或主观确认。
