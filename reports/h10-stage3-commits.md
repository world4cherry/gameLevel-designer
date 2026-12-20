# R10 / R11 联合开发至 3.7 · 分组提交清单

**待负责人确认**　基线 `main` · `26e21c9218592542bcb7ea6523baeca90789ee40`

建议按顺序提交 12 组，共 79 个路径，36 个修改、43 个新增。清单自身放在第 12 组。每个文件只列一次，以仓库根为准。标题用作提交首行，下面的中文备注用作提交正文。

[第三批验收报告](h10-stage3.md) · [证据登记](h10-stage3.json) · [只读交件快照](h10-inbox.html) · [联合计划](../16-R10与R11联合开发计划.md)

| 组别 | 提交标题 | 修改 | 新增 | 合计 |
|---|---|---:|---:|---:|
| 01 | `docs(r10): 登记 26e21c9 干净重建、首轮失败与联合评审` | 0 | 3 | 3 |
| 02 | `fix(preview): 避免浏览器拒绝系统分配的临时端口` | 14 | 1 | 15 |
| 03 | `fix(replay): 修正动态触摸取点并保留首错与实收证据` | 4 | 4 | 8 |
| 04 | `feat(author): 增加中文能力检索、组合检查与设计单预审` | 2 | 3 | 5 |
| 05 | `feat(handoff): 建立任务签发、父修订校验与交件登记协议` | 0 | 4 | 4 |
| 06 | `fix(isolation): 核对作者会话挂载、发包摘要与父子进程权限` | 2 | 2 | 4 |
| 07 | `feat(kit): 支持按任务发包、新建返修与失败后重新取证` | 4 | 7 | 11 |
| 08 | `feat(workbench): 增加交件复核、幂等接收与只读清单` | 0 | 3 | 3 |
| 09 | `feat(metering): 复算合集预算并记录返修、介入和成本` | 1 | 5 | 6 |
| 10 | `test(handoff): 演练两类样例新建、返修与跨目录接收` | 1 | 4 | 5 |
| 11 | `docs(qa): 登记第三批回归、独立复审和四份交件快照` | 0 | 3 | 3 |
| 12 | `docs(plan): 更新 R10 与 R11 规格、验收标准及第三批交付范围` | 8 | 4 | 12 |
| 合计 | 12 组 | 36 | 43 | 79 |

## 分组依据

- 第 01 组保留上轮正式提交的原始复测及联合评审，区分当时的评审意见与第三批完成后的结论。
- 第 02 组先提供通用端口检查。两个同时涉及业务逻辑的调用方 `replay.ts` 与 `kit.ts` 分别随第 03、07 组整文件提交。第 07 组同时提交打包器、启动器和作者命令，避免公开包遗漏运行文件。
- 第 04–09 组将各模块及其测试一起交付。第 10 组串联演练。第 11 组归档工程结果，第 12 组同步项目入口、规格及后续范围。
- 末版证据覆盖完整候选。60 个工坊文件按 `phase.workshopChanges` 核对，另有 1 份取证后补充的源码导航 `workshop/tools/AUTHOR.md`。该导航不随作者包分发。各提交的中间状态未逐组执行全面回归。

## 文件及中文备注

### 01 · `docs(r10): 登记 26e21c9 干净重建、首轮失败与联合评审`

保留第一批 186/187、当前三关整套复测 41/41 和专项 89/90 的原始口径。归档第二批交接和自主制关评审，供后续整改追溯。

- 新增 `reports/r10-clean-26e21c9.md`
- 新增 `reports/r10-clean-26e21c9.json`
- 新增 `reports/r10-r11-review.md`

### 02 · `fix(preview): 避免浏览器拒绝系统分配的临时端口`

动态端口在首次导航前完成检查和必要的重新绑定。保留监听地址与显式端口，限制冲突重试次数，同步更新预览、发布、工作台及测试入口。

- 修改 `workshop/tools/serve.mjs`
- 新增 `workshop/tools/browser-port.test.ts`
- 修改 `workshop/tools/publish.ts`
- 修改 `workshop/tools/basics.mjs`
- 修改 `workshop/tools/covers.mjs`
- 修改 `workshop/tools/desk-drag.mjs`
- 修改 `workshop/tools/interaction.mjs`
- 修改 `workshop/tools/oblique.mjs`
- 修改 `workshop/tools/observe-check.mjs`
- 修改 `workshop/tools/restart.mjs`
- 修改 `workshop/tools/site-check.mjs`
- 修改 `workshop/tools/view-review.mjs`
- 修改 `workshop/experiments/r10-browser.mjs`
- 修改 `workshop/experiments/r10-input.mjs`
- 修改 `workshop/workbench/share/host.ts`

### 03 · `fix(replay): 修正动态触摸取点并保留首错与实收证据`

识别重复绘制、双步和渲染延迟。没有可靠窗口时停止派发旧坐标，保留首错及后续绘制覆盖情况。补充时序实验和严格偏移测试，接入第 02 组的端口检查。

- 修改 `workshop/tools/replay.ts`
- 修改 `workshop/tools/replay-browser.ts`
- 修改 `workshop/tools/replay-browser.test.ts`
- 新增 `workshop/tools/replay-cadence.test.ts`
- 新增 `workshop/tools/replay-failure.ts`
- 新增 `workshop/tools/replay-failure.test.ts`
- 修改 `workshop/tools/REPLAY.md`
- 新增 `workshop/experiments/r08-cadence.mjs`

### 04 · `feat(author): 增加中文能力检索、组合检查与设计单预审`

根据实际装配、版本、参数和约束解释查询结果。区分素材与玩法能力、纯数据方案与基座扩展，补充中文查询、空结果、组合限制及设计单测试。

- 修改 `workshop/contracts/author.ts`
- 新增 `workshop/contracts/author-guide.ts`
- 新增 `workshop/contracts/author-guide.test.ts`
- 新增 `workshop/contracts/AUTHOR.md`
- 修改 `workshop/contracts/README.md`

### 05 · `feat(handoff): 建立任务签发、父修订校验与交件登记协议`

定义 H10 任务和提案 v2，校验授权、版本、基座、父交付与文件差异。提供签发、核对、撤销和技术拒收命令及相应协议测试。

- 新增 `workshop/tools/handoff.ts`
- 新增 `workshop/tools/handoff-register.ts`
- 新增 `workshop/tools/handoff-cli.ts`
- 新增 `workshop/tools/handoff.test.ts`

### 06 · `fix(isolation): 核对作者会话挂载、发包摘要与父子进程权限`

启动前核对路径、只读包和独立写区，拒绝硬链接及越界材料。记录父子进程验证结果，明确工具会话能够证明的权限范围。

- 修改 `workshop/tools/isolated-author.sh`
- 新增 `workshop/tools/kit-session.mjs`
- 修改 `workshop/tools/permission-check.mjs`
- 新增 `workshop/experiments/h10-boundary.sh`

### 07 · `feat(kit): 支持按任务发包、新建返修与失败后重新取证`

将打包、启动和作者命令一起更新，保留 E03 样例通道。支持空白初始化、授权父版导入、完整自检和派生文件刷新，刷新失败时恢复原件。草稿预览接入第 02 组的端口检查。

- 修改 `workshop/tools/kit-pack.mjs`
- 修改 `workshop/tools/kit-launch.mjs`
- 新增 `workshop/tools/kit-boundary.mjs`
- 新增 `workshop/tools/kit-boundary.test.ts`
- 修改 `workshop/tools/kit.ts`
- 新增 `workshop/tools/kit-task.ts`
- 新增 `workshop/tools/kit-task.test.ts`
- 新增 `workshop/tools/kit-refresh.ts`
- 新增 `workshop/tools/TASK-DELIVERY.md`
- 修改 `workshop/tools/DELIVERY.md`
- 新增 `workshop/tools/AUTHOR.md`

### 08 · `feat(workbench): 增加交件复核、幂等接收与只读清单`

从独立目录核对实际发包、父链、文件、输入轨迹和最新全检。相同交件重导返回原凭据，错误交件记录异常，受理成功仅进入待集成。

- 新增 `workshop/workbench/catalog/handoff.ts`
- 新增 `workshop/workbench/handoff.ts`
- 新增 `workshop/workbench/handoff.test.ts`

### 09 · `feat(metering): 复算合集预算并记录返修、介入和成本`

按批准成员复算安装量、单关及合集字节，跨关资源按摘要去重。按版本和事件统计首次自检、返修耗时及人工介入，保留未知费用和计量依据。

- 新增 `workshop/tools/batch-budget.ts`
- 新增 `workshop/tools/batch-budget.test.ts`
- 修改 `workshop/tools/ledger.ts`
- 新增 `workshop/tools/ledger-batch.test.ts`
- 新增 `workshop/tools/ledger-example.json`
- 新增 `workshop/tools/BATCH-METERING.md`

### 10 · `test(handoff): 演练两类样例新建、返修与跨目录接收`

串联签发、隔离自检、故意失败、刷新、错父拒收和重复导入。补齐集成者手册、交接合同和旧版入口，限定在已有样例的隔离副本中执行。

- 新增 `workshop/experiments/h10-flow.mjs`
- 新增 `workshop/experiments/h10-author.sh`
- 新增 `workshop/tools/HANDOFF.md`
- 新增 `workshop/H10.md`
- 修改 `workshop/R10.md`

### 11 · `docs(qa): 登记第三批回归、独立复审和四份交件快照`

分别登记四份候选与六轮触摸验证，保留首败、整改和受控验证条件。收录末版 187/187、触摸 90/90、独立复算 41/41 和四份待集成交件的只读快照。

- 新增 `reports/h10-stage3.md`
- 新增 `reports/h10-stage3.json`
- 新增 `reports/h10-inbox.html`

### 12 · `docs(plan): 更新 R10 与 R11 规格、验收标准及第三批交付范围`

同步需求、验收、团队分工和修订 17 的任务计划，标明授权截至 3.7。列明第四批待确认事项，保留 M0 收尾、P01 冻结及新关卡制作的暂停安排。

- 修改 `01-产品需求.md`
- 修改 `02-验收标准.md`
- 修改 `05-后续工作任务计划.md`
- 修改 `06-游戏开发团队.md`
- 修改 `11-R10游戏生产复用能力需求规格.md`
- 修改 `12-R10游戏生产复用能力验收标准.md`
- 修改 `13-R10游戏生产复用能力开发计划.md`
- 新增 `14-R10正式生产交接需求与验收.md`
- 新增 `15-R11AI自主制关需求与验收.md`
- 新增 `16-R10与R11联合开发计划.md`
- 修改 `README.md`
- 新增 `reports/h10-stage3-commits.md`

## 排除范围与复审提醒

- 排除 `reports/AI互动游戏工坊-项目进度与AI制关能力评估-团队确认稿.md`、同名 DOCX 及 `reports/ai-author-review-20261220/` 下的两张配图。
- 排除 `workshop/experiments/christmas/` 与 `workshop/experiments/christmas3d/` 的全部文件。两组独立实验保持原状。
- 不纳入 `.cache/`、本地构建、完整回放、QA 私有材料、演练登记库和真实决定。提交时逐组按明确路径复核，禁止整目录收录其他工作。
- 受理快照共 435 个文件。两次错父版预检另留两份暂存副本，问题记录尚未关联暂存路径。后续建议补关联和归档规则，保留现有证据。此项不阻断受控工程交付。
- 提交和推送分别按负责人授权执行。末版记录对应带待审改动的工程候选，正式提交后需按新提交号另做干净环境取证。
