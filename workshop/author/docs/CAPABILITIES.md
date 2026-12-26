# 查询能力与检查组合

从工具包根目录运行。先把玩家的目标拆为操作、状态变化、判定和反馈，再逐项查证。下列查询不需要已有作品。

```sh
node tools/level.mjs capabilities rule
node tools/level.mjs author search scene 取景
node tools/level.mjs author search "*" 开关
node tools/level.mjs author list behavior drag@1
node tools/level.mjs author inspect drag@1 snap@1
node tools/level.mjs assets 厨房
```

## 公共能力

省略 `capabilities` 的类别可列出全部描述符。下表列出当前[能力目录](../runtime/contracts/registry.json)的 ID，主版本均为 1。查询完整引用时用 `ID@主版本`，区分大小写。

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

1. **查词。** `author search` 用类别和关键词检索。看 `via` 命中了哪些字段，再读 `constraints`、`parameters`、`states`、`events`。命中可能只是组合提示。零命中时换同义词或直接查类别。能力 ID 和素材 ID 分属两个目录，模型标签不会自动安装行为。
2. **查组合。** `author inspect` 展开依赖并检查同一对象的冲突。比如 drag 与 snap 可搭配，drag 与 click 不能装在同一对象上。分属不同对象时分别检查。错误版本、缺失依赖和冲突应先解决。
3. **查引用。** 填好 `level.json` 后按实际路径运行以下命令，查看每个引用和来源路径。再用 `draft` 检查整套关卡文件。有模型时按[布局指南](LAYOUT.md)先组合。

```sh
node tools/level.mjs author refs projects/my-game/data/levels/my-game/1/level.json
node tools/level.mjs draft my-game@1
```

4. **实测。** 通过引用检查后仍要验证输入、碰撞、反馈和重置。按[交互指南](INTERACTION.md)编写可执行步骤，再按[测试流程](TESTING.md)保留证据。

遇到缺口时记录需求、查过的词或 ID、失败原因及可以实现的替代玩法。涉及底层变更时遵守[能力边界](LIMITATIONS.md)，不要修改能力目录、工具、公共素材或播放器。
