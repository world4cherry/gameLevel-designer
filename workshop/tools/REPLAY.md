# 通用回放器 · 开发自检

在 `workshop` 目录使用 Node 24、锁定依赖、系统 Edge 和同一份源码生成的观测构建 `dist-test`。首次检出执行 `npm ci`，播放器变更后由集成者执行 `npm run build`。回放命令只读已有构建，自动启动仅监听 127.0.0.1 随机端口的临时服务，退出时关闭。无需启动预览或预先登记清单。

## 运行

日常使用[统一入口](OPERATOR.md)的 `npm run workshop -- test --all` 按 suites.json 执行 current，分组校验当前候选的反例清单、种子、三轮正向与 4 px 偏移。对旧版用 `--scope history`。固定手机像素的 lab、gallery 与 sample 使用 390×844。下列底层命令的 `--all` 遍历原始目录，可能遇到没有作者脚本的实验场，不用于替代分组验收。

```powershell
# 旧 lab 手机解法和作者反例
node --import tsx tools/replay.ts --id lab --revision 1 --mode touch
# 从指定外置目录读取，切换本轮种子，只跑解法
node --import tsx tools/replay.ts --levels ../production/levels --id lab --revision 2 --seed 43 --mode touch --case solution
# 遍历所选外置目录的所有 ID 和修订
node --import tsx tools/replay.ts --levels ../production/levels --all --mode touch
# 故意压缩预算，预期 E_TIMEOUT 和退出码 1
node --import tsx tools/replay.ts --id lab --revision 1 --case solution --timeout-ms 50
# 本地通用夹具，实测双输入、首目标偏移、外置副本、错误返回及首次失败保留
node --import tsx tools/replay-smoke.ts
node node_modules/vitest/vitest.mjs run tools/replay.test.ts
```

- `--levels` 指向关卡根目录，缺省读取环境变量 `LEVELS` 或 `../production/levels`。目录结构为 `<根>/<id>/<revision>/level.json`，同目录放 `solution.json`、`acceptance.json`。启用美术时再提供 `art.json` 和 `<根>/../models/<sha256>.glb`。只传入公开作者数据目录。`--all` 逐一运行各 ID 下的所有修订，遇到失败继续保留后续结果。
- `--case all`（默认）先跑所有 `source: "author"` 用例再跑标准解法，每局新建页面。可选 `author` 或 `solution` 只读取对应文档。混合来源或非作者预期会被拒绝。不连接独立测试库。
- `--seed` 接受 0 到 4294967295。先核验原始文档的 ID、修订、种子一致，再把种子写入本轮证据目录内的运行副本，保留原始文件。省略时按数据运行。回放不会为不同种子自动改写预期。
- `--mode touch`（默认）为 390×844、CDP 触摸，`mouse` 为 1280×720、Playwright 鼠标，`both` 顺序执行两者。以当前屏幕投影定位 `target`，`x,y` 按原 CSS 像素输入。旧 lab、gallery 的固定坐标为手机视口设计，桌面测试宜用目标 ID 或专为桌面准备的外置脚本。`--offset-x 4` 对标准解法首次按下加 4 CSS px 水平偏移，要求该步有可见的目标中心。用于额外偏移试跑。
- `npm run replay` 继续运行 lab 的 1、2 两版，`npm run replay -- 1` 仅第一版。仅旧式无选项调用会为第一版额外执行 50 ms 超时探针。单局报告必须标记失败且错误码为 `E_TIMEOUT`，汇总中标记 `expectedTimeout`，不算作通关。这一探针按预期失败且其余用例全部通过才退出 0。显式命令中的任何失败均退出非零。

## 断言与时间

除目标 ID 和屏幕坐标外，步骤可提供 `world: [x,y,z]`。驱动读取已渲染相机的矩阵和视口尺寸，在浏览器外投影到 CSS 坐标。XZ 拖动的 y 取目标物体中心高度。后续 click 可用 `repeat: true` 在上次按下位置重复点击。只通过鼠标和 CDP 输入，不能写入物理状态。

新版 `pushLift` 的 `down` 设为 0 ms 并立即移动可推动，设为 760 ms 可等 500 ms 长按和 150 ms 提起结束后再搬运。位置断言要考虑推行惯性。默认运行 `node tools/interaction.mjs`、`node tools/desk-drag.mjs` 检查第二阶段，加 `--legacy` 可复测第一阶段。用 `node tools/oblique.mjs` 在实验场测试副本内重建夹角，只调整初始布局，转镜、碰撞、释放均通过浏览器操作。

偏移测试使用按下事件处理时的可见中心，横纵坐标均按浏览器单精度表示严格比较。预测有误会返回 E_OFFSET 并留证，不能计入有效局数。通过 `node tools/series.mjs L01@1 L02@1 L03@1` 运行双模式反例、三轮解法及附加偏移。通过 `node --import tsx tools/restart.mjs L01@1 L02@1 L03@1` 复测成功页与再玩。

读取 JSON 时兼容 UTF-8 BOM。作者用例至少观察 `observeMs`，即使只有 1 ms 也等最后一次指针输入进入下一物理步，已经结算时可直接取样。使用末帧核对 `expected.raw`，在全轨迹累计结算次数。例如以下预期适用于自测夹具的未点击状态。

```json
{
  "raw": {
    "objects/button.1/on": false,
    "objects/button.1/alive": true,
    "objects/button.1/position/1": 0.51
  },
  "tolerance": 0.02,
  "settlements": 0
}
```

键以斜杠逐层读取帧上的标量。首段为 `objects` 时第二段按对象 ID 查找，点号属于 ID。其他数组按从 0 开始的索引访问。可读取 `objects/orb/velocity/0`、`objects/orb/colliders/0/enabled`、`contacts/0/gap` 和旧版的 `inZone` 等。缺量、非有限数、类型不符或超出绝对误差均失败，布尔值精确比较。错误路径使用 JSON Pointer 转义。

点名 `down` 或 `click` 要求目标中心可见且当次真实按下命中所指 ID，否则报 `E_HIT`。要验证误触、遮挡或背景点击，请在作者反例用屏幕坐标。反例也可纯等待。标准解法要求全轨迹恰好一次结算，记录首次逻辑事件步。首次结算时必须已经出现与按下命中 ID 匹配的推动、抓取、切换或消灭事件，防止开局已胜或空操作通过（`E_INTERACTION`）。

新观测包还会等到呈现历史记录成功页出现，确保截图和动画轨迹完整。每步和全局都按真实经过时间检查，计时从页面就绪且输入设备准备好后开始，包含等待、输入和最后观察或呈现，结束后才截屏。作者用例默认全局预算为各步预算之和加观察期和 1000 ms 调度余量。`--timeout-ms` 只收紧全局预算。移动按 10 段插值，编写拖拽时请安排至少 250 ms 并核查浏览器实收事件。

## 核查证据

### 移动目标的轻点与偏移

对按 ID 定位的零时长轻点，驱动在绘制帧取样。普通轻点按最近可见位移预估一步，最多提前 4 CSS px。对运动目标的零时长触摸，依次发送浏览器 touchStart 和 touchEnd，等两条回执都返回后再检查事件。这样避免了等待按下回执时目标已经移走。显式按住、拖动和具有持续时间的操作仍逐步执行。游戏保持按下和松开均须命中同一对象的规则。

精确偏移定位在原有步骤与全局时限内进行。静止目标仍有细微漂移时最多采样约 600 ms。运动目标的触摸定位最多采样约 1200 ms，优先选择方向或速度变化后连续稳定的可见区间。没有转向时也可在较长的匀速区间采样。以两步位移估算触摸送达时的位置，排除靠近单精度舍入边界的预测值。筛选只影响发送前的取点，模拟始终推进。实际按下时的可见性、命中对象和相对中心的坐标检查不变。浏览器调度仍可能影响送达时刻。

### 第三批 · 触摸时序核对

固定步长为 1/60 秒。移动目标触摸偏移只在可见且同向位移稳定时提前选点。驱动取最近的绘制间隔和渲染耗时中位数。长时间卡顿后一次推进多步，不能据此推断下一次补步的时刻。刷新间隔明显长于物理步长时，只在可测量的两步修正附近选点。连续单步窗口为修正后第 2 至 8 次绘制。保留原来的连续测量、转向与浮点舍入边界检查。若近期渲染耗时超过约三分之一帧且本帧超过四分之一帧，或选点落在帧的后半段，则继续在原时限内等候。预测只在派发前进行，不重试已发送的事件。

`case-N.frames.json` 的 `timing` 记录步骤、目标、视口、实际采样绘制、取点与预测步数、最近帧间隔和观测成本。浏览器时钟下可直接比较 `drawMs`、`selectedMs`、`eventMs`、`receivedMs`。`dispatchActionMs` 是驱动开始后的相对时间，不可跨时钟直接相减。设备及浏览器见同名用例报告。没有目标的输入仍查 `dispatch` 与 `input`。

失败时独占创建 `case-N.first-error.json`，记录首错、首份观测及原计时。若末次实收尚无绘制覆盖，最多等候 250 ms 并把后续真实绘制追加到最终轨迹。`failureCapture.status` 标记已有覆盖、追加覆盖、缺证或无输入。缺证不得推断得分，追加记录不改变首败。用 `node --import tsx experiments/r08-cadence.mjs` 在单独浏览器中对照普通和 1.5 倍 CPU 节流调度。该实验不计入 41 局或独立触摸系列。

在 `workshop` 运行 `node tools/m1-touch-series.mjs`。对 L03 第 6 修订的种子 42、43、44，普通轻点与首击水平偏移 4 CSS px 各执行三轮，共 18 局。逐局核对真实输入的按下和松开目标、消灭数 0 → 1 → 2、唯一结算、成功页及无暂停。任一失败返回非零，保留全部报告和首败。此项独立于四套回归计数，不能代替真机试手感或人工签收。

### 推动与搬运

命中目标进入推动或拿起的等待状态、按下持续时间为零并紧接移动时，驱动用先快后慢的直线路径表达立即推动。从按下回执后计算十个采样时刻，扣除已用的命中查询和移动回执耗时，保留总时长及终点。长按搬运和旧版普通拖动沿用等距采样。

观测版的 `window.observe()` 返回只读快照副本，传入正整数时返回该物理步起的帧，传入 -1 只取最后一帧。回放器用最后一帧定位，按下一待采物理步增量读取并在结束前补齐轨迹。诊断数据见 diagnostics，输入见 input。条件树仅供定位，独立验收按封存预期和原始量复算。正式包无此接口。

第一行输出唯一目录 `evidence/replay-<时间>-<随机串>`。路径均相对 `workshop`。

| 文件 | 内容 |
|---|---|
| `summary.json` | 参数、源目录、运行时版本、Git HEAD 及工作树变更标志、构建哈希、逐局结果和首条失败。参数、文件、契约或浏览器启动错误在 `errors` 中 |
| `build.tsv`、`content-N.tsv` | 本轮观测构建及每组运行副本清单。后者含所选解法、反例与引用的运行资产。只生成本轮清单，冻结验证需另与归档比对 |
| `levels/`、`models/` | 本轮输入快照。临时服务只提供允许的关卡、模型和构建文件 |
| `case-N.json` | 经契约复核的 Report。`input` 记录驱动发送的轨迹、时间及目标中心可见性，`actual.samples` 保存游戏收到的指针事件、命中与捕获，`actual.contentHash` 对应内容清单 |
| `case-N.frames.json`、`case-N.png` | 原始观测、发送轨迹、请求状态、浏览器错误及本局截图。新版观测含 `input[].pointerId`、`pointerType` 和 `presentation.history`。每约 15 秒分段补采物理帧，tick 缺口标记 `E_TRACE`。游戏输入采样仍受播放器缓冲区上限约束 |

回放器只读取观测快照并发送浏览器输入。物理复算、故障注入、T01/T02 独立验收、真机验证和人工签收仍由各责任人执行。保留每次失败目录，按相同版本、种子和参数重测。

若接近 60 Hz 的原始绘制同时出现重复步和双步，最近十次绘制中，当前物理步与绘制序号之差必须占多数，且最后一次推进为单步。移动目标的精确触摸在预算内没有可靠取点时记录 `no-window` 并在输入前终止，不以过期中心兜底。仍以实收时的位置和可拾取性为准。
