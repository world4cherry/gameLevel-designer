# AI 关卡开发工具包

用已有的三维物理、交互和规则制作可玩的浏览器游戏。输入是玩家需求，输出是一份可继续编辑的关卡项目、一份可独立试玩的游戏和自检记录。新作者先读 [AGENTS.md](AGENTS.md)，再按[快速开始](docs/QUICKSTART.md)操作。无需 Git、外部工单或管理服务。

## 第一次运行

将完整 ZIP 解压到可写的独立目录。准备 Node.js 24、Microsoft Edge 和中文字体。其他 Chromium 配置见[排错](docs/TROUBLESHOOTING.md)。离线发行包已经包含 Playwright，无需联网安装。工具包版本见根目录的 `package.json`。

```sh
npm run doctor
npm run level -- capabilities rule
npm run level -- create my-game
```

最后一条生成**空白草稿**。请先实现用户需求、写出可复现的解法和反例，再进行采集和检查。运行 `npm run level -- help` 查看命令。所有命令也可直接用 `node tools/level.mjs` 代替 `npm run level --`。

| 当前问题 | 使用手册 |
|---|---|
| 选材、比例、接地、部件和多角度样板如何检查 | [三维质量与样板](docs/VISUAL-QUALITY.md) |
| 如何判断能否实现，如何设计挑战 | [能力查询](docs/CAPABILITIES.md) · [玩法设计](docs/LEVEL-DESIGN.md) · [能力边界](docs/LIMITATIONS.md) |
| JSON、三维模型、物理体如何配置 | [字段](docs/LEVEL-FORMAT.md) · [素材](docs/ASSETS.md) · [布局](docs/LAYOUT.md) |
| 怎么验证操作、画面与结算 | [解法与反例](docs/INTERACTION.md) · [测试](docs/TESTING.md) · [排错](docs/TROUBLESHOOTING.md) |
| 如何交给玩家 | [独立游戏和可编辑项目](docs/EXPORT.md) |

### 目录

- `projects/<id>/` 保存作者项目、测试结果和各次修订。由 `create` 按需创建。
- `output/<id>/<revision>/` 保存导出结果。用 `game.html` 直接体验，或运行本地站。
- `runtime/`、`licenses/`、`tools/` 为固定发行内容。[素材许可](licenses/ASSETS.md)与[运行库声明](licenses/LIBRARIES.md)随工具交付。

项目和输出默认不进入本工具的版本控制。请单独备份。需要给另一位作者一份空工具包时运行 `npm run pack -- fresh-kit`，仅分发 `bundles/fresh-kit/`。它包含安装好的运行依赖，不带当前项目、操作记录或仓库历史。

无图形环境可先运行 `node tools/level.mjs environment --static`。分层探测、移交、分卷批验和恢复见[跨机续验说明](docs/TRANSFER.md)。
