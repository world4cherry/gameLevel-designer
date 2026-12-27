# 第一次制作

在完整解压的工具包根目录执行下列命令。路径可含中文和空格，建议较短、可写、不经符号链接。所有 `my-game`、修订号、种子和文件位置均为示例。替换为本次实际值。先按 [README](../README.md) 核对可信来源及版本，使用 Node.js 24 和包内依赖。

## 先确定能做哪一步

```sh
node tools/level.mjs environment --static
node tools/level.mjs doctor --static
node tools/level.mjs list
```

- 静态预检失败先[恢复原包](TROUBLESHOOTING.md)。首次空包应返回 `[]`。指定已有项目时先核作品与修订，读[修订与换包](#修订与换包)。接收单修订 JSON 先按[可信接收流程](TRANSFER.md)核对与复建。
- 无图形主机可直接进入选型与静态制作。静态完成后按[跨机续验](TRANSFER.md)交接。不执行预览、抓图、回放和导出，不声明可玩。
- 图形主机准备中文字体和 Edge，或[其他 Chromium](TROUBLESHOOTING.md)。运行下面两条。第一条核对浏览器能否启动，第二条继续验证字体、WebGL 2、实际绘制读回、最小场景和截图。`graphicsReady` 为假时查看 `firstFailure`。静态正常可改走无图形路线。

```sh
node tools/level.mjs doctor
node tools/level.mjs environment
```

## 选型和新建

```sh
node tools/level.mjs capabilities scene
node tools/level.mjs author search scene 取景
node tools/level.mjs author search "*" 旋转视角
node tools/level.mjs capabilities rule
```

把需求拆为动作、判定和反馈。记录[设计依据](LEVEL-DESIGN.md)，逐项核对[能力](CAPABILITIES.md)和[素材](ASSETS.md)。先选[投影和取景](LEVEL-FORMAT.md#取景预设)，再决定是否启用 `scene.orbit`。默认草稿是固定正交。解释为何保留或更换、可活动的范围、最近和最远操作、故意遮挡及如何复测。预设属于字段值，不写入能力引用。

只为新作品执行下列命令。

```sh
node tools/level.mjs create my-game 42
```

把 `my-game` 换成项目 ID。可用字母、数字、下划线、连字符和点，首位为字母或数字，末尾不能有点，最长 96 位。可省略种子，默认为 42。已存在的项目不会被覆盖。按返回路径进入编辑器，命令仍从根目录运行。

没有图形环境时可先用 `node tools/level.mjs doctor --static` 核对安装。完整预览、自检和导出仍需要浏览器及 WebGL。

## 写出游戏

在 `projects/my-game/data/levels/my-game/1/` 编辑以下文件。

1. `level.json` 填入场景、可交互物、位置、规则和成功反馈。查看[字段说明](LEVEL-FORMAT.md)。
2. `solution.json` 填入真实可执行的成功操作。按[输入指南](INTERACTION.md)选择取点方式。
3. `acceptance.json` 填入作者反例。至少一条期望零次结算。用接近成功但缺少关键一步的条件检验误判。
4. 启用模型时增加 `layout.json`，遵循[布局说明](LAYOUT.md)。未启用时不要创建该文件。

新草稿故意没有可通关的预设，未填完会校验失败。可单独检查单个文件，例如 `node tools/level.mjs validate Level projects/my-game/data/levels/my-game/1/level.json`。


## 静态检查

```sh
node tools/level.mjs compose my-game@1
node tools/level.mjs draft my-game@1
node tools/level.mjs layout my-game@1
node tools/level.mjs inputs my-game@1
node tools/level.mjs diagnose my-game@1 --review
```

有模型或旧派生件时先 `compose`，只含原生几何的首次草稿可跳过。先记录旧采集，再重新组合。`layout` 的计划建议须经确认写回源文件才会在实际画面生效。按[风险复核](TESTING.md#风险复核)查看缺测、超界和首错。无图形主机在这里转[静态移交](TRANSFER.md)。

## 美术和实际操作

| 制作阶段 | 需要做的额外工作 | 停点 |
|---|---|---|
| 灰盒 | 先试玩法、必要动作和反例。灰盒不需要正式样板 | 通过完整技术检查可试玩，正式美术仍待审 |
| 代表样板 | 按[三维质量](VISUAL-QUALITY.md)准备 `fit` 和 `visual` 配置。组合后 `visual`，可用 `views` 提前审图。`cover` 后 `review-art` 并核对实际六视图 | 待负责人确认再按样板批量制作 |
| 正式实例 | 逐件映射确认过的样板及版本，覆盖可见装饰。重验几何、拾取和净空。`check` 通过后 `review-art` 再送审 | 核实独立审核决定，自检不授予批准 |

本机图形验证从实际预览开始。在终端运行 `node tools/level.mjs preview my-game@1`，打开返回的 `url` 或 `gameUrl`，试玩后 Ctrl+C 停止。按下面顺序逐条执行，先读结果再继续。

```sh
node tools/level.mjs cover my-game@1
node tools/level.mjs check my-game@1
node tools/level.mjs verified my-game@1
node tools/level.mjs diagnose my-game@1 --review
node tools/level.mjs usage my-game@1
node tools/level.mjs export my-game@1
```

`cover` 后先对照四种尺寸的原图和碰撞叠图。`check` 后检查[两端动作和反例](TESTING.md)。失败先保留首错并执行 `node tools/level.mjs diagnose my-game@1`，修复后从受影响的步骤重做，不得只补失败局。复开 `output/my-game/1/game.html` 和实际网站，按[交付说明](EXPORT.md)列出仍待用户确认的项目。

## 修订与换包

```sh
node tools/level.mjs revise my-game@1
node tools/level.mjs list
```

仅在需要更改已有作品时执行 `revise`。首个参数指定要复制的父版。新号按项目当前最大值加一，继续使用返回的 `key`，不要自行推断。工具复制三份源和可选 `layout.json`，更新所选 `visual/input` 记录的修订号，按原样复制 `fit`。需要单独检查布局内的导航版本、设计说明、共用 `budget.json` 和 `selfcheck/layout-plan.json`。旧采集、自检、签收和导出不继承。

换工具包时保留原包、原项目和旧输出。可信备份先在同版空副本验证，再在新包独立副本中核对兼容性，重做组合、预检、采图、自检和复开。不同包不能混用移交件。出错保留现场，返回原版对应备份。
