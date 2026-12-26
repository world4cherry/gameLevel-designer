# 主线整合提交清单

基于 `06b631f`。待负责人确认，尚未暂存。按下列顺序完整提交文件，各路径仅列一次。所有路径均相对主线根目录。

原 44 项、封存前新增的 9 个受改路径及 3 份结果文档共 56 项。前轮清单中的行号不再适用。提交后需另行干净重建及重新登记；当前验收不授予正式发行或签收。

## 1　文档｜统一 44 项整合范围、接电验收门槛和后续任务（4）

更新主线基线、历史适用范围及暂缓项，保留原设备与窗口标准。

- `01-产品需求.md`
- `02-验收标准.md`
- `05-后续工作任务计划.md`
- `21-R12工坊发行与AI生产可靠性专项.md`

## 2　选材｜同步 Cozy 选择结果并检查重建一致性（2）

增加选材匹配说明和确定性重建断言，不替换作品素材。

- `art-review/catalog/choose.test.mjs`
- `art-review/catalog/selected.json`

## 3　基础验收｜登记 M0 历史替代、六版样板及设备复算工具（6）

封存原 13 项替代与六版确认，保留真机试采和会签边界。

- `reports/c03-ed3aaba.md`
- `reports/m0-device-prep.md`
- `reports/m0-ed3aaba.md`
- `reports/m0-replacement.md`
- `workshop/experiments/m0_performance.py`
- `workshop/experiments/test_m0_performance.py`

## 4　云端准入｜交接无题目环境探测和离线复核工具（4）

仅提交静态工具及历史说明，不包含受试会话、云端身份或试题。

- `reports/r11-readmission-ed3aaba.md`
- `workshop/experiments/R11-CLOUD.md`
- `workshop/experiments/check-r11-cloud.py`
- `workshop/experiments/r11-cloud-probe.mjs`

## 5　播放器｜区分轨道受阻与到界，修复触屏重开（7）

输入、提示、撤销与重开共用 main.ts，整组提交以保持依赖完整。

- `workshop/player/restart.test.ts`
- `workshop/player/restart.ts`
- `workshop/player/feedback.test.ts`
- `workshop/player/feedback.ts`
- `workshop/player/input.ts`
- `workshop/player/main.ts`
- `workshop/player/orbit.test.ts`

## 6　移动验证｜强化切屏、拾取、真实重载及十步通关检查（5）

检查重新加载次数、就绪时间、状态清空和非空动画窗口，保留原版实机范围。

- `reports/r12-mobile-ed3aaba.md`
- `reports/r12-redmi-rehearsal.md`
- `workshop/experiments/mobile-rail.mjs`
- `workshop/experiments/mobile-surfaces.mjs`
- `workshop/author/docs/LEVEL-DESIGN.md`

## 7　工作台｜还原早退首败，拒绝结算次数与步号冲突（9）

失败保留真实缺测，矛盾记录阻塞。含反例、正夹具及两组不同历史候选索引。

- `reports/a09-independent-qa.json`
- `reports/a09-independent.json`
- `reports/a09-independent.md`
- `reports/a09-observed-qa.json`
- `reports/a09-observed.json`
- `reports/a09-observed.md`
- `workshop/workbench/catalog/approved.test.ts`
- `workshop/workbench/catalog/audit.test.ts`
- `workshop/workbench/catalog/audit.ts`

## 8　历史证据｜保留原版重建、阶段首败与 L03 复审（9）

旧 13 组清单仅为历史附件，不据此重做已经推送的回放改动。

- `reports/closure-ed3aaba.json`
- `reports/closure-ed3aaba.md`
- `reports/l03-dispatch2-ed3aaba.json`
- `reports/l03-dispatch2-ed3aaba.md`
- `reports/l03-dispatch2-review.md`
- `reports/l03-stability-ed3aaba.md`
- `reports/r12-clean-ed3aaba.json`
- `reports/r12-clean-ed3aaba.md`
- `reports/r12-ed3aaba-commits.md`

## 9　独立核验｜按第三份登记锁定整合基线与双轨身份（7）

保留前两版登记，增加新基线和交叉混用拒绝测试。

- `reports/dual-qa/rt-data-v3/plan.json`
- `reports/dual-qa/ct-review.mjs`
- `reports/dual-qa/rt-README.md`
- `reports/dual-qa/rt-base.mjs`
- `reports/dual-qa/rt-registration.mjs`
- `reports/dual-qa/rt-registration.test.mjs`
- `reports/dual-qa/rt-seal.mjs`

## 10　验收｜登记整合回归、独立复审及待确认清单（3）

记录原件摘要、适用范围和后续动作，不入库实包、私有记录或临时目录。

- `reports/integration-44.md`
- `reports/integration-44-commits.md`
- `reports/integration-44.json`
