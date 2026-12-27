# AI 作者交付体系完善专项 · 拟提交清单

对应 [rc.30 工程验收](author-delivery-acceptance.md) 与 [证据索引](author-delivery-evidence.json)。主线基线为 `c667e3bb3f9c3ff2236c03a53f73e61a9647cb7b`。以下为中文提交标题和备注建议，尚未暂存、提交或推送。

按依赖顺序共 **11 组、67 个文件**，新增 35 个，修改 32 个。每个路径只出现一次，以主线工作树根目录为准。A 表示拟新增，M 表示修改。前 63 个文件在候选封存时已经登记，另有 4 份验收输出。

| 组 | 建议提交标题 | 文件 | A | M |
|---|---|---:|---:|---:|
| 01 | 明确 AI 作者交付范围、验收条件和六批责任 | 8 | 3 | 5 |
| 02 | 登记作者交付候选的双轨验证身份与封存检查 | 6 | 1 | 5 |
| 03 | 让作者从自然语言查询找到取景、转镜与配置边界 | 3 | 1 | 2 |
| 04 | 修正触摸目标恰为 44 像素时的舍入误报 | 2 | 1 | 1 |
| 05 | 为显式修订提供分项复核并拒用错配的失败附件 | 9 | 5 | 4 |
| 06 | 重写首次使用、能力查询和设计选型说明 | 7 | 0 | 7 |
| 07 | 补齐选材、交互、取证、移交与单关交付指引 | 8 | 0 | 8 |
| 08 | 建立独立预封的作者协议与静态移交回归工具 | 13 | 13 | 0 |
| 09 | 用实际 ZIP 验证公开指引和三种取景的玩家交付 | 3 | 3 | 0 |
| 10 | 覆盖跨环境续验、批量上限与父版返修保护 | 3 | 3 | 0 |
| 11 | 登记独立试用准备、工程验收和后续复核条件 | 5 | 5 | 0 |

## 提交前复核

- 先重算候选输入差异。保留第 1–10 组与第 11 组准备记录中封存的原始文件。只有第 11 组四份结果文件在封存之后新增。
- 确认提交时按明确路径分组，逐次检查待提交内容。首次提交后工程候选仍标记原基础版本与未提交状态。已提交身份要在新的干净目录重新构建验证，不能改写原工程收据。
- 不纳入 ZIP、私有题面与期望、运行日志、测试图像、失败副本、缓存、审批库、玩家作品和历史工作树。任何远程推送、打标签或公布发行均另待授权。

## 01　明确 AI 作者交付范围、验收条件和六批责任

同步产品、项目验收、排期、团队与 R12 的口径。将单修订工程复演、独立试用、正式无答案制关分开，登记 11 项需求和 32 项验收。

```text
M  01-产品需求.md
M  02-验收标准.md
M  05-后续工作任务计划.md
M  06-游戏开发团队.md
M  21-R12工坊发行与AI生产可靠性专项.md
A  28-AI作者交付体系评审与需求规格.md
A  29-AI作者交付体系验收标准.md
A  30-AI作者交付体系技术方案与开发计划.md
```

## 02　登记作者交付候选的双轨验证身份与封存检查

沿用已有用例、计时与供电要求。新增 v6 工程注册、收据核对和篡改回归，区分 CT 自带结果与尚缺的 RT 独立关联。

```text
M  reports/dual-qa/README.md
M  reports/dual-qa/rt-README.md
A  reports/dual-qa/rt-data-v6/plan.json
M  reports/dual-qa/rt-registration.mjs
M  reports/dual-qa/rt-registration.test.mjs
M  reports/dual-qa/rt-seal.mjs
```

## 03　让作者从自然语言查询找到取景、转镜与配置边界

分开已装配项、相关能力和场景字段。保留精确 ID、授权、冲突、旧设计单与受控通道权限，补齐预设误填路径、同义表达及零命中的下一步。

```text
M  workshop/contracts/author-guide.ts
M  workshop/contracts/author.ts
A  workshop/contracts/author-discovery.test.mjs
```

## 04　修正触摸目标恰为 44 像素时的舍入误报

按屏幕端点的浮点精度比较短边。保留 44 CSS px 的阈值和原投影值，补四视口、宽高两个方向、六档尺寸的 48 组对照。

```text
M  workshop/tools/layout-inspect.ts
A  workshop/tools/layout-inspect.test.ts
```

## 05　为显式修订提供分项复核并拒用错配的失败附件

新增 `diagnose --review`。分别复核数据、取景、布局、美术、画面、输入和导出边界。归并有依据的重复风险，核对旧记录的设备、首败与实收，识别文件损坏和版本漂移，保留原 `diagnose` 接口及首败。拒用同局事后补帧、修订冲突和丢失的首败见证。校验预算用量的嵌套身份，补足否定条件中的规则参考点。

```text
M  workshop/author/tools/level.mjs
M  workshop/tools/author-kit.ts
M  workshop/tools/author-diagnosis.ts
M  workshop/tools/framing-coverage.ts
A  workshop/tools/author-review.ts
A  workshop/tools/author-review-evidence.ts
A  workshop/tools/author-review-input.ts
A  workshop/tools/author-review-visual.ts
A  workshop/tools/author-review.test.ts
```

## 06　重写首次使用、能力查询和设计选型说明

从 README 和 AGENTS 引导本机、无图形与接手三条路径。明确版本核对、写区、场景选择、预设、真实引用、停止条件和能力缺口。将浏览器截图与真机记录区分。

```text
M  workshop/author/AGENTS.md.template
M  workshop/author/README.md
M  workshop/author/docs/QUICKSTART.md
M  workshop/author/docs/CAPABILITIES.md
M  workshop/author/docs/LEVEL-DESIGN.md
M  workshop/author/docs/LEVEL-FORMAT.md
M  workshop/author/docs/LIMITATIONS.md
```

## 07　补齐选材、交互、取证、移交与单关交付指引

区分灰盒、样板和正式实例，说明四屏、六视图、双端实收、首败返修、静态移交与批验续跑。界定独立 HTML 和纯试玩站的实际可见范围。导出核对最近一次自检，后续失败或中断不能沿用旧通过记录。

```text
M  workshop/author/docs/ASSETS.md
M  workshop/author/docs/VISUAL-QUALITY.md
M  workshop/author/docs/LAYOUT.md
M  workshop/author/docs/INTERACTION.md
M  workshop/author/docs/TESTING.md
M  workshop/author/docs/TROUBLESHOOTING.md
M  workshop/author/docs/TRANSFER.md
M  workshop/author/docs/EXPORT.md
```

## 08　建立独立预封的作者协议与静态移交回归工具

分层复核检索、设计、几何、证据和移交。保存首次分母及不一致项，另用封存的旧版兼容依据独立复算，不覆盖原始输出。预封词库、题面和期望原件留于受限区。

```text
A  workshop/experiments/author-admission/README.md
A  workshop/experiments/author-admission/audit.py
A  workshop/experiments/author-admission/baseline.py
A  workshop/experiments/author-admission/catalog.py
A  workshop/experiments/author-admission/design.py
A  workshop/experiments/author-admission/evidence.py
A  workshop/experiments/author-admission/functions.mjs
A  workshop/experiments/author-admission/geometry.py
A  workshop/experiments/author-admission/reconcile.py
A  workshop/experiments/author-admission/review.py
A  workshop/experiments/author-admission/run.py
A  workshop/experiments/author-admission/selftest.py
A  workshop/experiments/author-admission/transfer.py
```

## 09　用实际 ZIP 验证公开指引和三种取景的玩家交付

检查 15 份手册、相对链接、示例、空包和污染反例。对新旧取景做四屏、双输入与三类实物复开，逐条核对原始证据和访问边界。

```text
A  workshop/experiments/author-docs.mjs
A  workshop/experiments/author-docs.test.mjs
A  workshop/experiments/author-framing.mjs
```

## 10　覆盖跨环境续验、批量上限与父版返修保护

复用既有技术夹具，在 Ubuntu 静态封装后由 Windows 复核。对 256 个唯一修订和 1 MiB 临界计划核对精确拒绝。以明确的单字段错误注入验证旧记录、父版和决定的字节保护。

```text
A  workshop/experiments/author-cross.mjs
A  workshop/experiments/author-batch.mjs
A  workshop/experiments/author-repair.mjs
```

## 11　登记独立试用准备、工程验收和后续复核条件

记录内部复演范围、原始差异、整改验证、实物指纹、未执行项目、独立复审及分组建议。保留授权门槛，不把候选当作正式发行。

```text
A  reports/author-trial-preparation.md
A  reports/author-delivery-visual.md
A  reports/author-delivery-evidence.json
A  reports/author-delivery-acceptance.md
A  reports/author-delivery-commits.md
```
