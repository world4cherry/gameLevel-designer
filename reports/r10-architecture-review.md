# R10 生产复用架构复审

**M1 已证明共用播放器可以运行多种既有内容，尚未证明新 AI 能在原包不变的条件下独立完成生产。** 最先要解决的是正式候选依赖源码内清单、发布入口字节随内容改变，以及两套公开工具包的职责和权限不一致。上述问题影响后续复用证明，目前没有证据表明它们导致第 6 修订三关判胜错误。

复审起点为 `be37fdc`，对象为 L01–L03 第 6 修订、历史修订及公开夹具。以下分级描述证据强度，不替代 [A10、P01–P05](../02-验收标准.md) 或 [R10 专项方案](../11-R10游戏生产复用能力需求规格.md) 的验收。未制作新关、变体或解法，未执行冻结、盲测、M0 收尾或人工签收。

## 一、沿生产流程看可复用程度

“已有实证”表示在所列范围跑过检查。“部分实证”表示已有组件或旧演练，完整流程仍有缺口。“待验证”表示缺少本项要求的独立证据。表内源码路径相对 `workshop/`。

| 环节 | 证据及局限 | 建议的下一项检查 |
|---|---|---|
| R10.1 公共运行时 · 已有实证 | [入口](../workshop/player/main.ts)按 ID 和修订请求 Level、核对版本、校验后才启动 [simulate](../workshop/engine/world.ts)。带美术和程序几何走不同视图，共用物理、输入与 [RuleEngine](../workshop/capabilities/rules.ts)。[resources.ts](../workshop/player/resources.ts) 也支持内嵌离线数据 | 验证 A 类时单列外置资源请求。含数据的离线 HTML 和外置数据站分开登记 |
| R10.2 选能力与素材 · 部分实证 | [registry.json](../workshop/contracts/registry.json) 共 29 项，场景 2、材质 1、物体 4、交互 2、行为 4、规则 14、反馈 2。[校验器](../workshop/contracts/validate.ts)检查主版本、依赖、冲突和引用。目录含兼容别名，如 railway@1 沿用 studio 镜头，条目数不能当作独立玩法数 | 对照查询、Schema、执行和可观测状态，标注支持范围。按关列直接与间接引用、限制、缺口 |
| R10.3 制作、校验与登记 · 部分实证 | [author.ts](../workshop/contracts/author.ts) 在副本增删改对象并递增修订，只产出 Level。[production.ts](../workshop/tools/production.ts) 核对目录、解法、作者反例、种子、布局和文件摘要。正式登记仍依赖预置名单 | 为交付版本统一核验封面、资源、导航及反例清单，独立检查遗漏项。让未在原工具中登记的修订走完同一流程 |
| R10.4 追加扩展 · 待验证 | [Level.schema.json](../workshop/contracts/Level.schema.json)枚举模板、对象和行为，[types.ts](../workshop/engine/types.ts)定义类型，校验器静态导入注册表，规则直接导入 row、stack。新增目录描述无法自动接入执行 | 在需要 B 类前验证受信构建期装配，检查重名、版本、依赖、类型与回归。不能只追加实现时如实归 C |
| R10.5 独立接单 · 部分实证 | [R07 演练](m1-tools.md)记录新操作员使用 lab@1 完成复制、预览、截图、回放、构建与恢复。未覆盖全新题面下的首次交付 | 统一公开包和手册，再从空写区用既有夹具演练全程，留命令、退出码和产物。夹具演练不计 P02 |
| R10.6 隔离与硬编码 · 部分实证 | 静态追查未发现按三关 ID、名称或读取答案判胜的分支。现有路径保护、清单和权限演练未证明新会话的实际可见范围 | 实测只读区和写区权限，保留拒绝记录。另做同步改名、行为对照、依赖与构建审计 |
| R10.7 自检到验收 · 部分实证 | [runs.ts](../workshop/tools/runs.ts)复核计划、子报告、证据和首败。[audit.ts](../workshop/workbench/catalog/audit.ts)校验播放器、内容、观测包及应测数。工作台已有同修订替换、错版导航、摘要错配的拒绝测试 | 按同一份已审范围核对计划与实跑。作者、独立 QA、负责人记录分别归档，按具体版本重验 |
| R10.8 工时与费用 · 部分实证 | [交付单](../workshop/tools/DELIVERY.md)列出字段。[lab 成本样本](../production/levels/lab/cost.json)的 29 秒仅从首次可计时命令到数据提交，接题到待验收仍为空。本次未取得三关同口径原始单 | 保留会话、接题与首交时间及时区、首检、返修、人工介入、复用和新增 ID、A/B/C、用量、费用和首次人工结论。费用缺失写未知 |
| R10.9 退回与恢复 · 部分实证 | [生产测试](../workshop/tools/production.test.ts)覆盖 lab 原字节恢复、差异、拒绝覆盖及模型校验。[归档](../workshop/workbench/catalog/snapshot.ts)保留站点和内容清单。当前播放器打开旧数据只能证明兼容性 | P04 另在全新环境恢复原播放器、旧配置与模型，复核清单、初态、条件、正反例，再独立跑最新构建全量 |
| R10.10 独立复用 · 待验证 | 本次只验证已有输入和组件。未执行七关审计、新 AI 生产、临时变更或未见题 | 依总验收顺序进行，原包至少两项公开 A 类及独立盲测均须各自留证。最终七关在同一候选版回归 |

## 二、组合能力的实证边界

| 组合 | 已核对的依据 | 仍需区分的边界 |
|---|---|---|
| 拖动与点击 | [m1.test.ts](../workshop/contracts/m1.test.ts) 的同一夹具含可拖动物体、移动点击目标和独立开关，嵌套规则可通过校验。[player.test.ts](../workshop/player/player.test.ts)覆盖遮挡、滑动、取消及重复释放 | 混合夹具在此只做协议校验。独立输入测试不能证明同一场景连续交替操作时的反馈、暂停与重置 |
| 同物体冲突 | [validate.ts](../workshop/contracts/validate.ts)给每个对象独立的行为集合。上述契约测试的同一对象 drag 加 click 返回 `/2/type E_CONFLICT`，普通重复行为也有检查 | 不能把不同对象可共存解释成同对象有手势优先级。能力手册应明确拒绝组合和出错字段 |
| 物理、堆叠与规则 | [stack.test.ts](../workshop/capabilities/stack.test.ts)覆盖真实接触、支撑断开、组合重心与连续 60 步。[productionPhysics.test.ts](../workshop/engine/productionPhysics.test.ts)比较 30、60、120 Hz 绘制下的结算 | [协议](../workshop/contracts/validate.ts)限定单箱碰撞体、等尺寸动态成员、固定支撑面、向下重力、有效性、松手和静止保护。不可泛化为任意几何堆叠 |
| 标签与区域 | [world.ts](../workshop/engine/world.ts)检查碰撞体实际相交，[rules.test.ts](../workshop/capabilities/rules.test.ts)验证同一对象多次命中只计一次。契约区分普通占区与清空保护 | 规则树能逐分支求值。世界摘要只取顶层 hold/all 中首个 countInZone，不能据单一 inZone 值核验多区目标 |
| 开关与材质 | [world.test.ts](../workshop/engine/world.test.ts)核对真实 on 状态及瞬间切换。[stage.ts](../workshop/player/stage.ts)按状态写 MeshStandardMaterial 的 emissive，[gallery.ts](../workshop/player/gallery.ts)为交互模型克隆材质。[basics.mjs](../workshop/tools/basics.mjs)已有单目标浏览器断言 | 本次未重跑浏览器。多实例材质独立、按压高亮消退及重置后视觉一致性需同时核对画面、材质值和状态。碰撞音色测试不能证明开关亮灭 |
| 多条件保持与中断 | [rules.test.ts](../workshop/capabilities/rules.test.ts)覆盖分支计时、嵌套中断、缺失目标及单次事件。[world.test.ts](../workshop/engine/world.test.ts)验证第 29 步后两步之间抓放，或短暂切换状态，均能打断相应保持 | 始终以模拟步和原始状态复算。不能用进度条、渲染帧数或成功页出现时间作为判胜依据 |

## 三、优先整改与复测

### 先解决原包与登记的冲突

1. **把候选范围移出受保护工具。** [suites.json](../workshop/tools/suites.json) 与 [candidate-cases.json](../workshop/tools/candidate-cases.json) 由生产、调度和工作台静态引用。[目录](../workshop/workbench/catalog/index.ts)按分组枚举，`checkScope` 对 current 核对必测反例 ID，`fullCount` 对不匹配项返回 0。单关 `--levels` 能换输入根目录，却不能同步新增全量范围。未登记键也不会触发生产校验内基于名单的封面和资源清单必填条件。建议集成者审核外置候选索引及必测项快照，作者只能提交索引副本，私有预期另存。R07、R09 同读已审版本，缺必测项时阻止登记。
2. **固定真正交付的播放器。** [publish.ts](../workshop/tools/publish.ts) 的 `siteIndex` 会裁剪 [index.html](../workshop/index.html) 中 lab 链接。本机只读实测入口原长 1,631 字节，current、history、gallery 各为 1,567，lab 为 1,631。源码 dist 保持原样，站内入口会变。R09 已分别记录 `player-original.tsv`、`player.tsv`、`site.tsv`。建议提前外置可变导航，A 类实发播放器逐文件与原包一致，观测包另比自身基线，整站允许因外置内容不同而变化。
3. **统一公开工具并落实隔离。** [handoff.mjs](../workshop/tools/handoff.mjs)带五协议、选材、模型与组合工具，[author-run.mjs](../workshop/tools/author-run.mjs)限制子进程读写。[operator-kit.mjs](../workshop/tools/operator-kit.mjs)带统一 CLI、双包、Playwright、目录元数据及 lab@1，未附完整模型对象库和 compose 命令。其文件只读属性和 [guardOutput](../workshop/tools/production.ts) 的保护路径列表无法约束整个会话。建议合并公开能力，按角色限制实际挂载，验证只读基线、仅写本次数据与自检、独立库不可见。保留工具清单及执行前后比对。

### 再验证扩展、反馈和回退

- **区分专关数据与公共执行。** [入口](../workshop/player/main.ts)的 lab 默认地址、[视图](../workshop/player/view.ts)的 book@1 外观、工作台修订文案和 interaction@3 实验场例外均有具体用途。当前判胜由条件树驱动。另有两处组合风险，旧版标题按规则形状推断“移出条纹区”，进度优先显示消灭、归位或首区数量。多条件时可能漏显其他目标。建议使用经校验的任务与进度描述，后续改名对照时同时比较提示、物理量、事件步、反例和重置结果。
- **验证扩展边界。** 按 [治理预案](../workshop/GOVERNANCE.md)分离已登记能力与追加包。现有实现跨 Schema、类型、校验、物理和视图，尚无只加独立包即可贯通的证据。B 只允许基座组新增通用实现和注册项，附约束、正反测试及第二样例，保留原包结果并标明不兼容项。涉及核心改动时保留复用失败，依流程审批、回归和重新验证。
- **把错误定位到交付文件。** [compose.ts](../workshop/tools/compose.ts)按批准目录、许可、字节及哈希生成依赖，[gallery.ts](../workshop/player/gallery.ts)加载时复核模型并拒绝外链贴图。生产检查已有错引用、未知文件、清单或模型不符、重复输出等反例。播放器加载失败提供原因和重试。建议按修订关联错误码、字段路径、首次失败与修复后复测，区分模型缺失、版本错配和能力不兼容。
- **保留完整交付和观察分母。** 每关分别保存运行内容、作者自检、独立证据、资产版本及重新验收记录。退回后追加修订，原决定绑定原版本。批次按关卡 ID 去重，分别给出首检通过率、A 类占比、已评审中的人工首过率、耗时中位数、各分母和未完成数。现有样本不足以估算独立制关效率。

## 四、本次复核的复现方法

Windows，Node 24.16.0，使用工作区既有依赖与正式构建。以下从仓库根目录运行。第一组 **15 文件、343 项通过**，已包含初筛的 132 项。该组于本机 2026-12-19 23:15:26 启动，早于本轮并行的几何边界修订，不能用作修订后回归证据。第二组只读调用原调度、输入校验和入口处理函数，**23 个既有修订通过输入检查**，不启动浏览器。

```powershell
Set-Location workshop
npm test -- contracts engine/world.test.ts engine/productionPhysics.test.ts capabilities player/player.test.ts player/effects.test.ts player/diagnostics.test.ts tools/production.test.ts tools/publish.test.ts tools/runs.test.ts workbench/catalog/index.test.ts --no-cache
node --import tsx --input-type=module -e '
import {readFileSync} from "node:fs";
import {schedule,checkScope} from "./tools/runs.ts";
import {selection,siteIndex,releaseFiles} from "./tools/publish.ts";
const root="../production/levels";
for (const scope of ["current","history","lab","gallery"]) {
  const args=["--scope",scope];
  const {jobs}=schedule(["--all",...args],root);
  const inputs=await checkScope(scope,jobs);
  const html=readFileSync("dist/index.html","utf8");
  console.log(scope,inputs.length,jobs.length,Buffer.byteLength(html),
    Buffer.byteLength(siteIndex(html,selection("build",args,root).entries)));
}
console.log(releaseFiles("dist"));
'
```

| 范围 | 输入修订 | 调度分组 |
|---|---:|---:|
| current | 3 | 15 |
| history | 12 | 12 |
| lab | 2 | 2 |
| gallery | 6 | 6 |

分组数不等于试玩局数。sample 与 lab@1 重叠，未重复计数。interaction@3 无作者解法，另作实验场夹具。正式包依赖检查返回入口、两份 JS 与两份 CSS。字节数只描述此次工作区构建，未生成冻结清单。浏览器回归、真机及负责人意见以 [R09 记录](r09-workbench.md) 和本轮总复审各自的证据为准。
