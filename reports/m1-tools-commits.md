# M1 R07/R08 分提交清单

起点 `28db1af`，共 7 个拟提交、39 个文件。待负责人确认。按下列顺序提交，文档索引在第七项补齐。详见[验收报告](m1-tools.md)。

## 1. docs(m1) 明确 R07/R08 需求、验收口径与前三批分工

明确正式候选、历史、样例和实验场的范围，保留 M0 暂缓与负责人确认点。

- `01-产品需求.md`
- `02-验收标准.md`
- `05-后续工作任务计划.md`
- `06-游戏开发团队.md`

## 2. fix(player) 恢复固定镜头旧版拖动平面并补齐三关边界测试

固定镜头运动学拖动沿原平面计算，保护新版可旋转视角。用首版与 V4 数据副本验证角度、回轨、目标失效与命中。

- `workshop/player/input.ts`
- `workshop/player/orbit.test.ts`
- `workshop/player/player.test.ts`
- `workshop/experiments/m1-levels.test.ts`

## 3. feat(observe) 提供只读诊断、分段取帧和正式包隔离检查

补充条件未达成原因、实测、目标、资源与帧间隔。通过正式和观测双包实测暂停、单步与恢复。

- `workshop/player/main.ts`
- `workshop/player/diagnostics.ts`
- `workshop/player/diagnostics.test.ts`
- `workshop/tools/observe-check.mjs`
- `workshop/tools/interaction.mjs`

## 4. feat(production) 增加外置副本初始化、关联校验、比较和恢复

使用明确的修订清单，核对配置、作者脚本、资源和模型，禁止覆盖受保护的原件。

- `workshop/tools/production.ts`
- `workshop/tools/production.test.ts`
- `workshop/tools/suites.json`

## 5. feat(replay) 按版本执行双输入回归并复核逐局证据

固定反例集合，校验种子、内容、输入模式、轨迹和截图。减少重复传输，校正立即推动的采样节奏，等待静止目标落稳并预测移动目标，严格核对按下时偏移。

- `workshop/tools/replay-core.ts`
- `workshop/tools/replay-browser.ts`
- `workshop/tools/replay.test.ts`
- `workshop/tools/replay.ts`
- `workshop/tools/candidate-cases.json`
- `workshop/tools/runs.ts`
- `workshop/tools/runs.test.ts`

## 6. feat(workshop) 统一生产命令并提供独立操作包与静态站点

接入预览、截图、回归、报告和打包。裁剪预览导航，按运行依赖构建站点并核验跳转。修复打包后作者入口重复执行，提供操作手册。

- `workshop/contracts/author.ts`
- `workshop/package.json`
- `workshop/tools/workshop.ts`
- `workshop/tools/serve.mjs`
- `workshop/tools/publish.ts`
- `workshop/tools/publish.test.ts`
- `workshop/tools/site-check.mjs`
- `workshop/tools/operator-kit.mjs`
- `workshop/tools/OPERATOR.md`
- `workshop/tools/REPLAY.md`

## 7. docs(qa) 归档 M1 工具专项验收、复审和分提交清单

汇总执行版本、命令、实际数据、首次失败、复测与设备缺口。原始录像、输入轨迹和私有断言不随提交分发。

- `README.md`
- `workshop/README.md`
- `reports/README.md`
- `reports/m1-tools.md`
- `reports/m1-tools.json`
- `reports/m1-tools-commits.md`

不纳入临时检出、操作包、浏览器原始证据、构建目录、QA 封存件和任何关卡文件。
