# 任务作者首读

本包供 H10 受控演练。阅读 `task.json` 的任务要求、有效期、版本键、种子、允许材料、测试计划和预算，再阅读 [能力查询与设计单](AUTHOR.md)。新建从空白目录起步，返修仅可读取已授权父版。没有任务、材料不符、版本过期或需要改公共代码时暂停并交回集成者。工具记录不构成整场独立制关证明。

## 工作环境

使用 Node 24 和已安装的 Edge，或由环境负责人在 Linux 提供受信 Chromium。无需联网安装，浏览器访问本机回环。只读包必须和写区分离。作者只在本任务的 `data`、`selfcheck` 和 `evidence` 工作。命令从全新空写区运行，退出码 0 表示该步成功，非零时按本次报错位置和尝试记录排查，不可删除失败。仅预检不代表全检。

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

按设计单和 `contracts` 下的 Schema 编制 `level.json`、`solution.json`、`acceptance.json`，保持任务要求的 ID、修订、种子和正反例。新建时在初始化所得目录编写，返修时修改由工具复制并更新版本的源文件。父版封面、测试及派生结果不会复制。另在写区新建 `data/changes.json`，仅含两个非空文本字段，例如 `{"changes":"填写逐项变更和保留原因","cost":"未知"}`。将示例说明换成实际内容。

只从 `catalog/assets.json` 选择已授权素材，核对尺寸、枢轴、许可及内容摘要。仅对已编写 `layout.json` 的模型任务运行以下组合检查，成功会生成并验证派生美术和所需模型。

~~~powershell
node $run compose $dir
node $run compose $dir --check
~~~

在材料齐备后执行以下命令。成功会显示引用、验证结果和草稿信息。要手动试玩，另执行 `preview` 加版本键，在浏览器打开控制台显示的本机草稿地址，结束时按 Ctrl+C。草稿不可充当交件。

~~~powershell
node $run author refs "$dir/level.json"
node $run validate Level "$dir/level.json"
node $run draft $key
~~~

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

对“太容易”的意见，检查重复无效操作能否获胜、选择空间和明显捷径，分别填 `repeat`、`choices`、`shortcut`。在 `parameter` 和 `impact` 说明如何检验调整及可能影响，在 `before`、`after` 和 `observation` 保留两条操作路径及难度观察。保留 `blindReview: true` 请求无提示复评。可用 `node $run preview $key` 试玩草稿。全检只能证明所测解法和反例表现，难度由负责人另行试玩确认。人工介入与成本另记，不得将人工救场登记为自主修复。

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

在草稿通过后用 `node /public/author-run.mjs layout <任务键>`，按 [几何手册](LAYOUT.md) 查看建议，在草稿中明确采用的位姿并重新验证。只读计划放在 selfcheck/layout-plan.json，正式采集针对实际草稿。按 [输入指南](INPUT.md) 校对解法和每个负例的预期、时间窗和实际动作。

cover 或 refresh 在当次 selfcheck 目录保留四个尺寸的 layout 原图、overlay 碰撞图以及 inspection 观察与风险。按同一尺寸对照物体、标题、任务提示、底栏与按钮。图像来自两个播放器独立加载，动态物体可能处于不同帧。预检不能替代完整输入、自检、集成复测或主观确认。
