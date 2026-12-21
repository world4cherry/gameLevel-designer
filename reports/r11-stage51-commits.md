# 5.1 拟提交清单

基线 `09b2b32` · [验收报告](r11-stage51.md) · [证据登记](r11-stage51.json)

共 6 组、42 个文件，按下列顺序提交。当前未暂存、未提交。第 1–4 组为实际复测的 26 个文件，第 5–6 组为证据、计划与入口。旧团队评估文件、旧评审目录、两处节日实验、本地缓存、运行原件和私有 QA 资料不纳入。

## 1. fix(kit): 移除 H10 样例摆位并复核包内全部材料

发包与启动两处排除样例专用计划，核对协议、工具、授权素材、运行时依赖和双包，保留 E03 对照。

本组 5 个文件。

- `workshop/tools/kit-pack.mjs`
- `workshop/tools/kit-boundary.mjs`
- `workshop/tools/kit-boundary.test.ts`
- `workshop/tools/kit-materials.ts`
- `workshop/tools/kit-materials.test.ts`

## 2. feat(isolation): 增加持续受限工具通道与外层审计

绑定会话和工具，校验父子进程、读写及图像请求，保留中断与拒绝记录。隔离结论只适用于工具层。

本组 8 个文件。

- `workshop/tools/isolated-author.sh`
- `workshop/tools/kit-session.mjs`
- `workshop/tools/isolated-channel.sh`
- `workshop/tools/author-channel.mjs`
- `workshop/tools/verify-channel.mjs`
- `workshop/tools/author-channel.test.mjs`
- `workshop/tools/CHANNEL.md`
- `workshop/experiments/channel-probe.sh`

## 3. fix(author): 支持未采集模型草稿受控重建并补齐无答案指引

核验原草稿和已生成文件，重建前归档、失败回滚，保留采集后的原刷新要求。补齐布局、反馈和通道操作指引及测试。

本组 8 个文件。

- `workshop/tools/compose.ts`
- `workshop/tools/kit-compose.ts`
- `workshop/tools/kit-compose.test.ts`
- `workshop/tools/kit-launch.mjs`
- `workshop/tools/TASK-DELIVERY.md`
- `workshop/tools/LAYOUT.md`
- `workshop/tools/INPUT.md`
- `workshop/tools/author-guides.test.mjs`

## 4. feat(admission): 绑定工单与独立预封存并核验发放前状态

对新封存检查时序、身份及材料，拒绝已尝试和已撤销工单。附无题目探测、外部摘要对照与关闭复核。

本组 5 个文件。

- `workshop/tools/author-admission.ts`
- `workshop/tools/author-admission.test.ts`
- `workshop/tools/handoff-register.ts`
- `workshop/tools/ADMISSION.md`
- `workshop/experiments/admission-probe.mjs`

## 5. docs(evidence): 登记 5.1 工程候选的完整回归及准入结论

分别记录初轮、最终候选、独立读轨首败、通用复算、追加整套复验和回归证据。

本组 2 个文件。

- `reports/r11-stage51.md`
- `reports/r11-stage51.json`

## 6. docs(plan): 同步第五批 5.1 进展和 5.2 阻塞条件

更新计划至修订 22，登记职责、阶段边界、后续验证顺序和本次文件分组。

本组 14 个文件。

- `01-产品需求.md`
- `02-验收标准.md`
- `05-后续工作任务计划.md`
- `06-游戏开发团队.md`
- `14-R10正式生产交接需求与验收.md`
- `15-R11AI自主制关需求与验收.md`
- `16-R10与R11联合开发计划.md`
- `17-第四批制作与审批需求验收.md`
- `18-第四批退回返修与体验验收.md`
- `19-第五批AI无答案独立制关验证需求与验收.md`
- `20-第五批AI无答案独立制关验证工作计划.md`
- `README.md`
- `workshop/H10.md`
- `reports/r11-stage51-commits.md`
