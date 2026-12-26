# 三维相机几何独立复算

仅供工坊内部独立复核。原始记录写入本目录下的 `.cache/<轮次>/`，重复轮次拒绝覆盖。不要将本目录放入任何作者包。两条命令均在安装好锁定依赖的 workshop 目录执行。基线参数为另一个只读、干净、含依赖的 bad2695 主线根目录。每条命令末尾可追加待测主线根目录，缺省取本文件所在主线。

```sh
node --import tsx ../reports/camera-qa/check.mjs run03 <基线根目录>
node --import tsx ../reports/camera-qa/stress.mjs stress03
```

- [预登记](plan.json) 固定三关边界、旧件身份、四视口、两种取景、HUD 和公差。L01、L02 各 864×2，L03 固定视角 12×2，合计 3480。另有 26 个旧修订与两个旧式透视夹具各八组，额外布局 504 组。
- [独立几何](geometry.mjs) 对固定镜头投影八角点，对轨道镜头求圆柱投影切点与区间驻点，直接求倍率上界。未使用产品二分算法。[测量与复算](inspect.mjs) 读取真实工厂矩阵和反投影，分别对比眼位、倍率、标尺、墙角、裁剪及回投误差。
- [补充预登记](stress-plan.json) 和 [补充检查](stress.mjs) 覆盖限角、偏心、换镜、非法参数及 14 类证据破坏与恢复。追加 9 项绘制快照隔离、陈旧逆矩阵与裁剪核对。故障仅对隔离副本的几何证据注入，不能据此认定工作台拒签、封面重采、真实手势和全部 CA15 已通过。
- [列车投影](train.mjs) 从已登记的 L02@6 列车 GLB 读取 3496 个位置顶点，逐项验证 45 种演出、各 217 个计算时刻。几何计算不等同于 WebGL 实际绘制、完整整局、真机或接电验证。
- 读取 result.json 时核对 sourceStable、输入与程序摘要、失败数、对应压缩原件摘要。check 的逐项记录在 records.jsonl.gz，stress 的逐项记录在 checks.jsonl.gz。源码或判据变化需新建轮次重跑，不跨候选借分。

## 三关对照与真实画面

在主线的 `workshop` 目录执行。先通过 `npm ci`、`npm run check`、`npm run build`、`npm run desk:build` 准备本机依赖和两种播放器。需要锁定的 Microsoft Edge、WebGL2、既有主线场景与已构建的独立基线。测试使用回环服务，离线测试明确断网。所有输出使用新目录，失败保留原件。下列 PowerShell 的 `$root` 为新增私有证据目录的绝对路径，`$base` 为对应干净基线的仓库根目录。切勿指定 production、正式验收目录或作者与玩家交付目录。

```powershell
$tools = "../reports/camera-qa"
$demo = Join-Path $root "demo"
$private = Join-Path $demo "observe.html"
$public = Join-Path $demo "小小物境-三关九种视角.html"
node experiments/lens-comparison/build.mjs $demo
node experiments/lens-comparison/build.mjs $demo --observe
node --import tsx "$tools/entry.mjs" $public "$root/entry"
node --import tsx "$tools/switch.mjs" $private "$root/switch"
node --import tsx "$tools/stale.mjs" $private "$root/stale"
node --import tsx "$tools/reach.mjs" $private "$root/reach"
node --import tsx "$tools/far-touch.mjs" $private "$root/far-touch"
node --import tsx "$tools/layout.mjs" $private "$root/layout"
node --import tsx "$tools/ride.mjs" $private "$root/ride"
node --import tsx "$tools/desk.mjs" "$root/desk"
node --import tsx "$tools/fixture.mjs" "$root/fixture"
node --import tsx "$tools/scenes.mjs" "$root/scenes"
node --import tsx "$tools/album.mjs" "$root/scenes"
node --import tsx "$tools/album-check.mjs" "$root/scenes" "$root/reader"
node --import tsx "$tools/scene-proof.mjs" "$root/scenes" "$root/scene-proof"
node --import tsx "$tools/legacy-scenes.mjs" $base "$root/scenes" "$root/legacy"
node --import tsx "$tools/g10.mjs" "$root/g10"
node --import tsx "$tools/g10.mjs" "$root/g10" --audit
python -IB -X utf8 "$tools/landmarks.py" "$root/g10" > "$root/landmarks.json"
node --import tsx "$tools/play.mjs" $private "$root/play"
node "$tools/play-audit.mjs" "$root/play" "$root/play-audit.json"
node --import tsx "$tools/occlusion.mjs" $private "$root/occlusion"
node --import tsx "$tools/offline.mjs" $public "$root/play" "$root/offline"
node --import tsx "$tools/performance.mjs" $base "$root/perf"
```

- **玩家只接收中文名的单个 HTML**。另一份含内部读数接口，不能混发。可将公开版单独复制到空目录，断网浏览器打开。开局只显示镜头代号，按 A、B、C 换镜头，按 1、2、3 换关。前两关可拖空白处、滚轮或双指缩放，第三关保持固定方向。松手后切换，比较统一中心倍率与各自构图。按「显示名称」可看类型与示意。试玩界面没有改变原关卡的审批、导航或修订号。
- **切换、布局与交互**。switch 覆盖三关各五种窗口，含 DPR 1/2/3、空白旋转、双指、手势期间拒绝切换、撤销与换关。stale 在同一次点击事件中核对换镜、转向和缩放时的投影与绘制记录，再检查暂停改宽时旧叠图作废及恢复。reach 查前后、近远、低角、边缘和调高。layout 含隐藏与恢复、窗口变化和资源循环。ride 从 GLB 独立复算 12 局列车实拍，记录斜视、靠近、远离、转屏和 180% 放大。desk 在临时演练目录运行真实工作台，使用 2 种宽度和 9 个场景，验算 iframe 中的叠图位置，另查暂停改宽、单步与继续，不生成签收。
- **画面**。[地面与墙角夹具](fixture.md) 单列。scenes 在相同物理步用实际播放器采 144 对主矩阵和 48 对边界图。album 校验尺寸记录、字节数、SHA-256 和组数后生成离线索引。索引必须与 PNG 同目录。album-check 断网切换所有条件并解码原图。G10 另跑 1 个旧版与 9 个对照场景的封面、四视口与物体六视图，单独核对采集计划、状态、原件、投影与摘要。图形检查不能取代人工选样。
- **实操**。play 的预定 102 局含统一取景 30 局、C 自身构图 12 局、三种镜头双端反例 60 局。按真实浏览器收件判断，保留首尾截图和压缩记录。offline 用真正交付的公开文件在离线环境重复 18 局，从实测操作复用静物坐标，按当前画面定位运动物体。performance 对比干净旧播放器与自然透视工程播放器，在同机同输入轨迹下交替各三次，预热后每次采集 60 秒，以 P95 的中位数比较。不得和接电实时窗口、重构建或其他图形任务并跑。
- play-audit 离线重读 102 份压缩轨迹与原第 6 修订的解法和反例，逐条核查 544 个移动段和 42 个首胜窗口。只在内存副本里破坏物理状态、截断结算、丢失位移或替换指针，预期拒绝 114 次。另验合并到每段只剩末点仍可核验。
- 另用 `node --import tsx "$tools/suspension.mjs" $liveCT "$root/suspension"` 加测 24 组边界。这里 `$liveCT` 是本次 `npm run ct:build` 输出的绝对构建目录。A/B/C × 鼠标与触摸各比对正常施力、失焦取消和画布仅平移三种情形。C 另外检查提起途中失去有效射线、越过抬升截止时刻再移回、笔筒上方移出后松手与移回后松手。使用真实浏览器输入，画布平移与失焦为测试注入。记录为受控补充，以首次和第六个物理步、静止高度、提示、锁定和结算为准，不计入 123 或 336。
- 支持指定测试子集的脚本只在定位故障时使用。验收使用全量命令，所有步骤必须核查退出码、计数、错误与摘要。公用运行时、构建、相机或判据改变时使用新目录重跑受影响项，不能用子集拼出全量。

### 复核原件和输入

- entry 直接断网打开公开文件，不加任何启动参数。核对首次打开、三个标签、匿名名称切换、输入控件和关卡实际画面。桌面用键盘，模拟手机用触摸。分别保留三关九版原图，完整通关另由 offline 检查。
- far-touch 覆盖 360×800、DPR 2 的 L01、L02 三种镜头，逐局连续切换到侧视、低角缩小和正面放大。从原始 GLB 三角面复算射线首交，分开统计 117 个界内点、180 个沿屏幕坐标轴或接缝投影方向偏移 4 CSS px 的点和 36 个间隙点。偏移落在可见邻物时应命中邻物，不能自动改抓附近目标。最后实操双笔入筒或黄色滑块移动后撤销。离散采样无法证明存在 44 CSS px 连续可用区域。
- scenes 中的 legacy 指当前播放器载入旧配置。scene-proof 从登记输入独立计算眼位、投影和角度，核对世界变换、碰撞、原件尺寸和像素重复。192 对含 6 对同姿态复测，L02 初始俯角已在下限。legacy-scenes 另从已封存的基线播放器和原始数据实拍 36 对，需保留基线仓库上一级的 candidate.json。比较时分列彩色图、叠图与几何差异。
- play 保留反例的原始预期和公差，依据物理帧核对标记、位置与结算。play-proof 核对按下、分段移动、抬起、捕获对象与收件坐标。允许浏览器按顺序合并移动，缺失整段或终点、手势被取消和额外松手均拒绝。首胜时 L01 复核连续 30 步的书列、双笔和杯，L02 复核连续 30 步的三处轨道净空，L03 检查释放后两只蜜蜂都已移除。入筒只转换对应的原解法终点。occlusion 在低角度点击杯子遮住的蓝书，转回正面后对准同一处，检查命中顺序和进度。另在蜡笔入筒或已送走一只蜜蜂时换镜并在同一局通关。
- performance 使用生产构建，在计时前核对浏览器收到的实际关卡、程序、模型和空白拖动转镜前后像素。再按相同路径计时，期间不截图或使用内部观测接口。项目绝对性能指标与设备体验仍须分开验收。
- landmarks 在完整 G10 采集通过后只读解码 PNG、WebP。需要 Python 3.10 以上、NumPy 和可解码 WebP 的 OpenCV，仅用于本机验收。请用 PowerShell 7 将标准输出保存至新文件，检查退出码。四尺寸用 10 组配置的真实静态图像比对原图与叠图，390×844 另核正式封面。取杯碟边缘、盆栽及糕点等可见标记，逐对误差须 ≤1 CSS px。另检查坐标平移后能被拒绝。L01 两处杯碟边缘同属一个物体，单独的仙人掌只比无遮挡图；移动蜜蜂、动态阴影和实时操作另测。

## 受控时间补充核验

在两份隔离主线的 workshop 分别运行 `npm run ct:build`，记下最后输出的 **不同** 构建目录，转为绝对路径 `$oldCT` 和 `$newCT`。回到当前主线的 workshop 执行以下命令。原 41 键 × 3 轮、附加反证与实时 336 局使用[独立登记](../dual-qa/rt-README.md)，不得将本组额外记录纳入其分母。

```powershell
node --import tsx "$tools/compat.mjs" $oldCT $newCT "$root/compat"
node --import tsx "$tools/offset.mjs" $newCT "$root/offset"
node --import tsx "$tools/offset.mjs" $newCT "$root/small-offset" --small
```

- compat 比较旧 26 个修订和 2 个旧透视夹具各自的双端记录。三份 interaction 实验只断言积木首命中、释放和不误胜，其他用原解法。gallery 与 lab 的鼠标和模拟触摸均沿用原登记的 390×844 视口，固定像素操作必须匹配录制尺寸。两个版本均独立打开，逐步比较物理、绘制、输入和演出，保留原始时间和画面。未用新版结果替换旧版。
- offset 预先固定 L03 的三组种子、首个转向时刻、直行与转向前后，三种新镜头的鼠标中心和模拟触摸 +4 共 54 局。按 50 单位一步推进受控时间，收件确认后才推进，核对实际投影、浮点精度、第二目标加速与结算。点击后用已发生的三帧位移复核转向前小于 1°、转向后大于 45°，不参与选点。另有 6 个复用同一坐标的反例。该项不依赖墙钟、预测器或玩家操作时延。
- `--small` 额外执行 360×800 三种镜头模拟触摸 +4 的 27 局与 3 个重复点反例。单列小屏结果，不与原 60 局或 AT、X26 合并。

## 作者包封面交叉复核

在实际构建两份相同 ZIP 的隔离仓库 `workshop` 中执行。传入 `experiments/at18-unpack.py` 产生的目录（含 unpack.json 与 kit），输出目录须新建于仓库、解压目录与两份构建目录之外。工具先核对源文件、两份构建、清单和包内字节。只复制清单内文件至新目录，不写入原有 AT18 或生产数据。

```powershell
node --import tsx ../reports/camera-qa/cover-cross.mjs $unpacked $cross
node --import tsx ../reports/camera-qa/cover-cross.mjs $unpacked $cross --audit
```

两种镜头分别使用 L01 第 6 修订的隔离副本。首次检查前核对 16 个文件，含封面、四组原图、叠图与检查记录、触摸碰撞图及其状态副本、请求记录。固定版本和采集标记，双向替换 15 个文件并对检查记录及请求记录各做一次只改空白的试验。每个方向 17 次，合计 34 次。逐次验证作者工具和工作台拒绝，原件恢复后重开。另在两个方向各用布局图及两个碰撞副本核验首次检查能在回放前拒绝。审计只读复算原件，不产生审批、玩法通关或美术签收。
