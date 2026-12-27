# 关卡 JSON 编写速查

在项目的 `data/levels/<id>/<revision>/` 目录编写关卡。用 UTF-8 JSON，属性名和字符串加双引号，不含注释、尾逗号、额外字段或非有限数。字段名区分大小写。保留创建命令给出的 ID、修订号和种子。每次修改后重新验证引用、生成出图数据、回放输入。

| 文件 | 写入者 | 内容 |
|---|---|---|
| [level.json 的规则](../runtime/contracts/Level.schema.json) | 作者 | 场景、交互、物理、判定和胜利反馈 |
| [solution.json 的规则](../runtime/contracts/Solution.schema.json) | 作者 | 能实际通关的一组浏览器操作 |
| [acceptance.json 的规则](../runtime/contracts/Acceptance.schema.json) | 作者 | 防误判的反例及末帧断言 |
| `layout.json` | 作者 | 仅启用 `scene.art` 时提供，描述模型和几何 |
| `art.json` | 工具 | 组合后的美术配置和模型摘要 |
| `preview.webp`、`resources.json` | 工具 | 本机浏览器正式播放器的 390×844 封面和资源清单。封面不能作为手机真机实测证据 |

三个必写源文件的 `schemaVersion` 均为 1，`revision` 为 1–2147483647 的整数，`seed` 为 0–4294967295 的整数。关卡用 `id`，另外两份使用相同值的 `levelId`。对象、标签、区域和用例 ID 由 1–96 个 ASCII 字母、数字、点、短横线或下划线组成，以字母或数字开头。关卡名还受项目创建命令限制。对象与区域共用 ID 空间。

## 场景和对象

`level.json` 顶层必须含 `schemaVersion`、`id`、`revision`、`seed`、`scene`、`objects`、`zones`、`winCondition`、`onWin`。位置和尺寸是三元素数组，顺序为 XYZ，单位为米，Y 向上。角度用度。尺寸是全长，球体填三轴相等的直径，圆柱填相等的 X、Z 直径及 Y 高度。

- **scene** 的 `template` 选 `studio@1` 或 `railway@1`，`gravity` 为加速度向量，单位 m/s²。使用重力时显式放置承重的固定碰撞体，不能靠美术网格承重。可选 `title` 和 `task`，各 1–80 个字符，避免尖括号和控制字符。可选 `art: "art@1"` 启用模型布局。
- **镜头** 可设 `camera` 为 `orthographic` 或 `perspective`。省略 `orbit` 时镜头固定。启用后可配置 `center`、`minPitch`、`maxPitch`、`minZoom`、`maxZoom`、`yawLimit`。俯仰角 5–89°，缩放 0.1–5，水平旋转限幅 0–180°，下限不得大于上限。
- **objects** 放 1–512 个对象。每个必填 `id`、`prefab`、`position`、`physics`。预制体选 `ball@1`、`box@1`、`book@1`、`rock@1`。可选 `tags` 去重数组、`size`、`rotation`、`color`（如 `#FF8800`）、`behaviors`。非固定对象的初始中心和镜头中心要求 X 在 −4 至 4、Y 在 −3 至 10、Z 在 −3.5 至 3.5。还要检查实际轮廓及触控可达性。
- **physics** 必填 `type`，可选 `fixed`、`dynamic`、`kinematic`。材质 `material` 可取 `wood`、`paper`、`ceramic`、`metal`、`plastic`、`stone`、`rubber`。可调 `mass`、`friction`、`restitution`、`damping`、`angularDamping`、`lockRotation`、`pushable`、`stackSurface`。`translations` 与 `rotations` 分别是允许平移和旋转的 XYZ 三个布尔值。被推动对象须为动态体且设 `pushable: true`。
- **碰撞体** 可沿用预制体，或二选一填写 `physics.collider` 与 `physics.parts`。单体含 `shape`（`box`、`ball`、`cylinder`）和 `size`。复合体填 1–16 个分件，每件另加相对刚体的 `offset`。碰撞体尺寸、质心和可抓取位置需在实际运行中核对。
- **zones** 为 0–256 个区域，无区域也要写 `[]`。每项填 `id`、`shape: "box"`、`center` 和 `size`，用于判定范围。

## 取景预设

省略 `scene.framing` 时沿用原有取景，`camera` 缺省为正交，已指定的透视仍有效。需要按游戏活动范围取景时，显式填写 `scene.camera` 和 `scene.framing`。预设名写在 `framing.profile`，取景和能否转镜可分别选择。

| 目标 | `camera` | `framing.profile` |
|---|---|---|
| 精确对齐或沿轨道操作，保持平行边 | `orthographic` | `parallel@1` |
| 密集物件需要适度的远近差 | `perspective` | `mild@1` |
| 观察空间层次、摆放或收纳物件 | `perspective` | `natural@1` |

`framing` 只含 `profile`、`min` 和 `max` 三个必填字段。后两个字段是活动范围的世界坐标下界与上界，XYZ 三个有限数，单位米，各轴在 ±10000 内且下界严格小于上界。范围须包含 `orbit.center`。未指定中心时，美术场景取 `[0,0.4,0]`，其余取 `[0,0.6,0]`。同时设置 `orbit` 时，缩放区间须包含 1。

按实际可操作几何和正常移动路径定范围。提起物件时要算入物件顶端，不能只取中心高度。范围过紧可能漏掉目标，过宽会使远端物件变小。重新预览各尺寸，检查近远裁剪、边缘拾取、前景遮挡和界面留白，再采集并验证双端操作。改变取景后重新检查解法、反例和封面。

### 最小取景示意

下例只替换 `level.json` 中的 `scene`，不含任务、物体、操作或答案。数值用于讲解字段关系，按自己作品的范围重新测量。

```json
{
  "template": "studio@1",
  "gravity": [0, -9.81, 0],
  "camera": "perspective",
  "framing": {
    "profile": "mild@1",
    "min": [-1.8, -0.2, -1.2],
    "max": [1.8, 1.4, 1.2]
  },
  "orbit": { "center": [0, 0.6, 0], "minZoom": 0.8, "maxZoom": 1.6 }
}
```

- 固定视角时删除整个 `orbit`，确认范围仍包含默认中心。要转镜时写入对象。不要把 `orbit@1` 写成配置字符串。
- 自然透视只更改此例的 `profile`。改用正交取景时还要同步设 `camera` 为 `orthographic`。预设不接受自由焦距或任意视场角。
- 仅选 `camera` 而省略 `framing` 仍用原取景。缩放改变当前观察倍率，不能用来更换预设。核对[活动范围量法](LAYOUT.md#活动范围量法)和[诊断](TESTING.md#风险复核)。
- `physics.material` 关联碰撞反馈 `impact@1`。请在已开启声音的实际碰撞中核对。它不属于 `onWin`，不能用音效替代结算证据。

## 行为组合

每个对象的 `behaviors` 最多 4 项，每种 `type` 只能出现一次。同一对象的 drag 与 click、wander 均冲突，click 和 wander 可以搭配。行为、规则和反馈的 `version` 默认为 1。用[能力清单](../runtime/contracts/registry.json)核对类别、依赖、冲突和参数单位。以下片段只展示一项行为的字段组合。

```json
{"type":"drag","plane":"XZ","gesture":"pushLift","canPush":true,"carryHeight":0.7,"liftMode":"vertical"}
```

| type | 字段及限制 |
|---|---|
| drag | 必填 `plane: "XZ"`，固定体不可拖。立即推动和长按提起用 `gesture: "pushLift"`，要求动态体、自由旋转、允许 Y 向移动、`canPush: true` 及 `carryHeight` 在 0.05–6 米。不能用 `adaptive`。选 `vertical` 时省略 `lift`。推力上限 `maxPushForce` 只对启用推动者有效 |
| drag 的 rail | `[最小中心坐标,最大中心坐标,站距]`，仅限单一水平轴平移的运动学体，单独使用拖动行为。两端和起点在整站上，不启用提起和推动 |
| snap | 同一对象还须启用 drag。必填 `position` 和正数 `radius`。可选 `heightTolerance`、`rotation`、`lock`。指定 `viaTop: true` 要有 `aimHeight`，后者要求竖直提起 |
| click | `action` 取 `toggle` 或 `eliminate`。只有切换行为可设布尔值 `initial` |
| wander | 仅限运动学体，必填 `min`、`max` 两个向量和正数 `speed`。各轴下界不得高于上界，指定末个目标速度 `lastSpeed` 需要同物体可点击消灭 |

## 胜利条件与反馈

`winCondition` 是单个带 `type` 的条件对象，最多 32 层、1024 个节点。引用的 `target` 为对象 ID，`tag` 必须出现在至少一个对象上。单个规则片段如下，具体对象和容差由设计决定。

```json
{"type":"angle","target":"item","axis":"up","value":0,"tolerance":8}
```

| type | 除 type 外的字段 |
|---|---|
| all、any | `children` 为 1–256 个条件，分别表示全部成立或至少一项成立 |
| not、hold | 各含 `child`。hold 还需 `seconds`，连续满足 0.001–3600 秒 |
| targetsValid | `tag`、`requirePresent: true` |
| allReleased、still | 各含 `tag`。still 可填 `linear`、`angular` 两个速度上限 |
| at、angle | 各含 `target` 和 `tolerance`。at 填 `position`，angle 填 `axis`（x、y、z、up）和 `value`，up 表示与世界竖直方向的夹角，取 0–180° |
| compare | `target`、`property`、`op`、`value`。属性为 x、y、z、speed、angularSpeed、on、alive、locked 或 dragging。on 需要 toggle |
| eliminated | `tag`、`op`、`value`。组内至少一个对象应支持点击消灭 |
| countInZone | `tag`、`zone`、`op`、`value`。区域 ID 必须存在 |
| row | `tag`、`centerY`、`tolerance`、`angle`、`maxGap`。至少两个有尺寸、无吸附的动态体。可选 `assist` 启用时要求根条件 hold 包裹 all，成员均可竖直提起且只属于一个辅助组 |
| stack | `tag`、`floor`。使用向下重力、固定支撑及两个以上等尺寸动态块。每个均为单一正立箱体，允许块竖直移动，不允许吸附锁定。若有块使用 pushLift，其余块也须允许自由旋转 |

数值比较支持 `<`、`<=`、`>`、`>=`、`between`（升序两数数组）和 `approx`（另填非负 `tolerance`）。速度及计数也允许 `==`、`!=`。计数值必须为非负整数。布尔量仅支持 `==`、`!=`，使用 JSON 布尔值。不要写自定义脚本或未安装的 predicate。

清空区域的判定应写成 hold 包裹 all，并列同标签的 targetsValid、allReleased 和该区 countInZone 等于 0。stack 要在 hold 包裹的 all 中与同标签 targetsValid、allReleased、still 并列。对有掉落和回弹风险的玩法，实际复测未松手、短暂经过和落下后的结果。

`onWin` 为恰好一项的数组，项内 `type` 固定为 `showSuccess`，可写 `message`。需要终局移动时才加 `motion`，其中 `target` 为对象 ID，`to` 为终点向量，`seconds` 为 0.001–5 秒。可选 `finish` 填 `axis`、`direction`（1 或 −1）和 `line`，终点必须越过指定平面。

## 美术布局

仅 `scene.art` 为 `art@1` 时写 `layout.json`。必填 `schemaVersion: 1`、`title`、`task`、`credit`、`palette`、`navigation`、`placements`。标题、任务和署名各 1–80 字符。`palette` 含 `sky`、`base`、`accent` 三个六位十六进制颜色。`navigation` 最多 12 项，每项填 `label`、`revision` 和可选的 `id`。单关只指向本版。

- `placements` 最多 80 项。每项含 `asset`、`position`（各轴 −30 至 30）、`extent`（0.01–20）、`yaw`（−360 至 360）、`pivot`，可选 `bind`、`stretch`（三轴各 0.01–20）。定位和选材见[素材指南](ASSETS.md)。
- 可选 `models` 提供 1–100 组程序化几何。每组含非空 `parts` 和可选 `bind`，共计最多 600 个部件。每个部件含 `shape`、`at`、`size`、`color`，可选 `rotation`、`radius`、`tube`、`flutter`。支持 box、ball、cylinder、cone、ring、torus、capsule。
- 仅用程序化几何时保留 `placements: []`。省略 `models` 时，`placements` 和 `navigation` 均须非空。每个对象在两个数组中合计最多绑定一次。带行为的物体和终局运动目标都须绑定。

## 正解与反例

`solution.json` 除四个公共字段外，填整局 `timeoutMs` 和 `steps`（1–4096 步）。每步含 `type`、`durationMs`、`timeoutMs`。时长从 0 起，超时从 1 起，上限均为 3600000，单位为整数毫秒。拖动按 down、move、up 排列，完整松手。click 代表单击。wait 不带位置。其余动作必须且只能选一种定位方式，分别为 `target`、`world`、`x` 与 `y` 组合，或仅供 click 使用的 `repeat: true`。重复点击需有前次按下记录。

`acceptance.json` 除四个公共字段外，填 `cases`（1–4096 项）。每项含唯一 `id`、`source: "author"`、`initial: "reset"`、`steps`、`observeMs`（1–3600000 毫秒）及 `expected`。空步骤可检查初态。反例用 `expected.settlements` 为 0，`expected.tolerance` 为非负数，`expected.raw` 为非空对象。键是末帧路径，例如 `objects/item/alive` 或 `objects/item/position/1`，值为布尔值或有限数。以实测结果验证断言能区分错误操作与正确通关。
