# 排错

- **环境**　先确认 `node --version` 为 24 系列或更新版本。保留随包提供的 `node_modules`。使用可写的普通目录，路径过长时移至较短的目录，避免链接、云端占位文件和大小写不一致的路径。
- **浏览器**　默认通过 Playwright 启动 Microsoft Edge。也可显式指定兼容 Chromium 可执行文件的绝对路径。浏览器与字体由本机提供。必须可以运行本机回环服务、WebGL 和中文字体渲染。
- **完整性**　`E_INTEGRITY`、`E_DEPENDENCY` 或固定目录缺件时先备份作品，用同版本干净工具包复原。不要手改 `runtime-manifest.json`。升级工具包后重新采集和自测。

PowerShell 设置其他浏览器的示意如下，使用实际已安装的路径。

```powershell
$env:WORKSHOP_BROWSER_PATH = 'C:\Apps\Chromium\chrome.exe'
node tools/level.mjs doctor
```

Linux 示例要求本机已经具备对应系统依赖、字体和图形支持。

```sh
export WORKSHOP_BROWSER_PATH=/usr/bin/chromium
node tools/level.mjs doctor
```

## 常见故障

在受限环境遇到 `Target closed`、`80070005` 或启动即退出时，先核对宿主能否启动浏览器和打开本机端口。请使用获得授权的浏览器运行环境。静态预检不能代替浏览器验证。

| 提示或现象 | 处理 |
|---|---|
| E_ARGS、E_PATH | 从包根执行 `list`，核对 ID、版本、文件类型和大小写，避免保留设备名和目录链接 |
| E_MINITEMS | 空白草稿尚未填入对象、操作或反例，按提示路径补齐必要内容 |
| E_SCHEMA、E_REF、E_SOURCE、E_NEGATIVE | 按错误路径修复[源数据](LEVEL-FORMAT.md)，保证身份和种子一致，至少有一条作者用例预期零结算 |
| E_CAPABILITY、E_DESIGN | 先查[能力](CAPABILITIES.md)类别、精确主版本和设计引用路径。`natural@1` 是取景字段值，`art@1` 是布局字段值，不要把它们填成能力引用 |
| E_CONFLICT、E_RANGE | 检查 [投影和预设配对](LEVEL-FORMAT.md#取景预设)、上下界、中心及含 1 的缩放区间。漏中心时核默认值 |
| E_FRAMING | 读取实际深度范围和裁剪提示。用必要物件及路径重算活动范围，再复核俯角和预设。范围极小也可能越过近裁面 |
| framing-outside | 声明范围可能未覆盖已知姿态，按[量法](LAYOUT.md#活动范围量法)区分碰撞和外观、实际和建议。成功命令也可能包含此提示 |
| 画面看似压扁 | 按[选材](ASSETS.md)核对原始与装配比例、轴向及绑定，再看正侧斜图、投影、画布和裁切。不要用拉长模型抵消视角 |
| 无失败但作品不对 | 运行 `node tools/level.mjs diagnose my-game@1 --review`，按[证据](TESTING.md#风险复核)检查过期、缺失、未归属和首错 |
| E_BUDGET | 核对项目预算，复用或精简模型，收敛场景范围。需要提高上限时先征得用户同意 |
| E_COMPOSE、E_HASH、E_MISSING | 检查素材 ID、引用和布局。数据修改后先重新 `compose`，或直接 `cover`。不要修改派生清单 |
| E_STALE、预览刷新失败 | 新布局尚未组合或证据过期。重新组合后刷新网页，完整重跑 `cover`、`check` |
| E_LAYOUT、E_FONT、E_BROWSER | 检查四尺寸观测、字体和实际页面错误。画面没有加载完成时不能用空截图交付 |
| E_REPLAY、E_REPORT | 执行 `diagnose`，核对首次失败用例的期望、实收事件和状态。跨尺寸点偏时优先使用对象或世界坐标 |
| E_BROWSER_MISSING、图形不可用 | 读 `environment` 的 `firstFailure`，静态完整时走[移交](TRANSFER.md)，保留未绘制、未验收的说明 |
| E_PLAN_CHANGED | 指定原计划及对应摘要继续，或另立新计划、新目录和可信摘要。不得替换旧记录 |
| E_EXISTS | 保留已有输出。使用 `revise` 建新版本，或把旧导出完整备份到别处 |

答复用户时区分工具故障和玩法缺口，提供失败命令、修订、环境、首个差异及[可行替代](LIMITATIONS.md)。
