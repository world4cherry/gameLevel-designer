# 布局、碰撞和四种尺寸的画面检查

从工具包根目录执行，示例中的 `my-game@1` 代表要检查的项目修订。下文用 `selfcheck/` 指代项目内的 `projects/my-game/selfcheck/`。

## 1. 先让草稿可检查

按[关卡格式](LEVEL-FORMAT.md)准备关卡、解法和反例。启用 `scene.art` 时，按[素材指南](ASSETS.md)填好同目录的 `layout.json`。模型的局部偏移和可见轮廓由美术配置决定，刚体位置和碰撞分件由 `level.json` 决定。

```sh
node tools/level.mjs compose my-game@1
node tools/level.mjs draft my-game@1
node tools/level.mjs layout my-game@1
```

首次使用基础预制体且没有派生文件时可跳过 `compose`。模型组合会核对素材并生成 `art.json` 与 `data/models/` 中的模型。重新组合会将原有派生美术、封面、资源清单和采集引用移入本次尝试的 `archived/`。**组合成功后要重新运行 cover 和 check。** 不手改派生文件。

## 2. 读取建议位置

`layout` 在 `selfcheck/<尝试号>/layout-result.json` 保存建议和初态检查，保留原始源文件。没有计划时按当前草稿检查。要辅助排布，在 `selfcheck/layout-plan.json` 写入含 `constraints` 数组的对象。该计划由项目内各修订共用，切换修订后先核对 ID 和约束。它与美术文件 `layout.json` 的位置和用途不同。

下表每行是独立的约束项，替换占位 ID 后再按需组合。长度用米，参考碰撞分件的世界轴包围盒。X、Y、Z 不随镜头旋转。

| 约束项 | 计算方式 |
|---|---|
| `{"type":"ground","id":"a","height":0}` | 底面贴指定高度。仍需显式添加承重物 |
| `{"type":"rest","id":"a","ref":"b","part":0}` | 贴参考物指定分件顶面，省略 part 取最高面。复查 XZ 足迹交叠 |
| `{"type":"align","id":"a","ref":"b","axis":"z","edge":"min"}` | 选 min、max 或 center 对齐同名边或中心 |
| `{"type":"relative","id":"a","ref":"b","axis":"x","side":-1,"gap":0.1}` | 放在参考物负侧并留净空，side 为 1 时取正侧 |
| `{"type":"distribute","ids":["a","b","c"],"ref":"d","axis":"x","padding":0.2}` | 在参考范围内按数组顺序排列，扣除两端余量后等分净空 |
| `{"type":"inside","id":"a","zone":"inner","padding":0.02,"offset":[0,0,0]}` | 在箱形区域内居中并偏移，核对六面余量及真实开口 |

计划还可写 `contacts`（有意接触的对象 ID 对数组）和 `tolerance`（默认 0.00001 米，可设 0–0.01 米）。声明接触仍会检查重叠。按 `order` 和 `steps` 查看各步的 `before`、`after`、`gaps`。对照 `level` 建议副本与 `initial`、`issues`，只把认可的坐标写回草稿。重新检查吸附、交互目标及判定区，工具不会替你同步修改它们。

## 3. 对照真实画面

```sh
node tools/level.mjs cover my-game@1
node tools/level.mjs check my-game@1
```

`cover` 重新组合并采集当前源文件，忽略可选的排布计划。仅在采集成功后运行 `check`。同次采集目录内，逐一对照 1280×720、390×844、360×800、430×932 的 `layout-宽x高.png` 原图、`overlay-宽x高.png` 碰撞图和 `inspection-宽x高.json`。两套播放器独立加载，移动目标可能处于不同帧。读后者的 `observation` 和 `report`，先处理错误，再逐项复核提示。

- `stable.status` 为 `unknown` 时查 `reason`。静态求解没有运行帧，持续运动也可能无法稳定。观察到稳定后比较初态、末态和位移。
- `overlap`、`floating`、`weak-support` 分别提示交叠、悬空或支撑风险。核对分件、质心投影及接触法线。曲面、旋转体的包围盒可能重叠，需实测。传感区相交也不保证物体已完全进入容器。
- 复核出屏、界面遮挡、中心无法拾取、缺模型和小目标。短边小于 44 CSS px 时特别检查单指可用性。检查标题、任务提示、按钮、阴影与主体辨识度。
- 若开放镜头控制，在[交互测试](INTERACTION.md)中另测旋转后的抓取、落点和重置。修订后按[测试流程](TESTING.md)复测。异常见[排错](TROUBLESHOOTING.md)。
