# R12 第四批 4.4–4.5 与 X26 专项拟提交清单

基线为 main 的 37f9d0a。共 10 笔、35 个文件，其中修改 15 个、新增 20 个。下列 A 和 M 为拟提交状态。本轮未暂存，待负责人确认后再提交。构建包、浏览器原图、演练档案和临时副本不入库。

## 1. 需求与计划｜明确 R12 批量验收和双环境交接边界

补充 X16–X26、分项复核职责、动态偏移稳定性门槛与后续授权边界。共 4 个文件。

- M `01-产品需求.md`
- M `02-验收标准.md`
- M `05-后续工作任务计划.md`
- M `21-R12工坊发行与AI生产可靠性专项.md`

## 2. 批验调度｜优先执行未跑项并跳过工作台退回修订

按尝试次数稳定排序，保留原始母数和收据，防止限量续验被失败项占满。共 2 个文件。

- M `workshop/tools/batch.mjs`
- M `workshop/tools/batch.test.mjs`

## 3. 证据核验｜校验逐物体、四尺寸图片与双端回放

定义批次数据结构，复核采集绑定、图像、帧、种子和结算，分离环境故障与意图失败。共 3 个文件。

- A `workshop/workbench/shared/batch-types.ts`
- A `workshop/workbench/batch/evidence.ts`
- A `workshop/workbench/batch/evidence.test.ts`

## 4. 审核记录｜隔离演练档案并关联退回与返修

核对安装、计划与凭据，追加决定，阻断过期写入、缺证通过与跨修订复用。共 3 个文件。

- A `workshop/workbench/batch/review.ts`
- A `workshop/workbench/batch/review.test.ts`
- A `workshop/workbench/batch/run.mjs`

## 5. 工作台｜接入本机批验入口与六项审核界面

提供受限本机服务、批次切换、明细、原图对照、版本链、重开和脱敏下载。共 6 个文件。

- A `workshop/workbench/batch/server.ts`
- M `workshop/workbench/start.ts`
- M `workshop/workbench/ui/main.tsx`
- A `workshop/workbench/ui/batch.tsx`
- A `workshop/workbench/ui/batch.css`
- A `workshop/workbench/ui/batch.test.tsx`

## 6. 双环境演练｜贯通静态首交、图形复验与独立导出

增加 Linux 与 Windows 可复演脚本、操作指南、浏览器断言和退回后续跑反例。共 4 个文件。

- A `workshop/experiments/R12-45.md`
- A `workshop/experiments/check-author-45.mjs`
- A `workshop/experiments/check-desk-45.mjs`
- A `workshop/experiments/check-desk-holds.mjs`

## 7. 物理时钟｜平滑长帧截断后的固定步相位

保留最多半步被截断的实际余时，验证量化时间戳、不同刷新率、暂停和结算边界。共 2 个文件。

- M `workshop/player/clock.ts`
- M `workshop/player/player.test.ts`

## 8. 触摸回放｜识别恢复后的连续单步并复核原始轨迹

用可见绘制和实测帧间隔选择窗口。保留输入时限和精确实收检查，增加转向、抖动与连续窗口反例及只读复算。共 3 个文件。

- M `workshop/tools/replay-browser.ts`
- M `workshop/tools/replay-browser.test.ts`
- A `workshop/experiments/check-x26.mjs`

## 9. 本机服务｜使用系统分配的可用动态端口

共用预览和导出站点均在导航前核对端口，显式端口不变，权限错误直接上报。共 3 个文件。

- M `workshop/tools/serve.mjs`
- M `workshop/author/tools/site.mjs`
- M `workshop/tools/browser-port.test.ts`

## 10. 验收｜保留 rc.6 首败并登记 X26 整改、复测与独立复审

分列两轮旧记录、当前 41 局、连续 90 局及新候选的构建、跨环境验证和交接边界。共 5 个文件。

- A `reports/r12-45.md`
- A `reports/r12-45.json`
- A `reports/r12-45-commits.md`
- A `reports/r12-x26.md`
- A `reports/r12-x26.json`
