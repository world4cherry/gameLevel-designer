# 三维相机第一至三批 · 拟提交清单

基线为 main `bad2695358d081040821f8733a38bf33e9c67dcb`。仅列计划，未暂存、提交或推送。文件路径相对于主线工作树根目录，A 表示新增，M 表示修改。

共 **12 组、121 个文件**，其中新增 67 个，修改 54 个。每个文件仅出现一次。原关卡、旧签收、原始证据、解压目录、构建缓存、公开 HTML 和 ZIP 均不纳入 Git。

| 顺序 | 中文提交标题 | 文件 | 新增 | 修改 |
|---|---|---:|---:|---:|
| 01 | 明确三关九种视角的体验范围与验收标准 | 7 | 3 | 4 |
| 02 | 为干净主线与三维相机候选分别登记双轨测试 | 9 | 2 | 7 |
| 03 | 增加三种取景预设与三维活动范围的关卡协议 | 11 | 1 | 10 |
| 04 | 按三维范围适配投影、轨道、裁剪和胜利取景 | 8 | 6 | 2 |
| 05 | 统一输入、画面与工作台叠图所用的镜头状态 | 15 | 2 | 13 |
| 06 | 让作者工具按实际视角检查取景、可达性和多视图 | 20 | 2 | 18 |
| 07 | 提供三关共九种视角的单文件离线体验 | 5 | 5 | 0 |
| 08 | 增加独立几何复算、墙角与裁剪反证 | 12 | 12 | 0 |
| 09 | 核对旧版兼容和三关投影，生成四尺寸画面对照册 | 10 | 10 | 0 |
| 10 | 增加三关实操、首胜复核与公开文件断网复开 | 16 | 16 | 0 |
| 11 | 补齐作者与工作台真实画面、标记和换图复核 | 5 | 5 | 0 |
| 12 | 登记三维相机前三批验收证据、复审意见和提交清单 | 3 | 3 | 0 |

按表中顺序提交。第 03–07 组的 TypeScript 依赖按累计快照核对。第 08–11 组的验证程序分别依赖前序的镜头、试点与数值工具。每组文件以当前状态整体纳入，不要求把同一文件拆成多份。

第 12 组登记未提交工程快照，只引用前 11 组和实际构建摘要。提交后仍按新提交身份重建，原工程证据保留。另见[验收报告](camera-three-scenes-acceptance.md)。

## 01　明确三关九种视角的体验范围与验收标准

补充三维相机的产品约束、批次安排及 CA01–18，分别规定旧版兼容、等倍率对照、真实输入、接电复验与人工确认。

~~~text
M  01-产品需求.md
M  02-验收标准.md
M  05-后续工作任务计划.md
M  21-R12工坊发行与AI生产可靠性专项.md
A  25-三维相机专项评审与需求规格.md
A  26-三维相机专项验收标准.md
A  27-三维相机专项技术方案与开发计划.md
~~~

## 02　为干净主线与三维相机候选分别登记双轨测试

为干净主线和相机候选分别引入 v4、v5 测试登记，封存时双向核对主线变更、隔离副本和清单，保留既有登记和回放计分标准。

~~~text
M  reports/dual-qa/README.md
M  reports/dual-qa/ct-review.mjs
M  reports/dual-qa/rt-README.md
M  reports/dual-qa/rt-base.mjs
A  reports/dual-qa/rt-data-v4/plan.json
A  reports/dual-qa/rt-data-v5/plan.json
M  reports/dual-qa/rt-registration.mjs
M  reports/dual-qa/rt-registration.test.mjs
M  reports/dual-qa/rt-seal.mjs
~~~

## 03　增加三种取景预设与三维活动范围的关卡协议

扩展可选相机字段、约束、作者说明、能力查询与反例。保持旧版省略字段时的语义，拒绝冲突和越界配置。

~~~text
M  workshop/author/docs/CAPABILITIES.md
M  workshop/author/docs/INTERACTION.md
M  workshop/author/docs/LEVEL-FORMAT.md
M  workshop/contracts/Capability.schema.json
M  workshop/contracts/Level.schema.json
M  workshop/contracts/README.md
M  workshop/contracts/author-guide.ts
A  workshop/contracts/framing.test.ts
M  workshop/contracts/registry.json
M  workshop/contracts/validate.ts
M  workshop/engine/types.ts
~~~

## 04　按三维范围适配投影、轨道、裁剪和胜利取景

计算固定镜头和连续旋转的安全倍率，独立保存绘制矩阵和用户姿态，校验穿墙风险和列车演出覆盖。取景空间不足时暂停新镜头绘制和拾取，恢复后要求新一帧。

~~~text
A  workshop/player/camera-clearance.ts
A  workshop/player/camera-frame.ts
A  workshop/player/camera-framing.ts
A  workshop/player/camera-presentation.ts
M  workshop/player/camera-projection.ts
A  workshop/player/camera-walls.test.ts
A  workshop/player/clip.ts
M  workshop/player/orbit.ts
~~~

## 05　统一输入、画面与工作台叠图所用的镜头状态

按真实抓点和屏幕上的轨道方向处理拖动，修正弱透视和自然透视下垂直拖动误计步、误报到界或受阻。绘制与物理步前取消失效手势，修正无效射线返回时的抬升和提示，统一工作台叠图。覆盖八方位、撤销、转屏、极小画布和恢复。

~~~text
A  workshop/player/camera-framing.test.ts
M  workshop/player/debug-view.ts
M  workshop/player/feedback.ts
A  workshop/player/hidden-layout.test.ts
M  workshop/player/input.ts
M  workshop/player/landing.ts
M  workshop/player/main.ts
M  workshop/player/orbit.test.ts
M  workshop/player/restart.ts
M  workshop/player/stage.ts
M  workshop/player/visual-session.ts
M  workshop/workbench/inspect/Inspector.tsx
M  workshop/workbench/inspect/monitor.test.ts
M  workshop/workbench/inspect/monitor.ts
M  workshop/workbench/inspect/overlay.ts
~~~

## 06　让作者工具按实际视角检查取景、可达性和多视图

按镜头实查取景、覆盖与动态输入。绑定封面、四组视口证据、触摸碰撞副本及请求记录，阻止跨镜头误用。修复源码采集路径的浏览器字体检查。

~~~text
M  workshop/tools/author-capture.ts
M  workshop/tools/author-kit.ts
M  workshop/tools/author-quality.ts
A  workshop/tools/framing-audit.ts
A  workshop/tools/framing-coverage.ts
M  workshop/tools/input-diagnosis.test.ts
M  workshop/tools/input-diagnosis.ts
M  workshop/tools/kit-inspection.test.ts
M  workshop/tools/kit-inspection.ts
M  workshop/tools/layout-assist.test.ts
M  workshop/tools/layout-assist.ts
M  workshop/tools/layout-inspect.ts
M  workshop/tools/visual-views-audit.ts
M  workshop/tools/visual-views-probe.ts
M  workshop/tools/visual-views.test.ts
M  workshop/tools/visual-views.ts
M  workshop/workbench/art/review.test.ts
M  workshop/workbench/art/review.ts
M  workshop/workbench/batch/evidence.test.ts
M  workshop/workbench/batch/evidence.ts
~~~

## 07　提供三关共九种视角的单文件离线体验

只读取三关第 6 修订及其模型，加入匿名切换、名称揭晓、统一中心倍率和角度对照。公开体验与含内部读数的版本分别构建。短窗口保留至少 200 px 画布，可上下滚动操作。

~~~text
A  workshop/experiments/lens-comparison/build.mjs
A  workshop/experiments/lens-comparison/cases.mjs
A  workshop/experiments/lens-comparison/gallery-hook.ts
A  workshop/experiments/lens-comparison/trial.css
A  workshop/experiments/lens-comparison/trial.html
~~~

## 08　增加独立几何复算、墙角与裁剪反证

预先锁定数值矩阵、旧版身份和公差，独立计算尺度、视点、投影回投及列车顶点轨迹。增加原图、遮挡和故障恢复探针。

~~~text
A  reports/camera-qa/check.mjs
A  reports/camera-qa/fixture-browser.mjs
A  reports/camera-qa/fixture-plan.mjs
A  reports/camera-qa/fixture-review.mjs
A  reports/camera-qa/fixture.md
A  reports/camera-qa/fixture.mjs
A  reports/camera-qa/geometry.mjs
A  reports/camera-qa/inspect.mjs
A  reports/camera-qa/plan.json
A  reports/camera-qa/stress-plan.json
A  reports/camera-qa/stress.mjs
A  reports/camera-qa/train.mjs
~~~

## 09　核对旧版兼容和三关投影，生成四尺寸画面对照册

加入浏览器采集、原版同姿态像素复拍、矩阵复算和离线索引，兼容检查覆盖 26 个旧修订与两个透视夹具。单列新镜头受控时间偏移和重复点。

~~~text
A  reports/camera-qa/album-check.mjs
A  reports/camera-qa/album.html
A  reports/camera-qa/album.mjs
A  reports/camera-qa/browser.mjs
A  reports/camera-qa/compat.mjs
A  reports/camera-qa/legacy-scenes.mjs
A  reports/camera-qa/offset.mjs
A  reports/camera-qa/scene-lens.mjs
A  reports/camera-qa/scene-proof.mjs
A  reports/camera-qa/scenes.mjs
~~~

## 10　增加三关实操、首胜复核与公开文件断网复开

验证换镜、遮挡、小屏、持物、列车演出及转屏。按原判据复算 102 局与首胜状态，验证丢失移动等反证。补充 24 组悬空和画布平移对照、离线通关和性能对比。

~~~text
A  reports/camera-qa/actions.mjs
A  reports/camera-qa/entry.mjs
A  reports/camera-qa/far-touch.mjs
A  reports/camera-qa/layout.mjs
A  reports/camera-qa/occlusion.mjs
A  reports/camera-qa/offline.mjs
A  reports/camera-qa/performance.mjs
A  reports/camera-qa/play-audit.mjs
A  reports/camera-qa/play-proof.mjs
A  reports/camera-qa/play.mjs
A  reports/camera-qa/reach.mjs
A  reports/camera-qa/ride-proof.mjs
A  reports/camera-qa/ride.mjs
A  reports/camera-qa/stale.mjs
A  reports/camera-qa/suspension.mjs
A  reports/camera-qa/switch.mjs
~~~

## 11　补齐作者与工作台真实画面、标记和换图复核

覆盖工作台叠图、暂停恢复、G10 四尺寸与对象六视图。从原图测量静态标记，双向置换作者包封面材料并核对工作台拒绝和恢复。附复验命令。

~~~text
A  reports/camera-qa/README.md
A  reports/camera-qa/cover-cross.mjs
A  reports/camera-qa/desk.mjs
A  reports/camera-qa/g10.mjs
A  reports/camera-qa/landmarks.py
~~~

## 12　登记三维相机前三批验收证据、复审意见和提交清单

记录 c1 的 X26 原始失败与仅本次例外。保存独立复审发现的 CA11 和极短窗口问题、c2 同手势复验、实测用时与未执行项目。c2 不沿用 c1 接电结论。到界后侧移提示提前消失按负责人决定登记 P2，后续集中整改。附分组清单和回退方式。

~~~text
A  reports/camera-three-scenes-acceptance.md
A  reports/camera-three-scenes-commits.md
A  reports/camera-three-scenes-evidence.json
~~~
