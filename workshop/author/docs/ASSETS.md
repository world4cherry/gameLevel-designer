# 从素材库选模型

在工具包根目录运行。离线查询无需访问来源网站。使用基础预制体即可表达玩法时，可跳过模型组合，直接按[关卡格式](LEVEL-FORMAT.md)编写。

## 1. 搜索名称和标签

```sh
node tools/level.mjs assets 家具
node tools/level.mjs assets chair
```

每次传一个连续关键词，按 ID、标签和角色做子串匹配，最多列出前 12 个结果。查看 `matched`、`restricted` 和 `results`。零命中时换中文同义词、英文部件名或包名。需要精确筛选时，读取[完整目录](../runtime/catalog/assets.json)的 `assets` 数组。只用目录中的完整 `id`，保留包名前缀和 `@版本`。

| 包 | 件数 | 内容 |
|---|---:|---|
| kenney-food | 200 | 餐饮与厨房 |
| kenney-furniture | 140 | 家具与室内物品 |
| kenney-marble | 162 | 轨道和游乐设施组件 |
| kenney-train | 103 | 铁路与交通设施 |
| quaternius | 123 | 低多边形家居 |
| polyhaven | 11 | 写实桌面物品 |

六包共 739 个不同模型，原始运行副本合计 27,802,192 字节。风格值为 `low-poly` 或 `pbr`。标签只用于检索，仍需看实物和碰撞图。各包作者和许可见[素材许可](../licenses/ASSETS.md)。

## 2. 在预算内选型

在已创建项目的 `selfcheck/choose.json` 写入需求。下例是**单个装饰槽位**的参数示例，不包含玩法。实际使用时重新设计坐标、尺寸和预算。

```json
{
  "style": "low-poly",
  "pack": "kenney-furniture",
  "maxBytes": 100000,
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

省略 `style` 或 `pack` 就不限制该项。每次允许 1–32 个槽位，`maxBytes` 为正整数字节。单槽内的关键词须全部匹配，精确 ID 或标签优先，随后按字节数、面数排序。工具逐槽选择，重复使用同一摘要只计一次，不会替后续槽位预留预算。输出 `bytes` 只计模型。最终还要核对完整关卡用量。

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

若现有模型都不匹配，可组合程序化几何或记录素材缺口。不要编辑公共目录、原模型、许可或校验摘要。
