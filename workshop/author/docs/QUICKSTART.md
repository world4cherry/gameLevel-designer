# 第一次制作

在完整解压的工具包根目录打开终端。离线包已带运行依赖，路径可含中文和空格，建议放在较短的可写位置。准备 Node.js 24、中文字体和 Edge，或设置[其他 Chromium](TROUBLESHOOTING.md)。

## 1. 核对环境并建项目

```sh
node tools/level.mjs doctor
node tools/level.mjs list
node tools/level.mjs capabilities rule
node tools/level.mjs create my-game 42
```

把 `my-game` 换成项目 ID。可用字母、数字、下划线、连字符和点，首位为字母或数字，末尾不能有点，最长 96 位。可省略种子，默认为 42。已存在的项目不会被覆盖。按返回路径进入编辑器，命令仍从根目录运行。

没有图形环境时可先用 `node tools/level.mjs doctor --static` 核对安装。完整预览、自检和导出仍需要浏览器及 WebGL。

## 2. 写出游戏

先查[能力](CAPABILITIES.md)和[素材](ASSETS.md)。记录[玩法设计](LEVEL-DESIGN.md)。在 `projects/my-game/data/levels/my-game/1/` 编辑以下文件。

1. `level.json` 填入场景、可交互物、位置、规则和成功反馈。查看[字段说明](LEVEL-FORMAT.md)。
2. `solution.json` 填入真实可执行的成功操作。按[输入指南](INTERACTION.md)选择取点方式。
3. `acceptance.json` 填入作者反例。至少一条期望零次结算。用接近成功但缺少关键一步的条件检验误判。
4. 启用模型时增加 `layout.json`，遵循[布局说明](LAYOUT.md)。未启用时不要创建该文件。

新草稿故意没有可通关的预设，未填完会校验失败。可单独检查单个文件，例如 `node tools/level.mjs validate Level projects/my-game/data/levels/my-game/1/level.json`。

## 3. 检查与试玩

```sh
node tools/level.mjs compose my-game@1
node tools/level.mjs draft my-game@1
node tools/level.mjs layout my-game@1
node tools/level.mjs preview my-game@1
```

`compose` 根据当前数据重新组合并归档上一份采集。首次使用纯几何且尚无派生文件时可以跳过。打开返回的 `url` 体验预览台，`gameUrl` 直接打开游戏。修改数据后重新组合并刷新。按 Ctrl+C 停止，或另开终端继续。

## 4. 采集、自检及交付

```sh
node tools/level.mjs cover my-game@1
node tools/level.mjs check my-game@1
node tools/level.mjs usage my-game@1
node tools/level.mjs export my-game@1
```

查看[测试记录](TESTING.md)。检查失败时先读错误和 `node tools/level.mjs diagnose my-game@1`，按[排错指南](TROUBLESHOOTING.md)修正后从采集开始重跑。导出成功后，双击 `output/my-game/1/game.html`，或按[独立交付](EXPORT.md)使用本地服务器。

## 5. 收到修改意见

```sh
node tools/level.mjs revise my-game@1
node tools/level.mjs list
```

新修订复制指定版本的源数据，使用下一个可用序号。用返回的键继续编辑、采集和检查。省略 `@修订号` 会选择最新修订，交付时建议显式指定。

无图形环境可先运行 `node tools/level.mjs environment --static`。分层探测、移交、分卷批验和恢复见[跨机续验说明](TRANSFER.md)。
