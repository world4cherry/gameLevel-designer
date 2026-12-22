# 从素材库选模型

在工具包根目录运行。离线查询无需访问来源网站。可见物件优先选用 Cozy 模型。基础预制体用于物理草稿，按[关卡格式](LEVEL-FORMAT.md)编写。

## 1. 搜索名称和标签

```sh
node tools/level.mjs assets 家具
node tools/level.mjs assets chair
```

每次传一个连续关键词，按 ID、标签和角色做子串匹配，最多列出前 12 个结果。查看 `matched`、`restricted` 和 `results`。零命中时换中文同义词、英文部件名或包名。需要精确筛选时，读取[完整目录](../runtime/catalog/assets.json)的 `assets` 数组。只用目录中的完整 `id`，保留包名前缀和 `@版本`。

| 包 | 件数 | 内容 |
|---|---:|---|
| cozy-home | 46 | 家居 |
| cozy-kids-room-toys | 39 | 儿童房玩具 |
| cozy-bathroom | 28 | 卫浴 |
| cozy-kitchen-food | 51 | 厨房食品 |
| cozy-cafe | 30 | 咖啡烘焙 |
| grab3d | 1 | 独立作品 |
| cozy-cars | 30 | 汽车 |
| cozy-vehicles | 36 | 车辆 |
| cozy-retro-cars | 30 | 复古汽车 |
| cozy-downtown-city | 30 | 城市街区 |
| cozy-mechanical-parts | 30 | 机械零件 |
| cozy-factory-automation | 30 | 工厂自动化 |
| cozy-alchemy | 30 | 魔法炼金 |
| cozy-animals | 30 | 动物 |
| cozy-fairy-village | 30 | 童话村庄 |
| cozy-japanese-garden | 9 | 日式庭院 |
| cozy-parts | 19 | 拆分部件 |

17 个来源去重后为 480 件，另含 19 个部件。499 个运行模型合计 347,574,788 字节。风格为 `cozy`。标签只用于检索，仍需看实物和碰撞图。各包作者和许可见[素材许可](../licenses/ASSETS.md)。

## 2. 在预算内选型

在已创建项目的 `selfcheck/choose.json` 写入需求。下例是**单个装饰槽位**的参数示例，不包含玩法。实际使用时重新设计坐标、尺寸和预算。

```json
{
  "style": "cozy",
  "pack": "cozy-home",
  "maxBytes": 2000000,
  "slots": [
    {
      "keywords": ["家具", "chair"],
      "position": [0, 0, 0],
      "extent": 0.6,
      "pivot": "base",
      "yaw": 0
    }
  ]
}
```

将命令中的 `my-game` 替换为实际项目 ID。

```sh
node tools/level.mjs choose projects/my-game/selfcheck/choose.json
```

省略 `style` 或 `pack` 就不限制该项。每次允许 1–32 个槽位，`maxBytes` 为正整数字节。单槽内的关键词须全部匹配，优先考虑匹配完整 ID、标签或角色较多的模型，随后按字节数、面数排序。工具逐槽选择，重复使用同一摘要只计一次，不会替后续槽位预留预算。输出 `bytes` 只计模型。最终还要核对完整关卡用量。

默认允许子串。按槽位查看 `matches` 的 `tags`、`roles` 和 `partial`。当预算不足时，`cup` 可能只匹配到 `cupcake` 的一部分，此时 `partial` 会列出 `cup`。给该槽位加 `"exact": true` 可要求每个词都与某一完整字段相符，忽略大小写和关键词两端的空格。需要特定款式时用完整 ID。精确标签也不能证明模型具有可用开口、可分离零件或正确的朝向。需按空间筛选时使用[样板指南的 fit](VISUAL-QUALITY.md)。

从结果取 `placements` 数组放入 `layout.json` 对应字段。`items` 用于复核来源、尺寸和建议形状，`assets` 元数据由组合工具生成。多个槽位复用同一模型时，每个可交互实例仍要绑定不同的对象。

## 3. 校准尺寸和抓取点

- `size`、`center` 是模型原坐标中的 XYZ 包围盒尺寸与中心，Y 朝上。目录以米记，仍要按场景校准实际比例。
- 缩放后、旋转前各轴长度等于原长乘以 `extent / max(size)`，再逐轴乘可选的 `stretch`。`yaw` 绕 Y 轴旋转，单位为度。
- 装饰物省略 `bind`，按世界坐标放置。可操控物件设置 `bind` 为对象 ID，此时 `position` 是**相对刚体中心**的偏移。用 `pivot: "center"` 对齐中心，用 `base` 或 `top` 对齐底面或顶面。切换枢轴后重算偏移。
- `suggestedCollider` 给出起点，实际刚体、碰撞形状及行为在 `level.json` 声明。视觉网格不会自动生成碰撞体。检查轮廓、可抓取区域、开口、接触面及投影，必要时使用多个简单碰撞体。
- 在实际画面中核对朝向、穿插、遮挡和操作反馈。对比同一尺寸的碰撞叠图，修改布局后重新生成派生文件并复测。

## 4. 排错

| 提示 | 处理 |
|---|---|
| `E_NO_MATCH` | 逐个关键词检索，检查风格和包名，再缩小范围 |
| `E_BUDGET` | 复用相同模型，调整挑选顺序或更换较小的模型 |
| `E_HASH`、`E_LICENSE`、`E_PROOF` | 停止使用相关资源，核对完整安装来源和对应版本，保留失败记录 |
| `E_REF`、`E_MISSING` | 检查 `bind`、模型 ID、重复绑定和漏绑的交互对象 |

若没有同款，先查可独立使用的同风格近似物件和拆分部件，确认替代后同步修改文案。保留交互提示和碰撞调试，仍有缺口时注明需要补充的素材。不要编辑公共目录、原模型、许可或校验摘要。
