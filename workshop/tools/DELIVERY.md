# R10 离线生产工具与单关交付单

本版供 E03 演练。只用已交付的 `lab@1` 几何与 `gallery@1` 模型样例。原始题面、独立断言、历史对话和签收记录不进包。演练成绩单列，不能用于 P02–P05。需要 Node 24、已安装 Microsoft Edge 和本机回环端口。不需要联网、npm 安装或重新编译播放器。

公开包从本页操作，参阅 [能力查询及设计单](AUTHOR.md)。签发任务包另有独立的[交付说明](TASK-DELIVERY.md)。

## 集成者发包

第三批的受控演练使用 `node tools/kit-pack.mjs <新目录> --task <签发根> <任务单> [父交付目录]`。任务单、批准快照和签发根由集成者提供。仅返修传入已授权的 `levels/<id>/<修订>`，由程序重核并按清单复制。任务包不含演练答案库。包根的 DELIVERY.md 自动选用任务说明。公开分发仅限作者包、单独给出的摘要和当次任务。签发根、批准档案、私有预期、负责人决定和历史会话不得打包。未经批准的正式生产与盲测一律阻塞。

由集成者在 Linux 受控环境设置 `WORKSHOP_KIT_HASH`，执行 `bash tools/isolated-author.sh <受信运行时> <作者包> <全新空写区> <作者命令及参数>`。留存宿主的启动与结束、挂载、子进程及只读清单检查记录。可沿用同一会话执行多条作者指令。另行记录作者会话来源、上下文、工具及连接、人工介入事件。所有工具实测只用于工程演练，不能独立证明整场 AI 会话隔离。


在已完成同源双构建的 `workshop` 内执行。输出目录必须全新，父目录须已存在。工具只复制已有播放器。以下两个入口传入目标路径时共用打包实现。无参数时各自保留 A07 旧演练。

```powershell
$kit = Join-Path (Resolve-Path ../.cache) ('kit-' + [guid]::NewGuid().ToString('N'))
node tools/operator-kit.mjs $kit
# 或 node tools/handoff.mjs $kit
```

需要预算时在命令末尾增加经批准的 JSON 文件路径。可用字段 `installation`、`level` 和 `collection` 均为非负整数字节。缺值仅报告实测。安装量为整个离线目录含清单的逻辑字节，已安装的 Node、浏览器和工作区输出另计。单关运行量包括 `level.json`、`art.json` 和引用模型。合集对模型按 SHA-256 去重，播放器和导航单列。任一已给上限被超过都返回非零。

保留打包输出的 `digest`、`origin`、`players`、`audit`、`installation` 和预算。只发本次包、摘要和受控任务号。包内 `public.tsv` 列除自身外的所有文件，`dist.tsv` 和 `dist-test.tsv` 各自列整包。对照发包记录在外部核验 `public.tsv` 的 SHA-256。发包失败时禁止发送残留目录。

把工具包作为只读目录挂载给操作员，另供空白可写工作区，两者互不包含。先由环境负责人验证整个会话及其子进程不能修改基座、越界读取或访问私有区。工具的路径检查、清单和部分子命令使用的 Node 权限参数只能辅助排错。权限未证实，独立演练记阻塞。Linux 受限环境可由集成者预设 `WORKSHOP_BROWSER_PATH` 为本机受信 Chromium 可执行文件绝对路径，记录实际浏览器版本。工具只监听 127.0.0.1。

## 操作员从空写区开始

示例假定只读包挂载在相邻的 `kit`。在空写区执行，按交接单替换实际包路径和摘要。命令返回 0 表示该步成功，返回非零时先检查本次 `selfcheck` 记录和报错字段。普通步骤出错后停止该条流程，保留尝试，再修复或退回。首次 `check` 缺件退出也计首败。

```powershell
$kit = (Resolve-Path ../kit).Path
$run = Join-Path $kit 'author-run.mjs'
$env:WORKSHOP_KIT_HASH = '<替换为集成者单独提供的 digest>'
node $run preflight
node $run author list object 书本
node $run choose "$kit/catalog/plan.json"
node $run source lab@1
node $run source gallery@1
node $run author refs data/levels/lab/1/level.json
node $run validate Level data/levels/gallery/1/level.json
node $run author refs data/levels/gallery/1/level.json
node $run compose data/levels/gallery/1
node $run compose data/levels/gallery/1 --check
node $run draft lab@1
node $run draft gallery@1
```

`preflight` 检查清单、Node、素材与证明，显示剩余空间并实际启动无头浏览器。`preflight --static` 跳过浏览器，只供静态排障。每条命令重查只读包。协议和目录在 `contracts`，用 `author list` 查看已装配能力，`author refs` 查看具体引用和依赖。选材命令只示范公共查询，禁止用其输出覆盖样例布局。

`source` 只复制三份协议源文件，模型样例另带 `layout.json`。模型取自 `catalog/objects`，按 `catalog/assets.json` 的 ID、版本、来源、单位、尺寸、中心、许可和输入输出摘要核对。`proof` 路径以 `catalog` 为起点。`catalog/pins.json` 记录批准目录、转换记录和许可文件的摘要。Kenney 归档原件不随包分发，原始 GLB 摘要依据受保护的转换记录核对。输出模型逐个重算并检查内嵌依赖。实际摆放、旋转、缩放和枢轴见布局，物理体与偏移见 Level，建议碰撞形状仅用于选材。

两份草稿均无封面和最终清单。可任选以下一条预览，在浏览器打开打印的草稿外框网址，核对单关导航、交互和重开后按 Ctrl+C 退出。手动中止会保留启动记录。无人值守可直接使用下一步 `cover`，该命令也会自启隔离预览。

```powershell
node $run preview lab@1
node $run preview gallery@1
```

## 真实截图、完整自检与移交

```powershell
node $run cover lab@1
node $run check lab@1 E03
node $run cover gallery@1
node $run check gallery@1 E03
node $run usage lab@1 gallery@1
```

- `cover` 在 390×844 视口用临时单关导航打开正式包，核对实际请求和禁止访问的文件，另开观测包取初始物理帧和碰撞叠图。查看同次 `release.webp`、`colliders.png`、`colliders.json`、`requests.json`，记录朝向、落地、枢轴、遮挡、触摸区域和风格风险。只在成功时为本关新增 `preview.webp` 和 `resources.json`。重复写入会失败。
- `check` 按正式要求核对封面、清单、证据及内容摘要，再在观测包串行跑鼠标和触摸，沿用两份样例的 390×844 坐标。几何预期 8 局，模型预期 4 局。返回非零时查 `selfcheck/<尝试>/replay.json` 和 `evidence/replay-*/summary.json`，保留每局报告、截图、输入和轨迹。成功时产生 `proposal.json`，只表示作者自检通过。
- `usage` 复核两份完整交件和合计预算。按下方交付单补齐会话、时间、首败、重试、介入、差异和成本，未知写“未知”。命令和退出码位于每次尝试的 `command.json`、`result.json`。移交 `data`、`selfcheck`、`evidence` 三个目录，保留其相对结构。集成者须另根复查、审核范围并重跑。作者报告不能充当独立验收或负责人签收。

缺许可或目录错误请集成者重新发包。清单不符时核对源文件、修订和派生时间。原件有变化的演练在全新空写区重走，原失败记录另存。浏览器执行失败且内容和包均未变时可重试 `check`。本次禁止创建新关或新修订。

## 兼容旧版 M1 公开工具

仅在收到旧版 `author/public` 目录时使用本节。R10 独立操作员跳至交付单。

每关使用独立会话和新的外置工作区。集成者仅交付 author 目录和对应中文任务。public 是只读工具与候选播放器，data 存本关新增数据，selfcheck 存作者自检、失败历史与成本单。不要把自检、工具或独立验收材料放入发布目录。所有命令在 author 执行，需要 Node 24。成功返回 0，失败保留原输出和非零退出码。

```powershell
node public/author-run.mjs author list object 书本
node public/author-run.mjs choose public/catalog/plan.json
node public/author-run.mjs validate Level public/contracts/examples/level.json
node public/author-run.mjs author edit public/contracts/examples/level.json public/contracts/examples/edits.json selfcheck/new.json
```

样例只供查询和编辑演练。按五份 Schema 编写公开任务数据。将下面变量替换为实际 ID 和修订号，保持 Level、Solution、Acceptance 的 ID、修订、种子一致。配置只允许注册能力。对应版本不存在时先创建新目录，禁止覆盖旧版。

```powershell
$id = 'example'
$v = 1
$d = "data/levels/$id/$v"
node public/author-run.mjs validate Level "$d/level.json"
node public/author-run.mjs validate Solution "$d/solution.json" "$d/level.json"
node public/author-run.mjs validate Acceptance "$d/acceptance.json" "$d/level.json"
# 有 art@1 且已提供 layout.json 时执行以下两条
node public/author-run.mjs compose $d
node public/author-run.mjs compose $d --check
node public/author-run.mjs hash data "selfcheck/$id-$v.tsv"
node public/author-run.mjs preview
```

浏览器打开 `http://127.0.0.1:4183/?id=example&v=1`，4184 为同源观测版，按上面变量替换。只提供本机预览。模型从 data/models 读取，按公共目录的字节和 SHA-256 核对。仅使用已核实来源的资源。回放由集成者从该外置 data/levels 读取，作者只接收自检结果。复核实际画面和物理，再生成与该修订一致的真实截图。

## 每次提交副本填写

| 字段 | 记录内容 |
|---|---|
| 身份与版本 | 任务、作者会话、ID、修订、父版本、种子、运行时版本、源码提交、正式和观测构建 SHA-256 |
| 目录 | level.json、solution.json、acceptance.json（author）、preview.webp、版本化资源清单或引用。使用美术时附 layout.json、art.json 和 models 下按哈希存储的依赖 |
| 资源 | ID、来源、许可证明、版本、单位、轴心、尺寸、碰撞体与偏移、复用方式、字节、哈希。无模型时也记录程序化几何 |
| 可复现材料 | 预览 URL、命令与退出码、鼠标和触摸正向与反例、截图、输入和原始量路径、报告、热区和体验风险 |
| 版本差异 | 变更文件及哈希、操作前后、首次失败原文与证据、原因、修复人、同种子复测与回归、旧版地址 |
| 工时和成本 | 开始、首次可玩、首次提交、完成时间及时区，生成和返修耗时、重试次数、工具调用、模型用量与费用、资产费用、未知项写未知 |
| 人工介入与签收 | 人员、动作、原因、是否改坐标或配置、独立生产是否失败、自检首过、人工首过、独立验收状态与负责人意见。未做的保留未测 |

退回时保留首次失败和旧目录，创建递增修订。按同种子复测问题、再全量回归并另存证据。回滚时先校验旧版清单和旧依赖，切回原 ID 与修订的 URL，核对初态、资源、玩法、解法和反例。不可覆盖当次失败或沿用其他版本签收。
