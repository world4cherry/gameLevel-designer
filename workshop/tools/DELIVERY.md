# M1 单关交付单与公开工具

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
