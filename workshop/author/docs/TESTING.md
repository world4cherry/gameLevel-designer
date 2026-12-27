# 关卡自测

在根目录运行命令，以下用 `my-game@1` 表示作品及修订。终端标准输出通常为 JSON，标准错误会提示记录目录。检查退出码，非零时暂停后续步骤并保留记录。

| 命令参数（接在 `node tools/level.mjs` 后） | 检查目标 |
|---|---|
| `environment [--static]` | 检查可执行条件。完整模式查看 `stages`、`firstFailure`、`staticReady` 和 `graphicsReady` |
| `doctor` | 核对固定文件、素材、磁盘和真实浏览器。加 `--static` 只做静态预检 |
| `draft my-game@1` | 数据、解法、反例、引用、素材与预算。有模型时先 `compose` |
| `layout my-game@1` | 对照初态和可选布局计划，检查尺寸、潜在重叠和通道。建议不会自动改写 |
| `preview my-game@1` | 试玩当前修订，验证任务可读、输入反馈、保持打断、恢复、暂停和重置 |
| `cover my-game@1` | 重新组合并用两个播放器采集真实画面、碰撞叠图、初稳态和请求清单。即使只改解法也应重跑 |
| `check my-game@1` | 按实际输入回放鼠标和触摸的作者用例与通关解法，生成本次自检提案 |
| `verified my-game@1` | 复算最近检查的文件、采集和回放记录，不能增加实跑局数 |
| `usage my-game@1` | 完成采集后核对安装和作品字节量 |
| `diagnose my-game@1` | 查阅失败记录并定位输入、场景、判据、预算或环境问题 |
| `inputs my-game@1` | 初始两视口取点预检和待实测项，不能替代实际命中 |
| `diagnose my-game@1 --review` | 读取本修订的失败、复核提示、资料缺失与过期。需要显式修订号 |
| `visual / views / review-art` | 按[阶段要求](VISUAL-QUALITY.md)检查外形、支承、结构和实际操作，保留人工停点 |

## 应查看的文件

在 `projects/my-game/` 中查找。

- `selfcheck/<尝试号>/command.json` 与 `result.json` 记录动作和结果。采集成功后，`selfcheck/my-game@1.capture.json` 指向有效尝试。
- 同次采集的 `layout-尺寸.png`、`overlay-尺寸.png`、`inspection-尺寸.json` 分别为正式画面、碰撞叠图和检查记录。在 390×844、1280×720、360×800、430×932 核查标题、遮挡、重叠、操作空间、按钮及进度显示。不同播放器的动态图像可能不同帧。
- `check` 的 `proposal.json` 给出作品、种子和 `selfcheck.path`。打开对应的 `evidence/replay-…/summary.json` 与逐局截图、输入和物理帧。参考[交互指南](INTERACTION.md)检查时序。

每端都应有全部作者用例和一次正解。至少一条作者用例期望零结算，正解应真实通关。反例应覆盖相近动作或错误顺序。超时、点空或缺少记录不能证明玩法正确。正反例只覆盖你写出的路径，仍需亲自检查捷径、理解成本和趣味。模拟触摸不等于真机验证。

## 风险复核

已执行的命令退出 0，表示该命令完成。仍要读返回内容。保留没有选项的 `diagnose` 查看历史失败。以下命令用明确的修订号聚合当前风险，不修改关卡、导出或审批。报告写入本次尝试的 `review.json`。

```sh
node tools/level.mjs diagnose my-game@1 --review
```

1. 核对 `key` 和 `review.identity`。查看 `failures` 的首败与尝试。进程中断且缺少退出记录时，复核中的 `evidence` 指向留存的 `command.json`。损坏记录 `unreadable` 与不可归属记录 `unattributed` 单列，不能拿来给当前修订计分。报告与轨迹的设备、用例、首败或实收不一致时，保留命令失败，先核对同一次尝试的原件。缺少已登记的首败文件时，不可用后续帧或另一端记录替代。旧记录只能比对实际保留的字段。失败为空也要继续检查。
2. 对照 `review.sections` 的 `data / framing / layout / visual / graphics / input / export`。先看明确阻断，再读待复核、缺测、过期和不适用原因。`current` 只针对这一项的依据。`export` 显示 `unknown` 表示本报告不读取项目目录外的成品。已有导出请直接复开，不要覆盖。报告可以在有风险或尚未采集时正常生成。
3. 按 `review.findings` 定位对象、动作、阶段和证据来源。`review.next` 给出待做工作。源布局与计划建议分开。`draft` 和 `inputs` 重复引用同一几何线索不会增加实测次数。原始风险可从 `inputs` 的 `framing.coverage.outside` 和 `layout` 的 `framing-outside` 复核。
4. 查看四份 `inspection-*.json` 的 `observation.framing` 和 `report.issues`。图像完整但 `imageBinding` 为 `legacy-no-image-digest` 表示旧取景没有把采图摘要写入标记，仍须对照原件核对来源和图片角色。有风险先判断是否影响必要操作，不能仅凭边界超出认定画面已裁切。检查 `case-N.frames.json` 的 `diagnosis.gestures`、`firstError` 和观察窗口。图像、输入、物理轨迹和玩家反馈分别留证。
5. 环境失败先恢复依赖，数据错误改作者源，体验退回改设计并复测，固定工具或能力缺口交维护者。不要编辑失败原件。已执行的 `verified` 和导出时的再次复算不能重复计为通关。

## 返修

执行 `diagnose`，定位首个差异。修正作者文件，必要时调整难度，重新 `cover`、`check` 并查看新图。已交付版本先 `revise`。工具包自身的 `npm test` 在独立临时项目执行静态和负向检查，不代表当前关卡已经过关。
