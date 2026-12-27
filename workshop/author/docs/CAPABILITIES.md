# 查询能力与检查组合

在工具包根目录运行。先查场景和镜头，再把玩家目标拆成操作、状态、判定和反馈。下面的查询可直接执行，无需创建项目。它们只读本包装配和本地目录，不会启用镜头或下载内容。

```sh
node tools/level.mjs capabilities scene
node tools/level.mjs author search scene 取景
node tools/level.mjs author search "*" 旋转视角
node tools/level.mjs author inspect studio@1 orbit@1
node tools/level.mjs author search "*" 开关
node tools/level.mjs author list behavior drag@1
node tools/level.mjs author inspect drag@1 snap@1
node tools/level.mjs assets 厨房
```

## 公共能力

`capabilities [类别]` 和 `author list [类别] [关键词]` 返回描述符数组。省略参数列出全部。下表列出当前[能力目录](../runtime/contracts/registry.json)的 ID，主版本均为 1。以本包实际装配为准，逐项读来源 `source`、许可 `license`、依赖 `requires`、冲突 `conflicts`。素材及其授权另查[素材目录](ASSETS.md)。

| 类别 | ID | 用途 |
|---|---|---|
| scene | studio、railway | 场景、重力、镜头、[取景预设](LEVEL-FORMAT.md#取景预设)及可选美术 |
| object | ball、box、rock、book | 预制体及默认碰撞几何 |
| material | solid | 基础着色 |
| interaction | pointer、orbit | 鼠标、单指及视角控制 |
| behavior | drag、snap、click、wander | 拖动和推提、吸附、切换和消灭、自主移动 |
| rule | all、any、not、hold | 组合、取反、连续保持 |
| rule | targetsValid、allReleased、still | 有效性、松手及稳定性 |
| rule | at、angle、compare、eliminated、countInZone、stack、row | 位姿、属性、计数、叠放及排列 |
| feedback | showSuccess、impact | 结算呈现、碰撞音效 |

## 如何使用查询结果

1. **按词检索。** 用 `author search <类别> <关键词>`。跨类别请把星号写成 `"*"`，含空格的词也加引号。`results` 只列所选类别的已装配项。`via` 记录原字段、同义词或组合依据。再看 `constraints`、`parameters` 的单位和范围、`states`、`events`。例如开关要核对动作、状态比较与可见反馈是否同步。
2. **看提示。** `reason` 解释用词和限制，`fieldHints` 说明应填写的字段，`related` 可跨类别指向相关入口。三者都不改变依赖。`next` 给出下一步。遇到“旋转”先区分物体姿态和玩家转镜，遇到“变形”先排查[模型与投影](LIMITATIONS.md)。
3. **看空结果。** 普通查询退出 0。即使 `status` 为“缺失”，也只说明本次未命中。先查 `categories`，换词或列举实际类别。漏写类别时补上类别或 `"*"`。合法类别没有有效关键词时会列出整类，`via` 中的 `category` 表示没有按词筛选。
4. **查版本和组合。** 含 `@` 的词只按精确 `ID@主版本` 匹配，区分大小写。错类别、未知版本或缺失的精确查询在标准错误流报 `E_CAPABILITY` 并退出 1。用 `author inspect` 展开依赖并检查同一对象的冲突。引用错误或组合受限时读取标准输出 JSON 中的 `issues`，退出码为 1。

## 哪些值能写进引用

| 设计意图 | 在关卡中填写 | 如何核对 |
|---|---|---|
| 场景 | `scene.template` 选 `studio@1` 或 `railway@1` | 两者都是能力。后者依赖前者，引用列表同时出现二者时，读原字段确定实际模板 |
| 投影与取景 | 按[取景预设](LEVEL-FORMAT.md#取景预设)选择 `scene.camera` 与 `scene.framing.profile` | `parallel@1` 配 `orthographic`，`mild@1`、`natural@1` 配 `perspective`。三个预设都是字段值，不填设计单的 `refs`。省略 `framing` 沿用旧取景 |
| 玩家转镜 | `scene.orbit` 填对象，固定时省略 | 交互能力是 `orbit@1`。不要把这个字符串写到对象位置。仅转镜可保留原取景 |
| 模型布局 | `scene.art` 填 `art@1` 并提供 `layout.json` | 这是字段值。模型 ID 在布局中引用，二者均不填能力 `refs` |
| 对象手势 | `objects[].behaviors` 填行为对象 | `snap@1` 依赖同一对象的 `drag@1`，后者依赖 `pointer@1`。拖动和点击在同一对象上冲突，分属不同对象时分开检查 |
| 碰撞与结算 | `objects[].physics.material` 填材质值，`onWin` 配置结算反馈 | 材质关联 `impact@1`。结算项的 `type` 只能是 `showSuccess` |

以下是**预期拒绝**的只读示例。第一条在标准错误流指出取景字段，第二条在标准输出的 `issues` 中指出美术字段，两条都退出 1。按提示查父场景，在[设计单](LEVEL-DESIGN.md)的 `basis` 记录选型。

```sh
node tools/level.mjs author search scene natural@1
node tools/level.mjs author inspect art@1
```

## 核对实际引用

以下命令需把 `my-game`、修订号及路径换成实际值。先写完 `level.json`，对照 `author refs` 中的 `ref`、`category`、`paths`，核对直接引用及引入依赖的位置。用 `validate Level` 检查协议。启用美术时按[布局指南](LAYOUT.md)先组合，解法和反例齐备后再做 `draft`。

```sh
node tools/level.mjs author refs projects/my-game/data/levels/my-game/1/level.json
node tools/level.mjs validate Level projects/my-game/data/levels/my-game/1/level.json
node tools/level.mjs draft my-game@1
```

要确认实际取景，读源文件和实测 `observation.framing`。通过引用检查后仍要验证输入、碰撞、反馈和重置。按[交互指南](INTERACTION.md)编写可执行步骤，再按[测试流程](TESTING.md)保留证据。

遇到缺口时记录需求、查过的词或 ID、失败原因及可以实现的替代玩法。涉及底层变更时遵守[能力边界](LIMITATIONS.md)，不要修改能力目录、工具、公共素材或播放器。
