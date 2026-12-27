# AI 关卡开发工具包

用自然语言需求制作三维浏览器游戏。交给玩家可试玩的文件，给后续作者留下可编辑的项目，给验收人提供可复核的结果。先读 [作者工作约定](AGENTS.md) 和 [快速开始](docs/QUICKSTART.md)。不需要 Git、历史项目、授权服务或联网安装。

## 先确认手里的包

通过独立可信渠道核对发行 ZIP 的 SHA-256 及版本。把完整包解压到一个可写的普通目录，保留隐藏文件、随包依赖和原 ZIP。进入解压根，准备 Node.js 24。核对 `package.json`、全量清单 `CONTENTS.sha256` 和实物。不要修改固定文件。换包时使用另一个空目录。

```sh
node --version
node -p "require('./package.json').version"
node tools/level.mjs environment --static
node tools/level.mjs doctor --static
node tools/level.mjs list
```

首次空包的作品列表是 `[]`。静态检查失败时先[排错](docs/TROUBLESHOOTING.md)，不要创建或接收作品。静态可用时按实际环境选一条路线。

| 当前情形 | 直接下一步 | 何时停下 |
|---|---|---|
| 本机有 Edge 或兼容 Chromium 和中文字体 | 运行 `node tools/level.mjs doctor`、`node tools/level.mjs environment`。按[首次制作](docs/QUICKSTART.md)分解玩法与验证 | 读 `graphicsReady` 和首个失败阶段。不能实际绘制时转静态路线 |
| 没有 WebGL、浏览器或图形桌面 | 查能力、写项目、静态检查，再按[跨机续验](docs/TRANSFER.md)移交 | 不声称已出图、可玩、已验真机或已签收 |
| 接手续修或异机验收 | 对照 `list` 核对项目与父版。移交 JSON 先[核验并接收](docs/TRANSFER.md)。已交作品按[修订说明](docs/QUICKSTART.md#修订与换包)另开版本 | 同名、摘要不符或来源不明时保留原件，不能覆盖 |

## 先找能力，再决定做法

```sh
node tools/level.mjs capabilities scene
node tools/level.mjs author search scene 取景
node tools/level.mjs author search "*" 旋转视角
```

`scene.camera` 选择投影，`scene.framing` 选择取景和活动范围，`scene.orbit` 决定是否可转。三者分别核对。再查玩家动作、状态、判定和反馈。使用 `node tools/level.mjs help` 查看命令。写入限 `projects/<id>/`，导出由工具生成到 `output/`。

| 当前问题 | 使用手册 |
|---|---|
| 选材、比例、接地、部件和多角度样板如何检查 | [三维质量与样板](docs/VISUAL-QUALITY.md) |
| 如何判断能否实现，如何设计挑战 | [能力查询](docs/CAPABILITIES.md) · [玩法设计](docs/LEVEL-DESIGN.md) · [能力边界](docs/LIMITATIONS.md) |
| JSON、三维模型、物理体如何配置 | [字段](docs/LEVEL-FORMAT.md) · [素材](docs/ASSETS.md) · [布局](docs/LAYOUT.md) |
| 怎么验证操作、画面与结算 | [解法与反例](docs/INTERACTION.md) · [测试](docs/TESTING.md) · [排错](docs/TROUBLESHOOTING.md) |
| 如何交付试玩、备份或空包 | [独立游戏和可编辑项目](docs/EXPORT.md) |

### 目录

- `projects/<id>/` 保存作者项目、测试结果和各次修订。由 `create` 按需创建。
- `output/<id>/<revision>/` 保存导出结果。用 `game.html` 直接体验，或运行本地站。
- `runtime/`、`licenses/`、`tools/` 为固定发行内容。[素材许可](licenses/ASSETS.md)与[运行库声明](licenses/LIBRARIES.md)随工具交付。

项目和输出默认不进入本工具的版本控制。请单独备份。需要给另一位作者一份空工具包时运行 `npm run pack -- fresh-kit`，仅分发 `bundles/fresh-kit/`。它包含安装好的运行依赖，不带当前项目、操作记录或仓库历史。
