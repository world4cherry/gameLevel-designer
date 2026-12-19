# R09 与三关第 6 修订 · 拟提交清单

基线 `474cb9a`，分支 `main`。共 9 组、73 个文件，其中新增 58 个，修改 15 个。所有路径相对仓库根目录。以下标题和正文为拟用的中文提交说明，提交顺序按模块依赖安排。当前未暂存、未提交、未推送。

**验收范围**　四套回归 187/187，当前候选独立复算 41/41。按原标准 A09 通过 19/20 项。A09.5a 手机实测符合预期，负责人不便提供截图，已在[验收报告](r09-workbench.md)备注。演练决定仅用于核对工作台流程。

**提交边界**　仅纳入下列文件。本地测试原件、个人签收记录、导出 JSON、临时二维码、局域网地址、构建输出与缓存均排除。下列分组依据工作区核对，测试结果来自完整集成版本。

| 顺序 | 模块 | 新增 | 修改 | 合计 |
|---:|---|---:|---:|---:|
| 1 | 调整快速点按移动目标的落点预测 | 0 | 1 | 1 |
| 2 | 三关第 6 修订升为正式验收候选 | 21 | 4 | 25 |
| 3 | 配置独立构建、共享类型和试玩窗口通信 | 3 | 4 | 7 |
| 4 | 归档运行版本并复核作者与独立证据 | 7 | 0 | 7 |
| 5 | 接入实时物理检查和条件诊断 | 6 | 1 | 7 |
| 6 | 管理验收批次、意见、归档回看和独立分享 | 6 | 0 | 6 |
| 7 | 实现中文选关、试玩、报告与验收界面 | 7 | 0 | 7 |
| 8 | 增加端到端回归、Windows 入口和操作手册 | 3 | 1 | 4 |
| 9 | 同步需求、计划和第 6 修订验收结论 | 5 | 4 | 9 |
| 合计 | 全部 | 58 | 15 | 73 |

## 1. fix(replay): 调整快速点按移动目标的落点预测

按目标最近的可见轨迹估算快速点按位置，普通点按预测位移最多 8 个屏幕像素。首击偏移仍按输入时坐标精确核对。保留玩家端速度、命中范围和判定规则。

- `workshop/tools/replay-browser.ts`

## 2. feat(levels): 三关第 6 修订升为正式验收候选

登记书本自由排齐与笔筒入孔、十步调车、末只苍蝇加速三关的第 6 修订。每关附配置、美术、布局、封面、资源清单、标准解和反例。切换默认套件，保留第 1–4 修订历史，更新反例完整性测试和操作手册。

- `production/levels/L01/6/level.json`
- `production/levels/L01/6/art.json`
- `production/levels/L01/6/layout.json`
- `production/levels/L01/6/preview.webp`
- `production/levels/L01/6/solution.json`
- `production/levels/L01/6/acceptance.json`
- `production/levels/L01/6/resources.json`
- `production/levels/L02/6/level.json`
- `production/levels/L02/6/art.json`
- `production/levels/L02/6/layout.json`
- `production/levels/L02/6/preview.webp`
- `production/levels/L02/6/solution.json`
- `production/levels/L02/6/acceptance.json`
- `production/levels/L02/6/resources.json`
- `production/levels/L03/6/level.json`
- `production/levels/L03/6/art.json`
- `production/levels/L03/6/layout.json`
- `production/levels/L03/6/preview.webp`
- `production/levels/L03/6/solution.json`
- `production/levels/L03/6/acceptance.json`
- `production/levels/L03/6/resources.json`
- `workshop/tools/suites.json`
- `workshop/tools/candidate-cases.json`
- `workshop/tools/runs.test.ts`
- `workshop/tools/OPERATOR.md`

## 3. build(workbench): 配置独立构建、共享类型和试玩窗口通信

锁定 React、图标和类型依赖，配置工作台独立构建及共享数据类型。提前纳入诊断面板和界面共用的试玩窗口读取、视口计算、请求封装及测试。

- `workshop/.gitignore`
- `workshop/package.json`
- `workshop/package-lock.json`
- `workshop/tsconfig.json`
- `workshop/workbench/shared/types.ts`
- `workshop/workbench/ui/runtime.test.ts`
- `workshop/workbench/ui/runtime.ts`

## 4. feat(catalog): 归档运行版本并复核作者与独立证据

按生产清单区分候选、历史、样例和外置体验稿，阻止跨组导航和同版替换。按实际发布文件生成归档，复核报告范围、身份、原始证据与首败。

- `workshop/workbench/catalog/README.md`
- `workshop/workbench/catalog/audit.ts`
- `workshop/workbench/catalog/audit.test.ts`
- `workshop/workbench/catalog/index.ts`
- `workshop/workbench/catalog/index.test.ts`
- `workshop/workbench/catalog/manifest.ts`
- `workshop/workbench/catalog/snapshot.ts`

## 5. feat(inspect): 接入实时物理检查和条件诊断

为观测构建增加最近一帧读取。支持物体、碰撞体和检测区叠加、规则树、暂停单步及失联保护，玩家构建继续隔离诊断功能。

- `workshop/player/main.ts`
- `workshop/workbench/inspect/Inspector.tsx`
- `workshop/workbench/inspect/browser.mjs`
- `workshop/workbench/inspect/inspect.css`
- `workshop/workbench/inspect/monitor.ts`
- `workshop/workbench/inspect/monitor.test.ts`
- `workshop/workbench/inspect/overlay.ts`

## 6. feat(review): 管理验收批次、意见、归档回看和独立分享

按内容和播放器身份保存送验批次、退回、签收与回执。升级后默认选中第 6 修订，历史决定只读。分离演练库、正式库及局域网纯试玩站。

- `workshop/workbench/server.ts`
- `workshop/workbench/start.ts`
- `workshop/workbench/share/archive.ts`
- `workshop/workbench/share/host.ts`
- `workshop/workbench/records/store.ts`
- `workshop/workbench/records/store.test.ts`

## 7. feat(workbench): 实现中文选关、试玩、报告与验收界面

实现四档视口、版本对照、报告查看、退回、演练签收、正式验收表单与记录导出。修正切关后的过期链接提示、小屏遮挡和旧页面提交。

- `workshop/workbench/ui/common.tsx`
- `workshop/workbench/ui/decision.tsx`
- `workshop/workbench/ui/details.test.tsx`
- `workshop/workbench/ui/evidence.tsx`
- `workshop/workbench/ui/index.html`
- `workshop/workbench/ui/main.tsx`
- `workshop/workbench/ui/style.css`

## 8. test(workbench): 增加端到端回归、Windows 入口和操作手册

加入 Windows 启动入口和运行说明，核对旧实例版本。覆盖第 4 → 6 修订切换、延迟剪贴板、双输入、20 轮稳定性、归档回看与分享隔离。

- `workshop/R09.cmd`
- `workshop/workbench/browser.mjs`
- `workshop/workbench/README.md`
- `README.md`

## 9. docs(r09): 同步需求、计划和第 6 修订验收结论

同步产品需求、验收标准、团队职责和任务计划。归档 187 局回归、41 局独立复算及真人演练。按负责人要求备注 A09.5a 真机验证符合预期、手机画面未留存，保留原标准下 19/20 的结论。

- `01-产品需求.md`
- `02-验收标准.md`
- `05-后续工作任务计划.md`
- `06-游戏开发团队.md`
- `08-R09游戏验收工作台需求规格.md`
- `09-R09游戏验收工作台验收标准.md`
- `10-R09游戏验收工作台开发计划.md`
- `reports/r09-workbench.md`
- `reports/r09-commits.md`
