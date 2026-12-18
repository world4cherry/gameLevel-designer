# M1 正式制关前检查与开发验收报告

2026-12-18 · 集成基线 `50d176ec3f86cbd196d6b8a9c05aef51ea9eece8` 加本轮未提交差异 · [任务计划](../05-后续工作任务计划.md) · [数值、逐局结果与 SHA-256](m1-preflight.json)

**结论为制关前开发检查通过，停在制关前。** R01–R06 未遗留本轮可复现的阻断问题。仅使用内存夹具、外置测试副本及原有 lab 两版和 gallery 六版。正式关卡 0 个，未改 production、art-review 或验收标准，未补签 M0。进入正式生产仍按负责人安排。

## 第一批 · B01–B10

主 Agent 负责复核基线、协议、播放器、异常恢复和集成。physics_audit 负责物理与规则。preflight_review 独立只读复查，作者整改后由复核者用原夹具复测。功能验收沿用 [A01–A06](../02-验收标准.md)，R03 对应 A04，R04 对应 A03。

| 检查 | 结果 | 证据与判据 |
|---|---|---|
| B01 基线与环境 | 通过 | 本地全新独立检出 50d176e，不使用硬链接。覆盖本轮 30 个实现、测试与工具文件，按锁文件离线安装。类型检查、普通与观测测试、双构建均通过。两份源码选集、正式构建、观测构建分别逐字节比对清单相同 |
| B02 R01 / A01 | 通过 | 鼠标与触摸暂停 2050 ms，冻结、单步、恢复、重置、切换、重玩。模拟缺配置、未知版本、WebGL 2、WASM、模型摘要损坏及延迟响应。重试可恢复，已取消请求无权覆盖后续场景。持续 20 次切换且每次重置，41 个采样点的监听器和同版本资源计数稳定 |
| B03 R02 / A02 | 通过 | 五协议、未知版本、重复 ID、参数范围、错依赖、目标与标签、未知行为、脚本、清空保护和深度限制。新增美术文本、控制字符、演出终点轴与方向校验。反例自动检查报错路径 |
| B04 R04 / A03 | 通过 | 固定 60 Hz，8 项量化对照见下表。验证传感器、复合碰撞体按对象计数、禁用与越界恢复。修复高速拖动穿越薄墙、隔墙吸附和轴约束绕过。接触数据分别记录逐点 gap、碰撞体对 pairGap、求解器原值 solverGap |
| B05 R03 / A04 | 通过 | 七类共 25 项可查询。书本新增、复制、修改、删除、重载，验证副本颜色、尺寸、独立碰撞体、标签与 3 kg 质量，原件 1 kg。目录工具 9/9，既有 739 项哈希和记录检查通过。6 个 gallery 修订的依赖与字节检查通过 |
| B06 R05 / A05 | 通过 | 两种输入覆盖拖放、点击、移动目标、快速重复、吸附、锁定、越界和复位，触摸含取消及偏移，前景遮挡不会穿透。修复移动目标离开时仍可松手命中。Edge 的 Web Audio 在手势前未创建振荡器，开启后 1 个，关闭后通关仍为 1 个。视觉反馈独立可用 |
| B07 R06 / A06 | 通过 | 比较、区间、近似、359° 与 1°、空集、去重、ALL/ANY/NOT/HOLD、无效状态与计时中断、暂停、只结算一次。鼠标及触摸均连续 30 步达标。演出期间锁输入，正反向尾端实际越线后展示成功页，中心越线但尾端未过的反例报错 |
| B08 只读复核 | 通过 | 复核发现贴桌摆正、逐点接触间隙、回放误通过和预览路径错误。物理问题由只读复核者独立复测，工具问题由集成回归覆盖。详见整改表 |
| B09 集成回归 | 通过 | 两套环境分别通过 201 项普通测试和 202 项观测测试。Edge 浏览器 26/26，8 个旧修订触摸回放 21/21。统计含重复覆盖，按套列示 |
| B10 制关前检查 | 通过 | 基座、独立预期封存、公开工具、交付模板及回滚演练已完成。未将基座用例计入正式三关局数 |

### 物理实测

使用 Rapier 0.21.0，详见[对照实验](../workshop/experiments/physics.test.ts)和结果 JSON 的 physics 数组。

| 项目 | 对照与实测 |
|---|---|
| 静态桌面 | 第 44 步首次碰撞，最终 y = 0.499930 m，竖直速度 0，静止 317 步 |
| 重力 | −3 / −9.81 m/s²，半秒后竖直速度 −1.500001 / −4.904996 m/s |
| 质量 | 同一 6 N·s 冲量，1 / 3 kg 的速度增量为 6 / 2 m/s |
| 摩擦 | 0.2 / 0.8，滑行 4.069179 / 1.011048 m |
| 弹性 | 0.2 / 0.8，回弹 0.071578 / 1.574551 m |
| 阻尼 | 0 / 2，一秒后线速度 4 / 0.559287 m/s，角速度 4.000099 / 0.559300 rad/s |
| 轴约束 | 限制 X 平移和绕 Y 旋转后两者为 0，Z 位移约 1 m |
| 传感与实体 | 第 39 步进入、第 84 步离开，传感区内保持 2 m/s。实体阻挡停在 x = −0.75 m |

### 首次问题与复测

| 首次偏差 | 整改与原条件复测 |
|---|---|
| 视口 390 缩到 360 后画布仍为 390，首次测试超时 | 去除 Three.js 固定的内联像素尺寸。360×800、390×844、430×932、1280×720 下画布和视口等宽，控件可见、中心可拾取、未滚动。首次证据 basics-1797608283022 和定位记录 basics-1797608372894 |
| 拖动穿过 0.02 m 薄墙，禁用后粘手，摆正时按旧姿态错误拦截 | 各碰撞体分开扫掠，禁用时释放。吸附按最后输入点、目标姿态和局部偏移检查，允许终点 0.00001 m 数值误差。竖书提起摆平、平放书与方块、无提起偏航 0°/30°/90° 均锁定。实墙与复合部件反例仍拒绝。浏览器贴桌用例从锁定到首次结算含首步均为 30 步 |
| 奇异姿态读回错误，十进制锚点和计时边界误差 | 与输入四元数相同时保留配置角，物体运动后读取实时姿态。0.1 m 吸附半径、1.2 m 零容差、4.15 秒 249 步及 4.150001 秒 250 步均通过 |
| 休眠接触保留旧间距，倾斜箱各点误用同一间距 | 以当前姿态变换局部接触点并匹配。0.1° 倾斜箱第二步两侧为 −1.029 / +0.717 mm，独立复算最大绝对误差小于 3×10⁻⁸ m |
| 开局即胜、点名却被遮挡、末次抬手尚未进入物理步可导致假通过 | 分别校验有效输入、真实命中、末次输入后物理帧。保留坐标空击和等待反例。双输入覆盖 1 ms 观察窗口和带 BOM 文件，7 项故意失败均按预期返回错误 |
| 外置组装原先写入固定生产路径，首次公开工具副本预览工作目录错误 | 模型存到本次 levels 的同级 models。预览从 public 加载双包。实际请求两套首页、脚本、样例和模型，解法、反例和布局请求均返回 404。公开副本内容清单前后一致 |

20 轮重载中 lab 1 / 2 的刚体为 2 / 3，碰撞体 3 / 4，渲染几何体 22 / 28，纹理均为 2。画布各类指针监听器分别保持 1 个。此项检查资源数量，完整内存趋势与长期真机稳定性留给 D03。

## 第二批 · Q01–Q10

| 任务 | 检查结果 |
|---|---|
| Q01–Q02 会话与目录 | qa_prepare 仅以公开中文任务准备独立预期，私有资料只在本地忽略目录。另生成只含公开工具、协议、样例、目录与双包的 author 副本，data 下 0 个文件。Windows 只读文件拒绝写句柄，受限 Node 命令对外部读、外部写、公共区写和重复写入均拒绝。交付时只分发 author 副本到独立会话，禁止把本仓交给制关者 |
| Q03–Q04 独立预期与复算 | 2026-12-18 15:38:23 UTC 完成 G01–G03 预期准备，15:40:35 UTC 完成只读归档。清单覆盖 5 个文件，归档 9 个文件解包逐字节相同，13 个受保护文件写句柄均被拒绝。合成自验最终 45/45。仅记录摘要，不分发私有断言。当前复算范围为盒体、等比球体及其复合形状 |
| Q05–Q07 回放与证据 | automation 交付[通用运行器](../workshop/tools/REPLAY.md)，支持外置目录、ID、修订、种子、双输入、偏移、单项和遍历。保留原始帧、输入、命中、呈现历史、截图、清单和首条失败。外置通用夹具 17 局中 10 局成功，7 局按设计拒绝，含全局与单步超时、缺量、布尔数值混用、两次遮挡及开局自动结算 |
| Q08 故障演练准备 | 独立 QA 已准备三类变异的预期与恢复流程。正式候选到位后分别执行一本归位即胜、留一障碍即胜、消灭一只即胜，覆盖配置和实现两类变异。保留原版、变异差异、首次失败与恢复同种子结果。实际注入尚未执行 |
| Q09 交付单 | [模板与公开命令](../workshop/tools/DELIVERY.md)含版本化配置、解法、作者反例、真实封面、资源、预览、报告、成本、人工介入与退回记录。选材样例 993,844 字节。外置 gallery 1 自检组装与原清单逐字节一致 |
| Q10 版本与回滚 | 旧版保护、重写拒绝、解法与反例独立归档。全量跑完 lab 2 后从运行快照重新加载 lab 1，4/4 通过，内容清单和第 0 帧与原运行一致。独立结果仍按版本重新验收 |

**权限边界**　只读归档与命令权限已实测。同一 Windows 账号有能力撤销只读属性，未建立账号级访问隔离。未来制关和独立验收必须使用不同会话及分开的工作区，只交付所需副本。当前交付包属于开发候选，未执行 P01 冻结。

## 证据与重跑

Windows，Node 24.16.0，npm 11.13.0，系统 Edge 159.0.4402.55，触摸为浏览器级模拟。源码选集覆盖 index.html、engine、player、contracts、capabilities、tools、experiments、tsconfig.json 和两个 npm 清单。完整哈希与各局首次结算步在[结果索引](m1-preflight.json)，本地原始资料按以下目录留存，不纳入 Git。

| 目录或标识 | 内容 |
|---|---|
| `.cache/m1-preflight-clean/workshop` | 全新检出加本轮源码，按锁文件执行 `npm ci --offline --ignore-scripts --no-audit --no-fund`，清单在 evidence |
| `.cache/m1-handoff-qrZ2eJ` | public.tsv、receipt.json、独立 author 副本。再次生成会分配新目录 |
| `workshop/evidence/m1-check` | source.tsv、release.tsv、observe.tsv、production.tsv、physics.log |
| `workshop/evidence/basics-1797608689228` | 26 组浏览器结果、截图、请求和原始观测 |
| `workshop/evidence/replay-1797608763001-ZozFxH` | 8 个修订，8 组解法各结算一次，13 组作者反例均未结算 |
| `workshop/evidence/replay-1797608737330-fe6UbE` | 兼容入口，9 局与全量重复，另有 1 个预期超时，不计入通关 |
| `workshop/evidence/replay-smoke-sS4eMD` | 通用工具夹具，4 组运行证据目录见结果索引 |
| `workshop/evidence/replay-1797608917912-46Qolv` | 回滚复测，4 局与全量重复 |

在 workshop 目录按[手册](../workshop/README.md)重跑类型、两种测试、双构建、浏览器、回放和交付包。补充检查如下。

```powershell
npm --prefix ../art-review/catalog test
npm --prefix ../art-review/catalog run check
1..6 | ForEach-Object { node --import tsx tools/compose.ts ../production/levels/gallery/$_ --check }
npm test -- experiments/physics.test.ts --reporter=verbose --disableConsoleIntercept
node tools/hash.mjs . evidence/source.tsv index.html engine player contracts capabilities tools experiments tsconfig.json package.json package-lock.json
node tools/hash.mjs dist evidence/release.tsv
node tools/hash.mjs dist-test evidence/observe.tsv
```

## 尚未执行与适用边界

- M0 收尾、C03、资产原件复审、实机、微信、人工试听和签收均保留原状态。正式主 JS 约 5.12 MB，gzip 约 1.86 MB，Vite 大文件告警仍在。实际资源预算等候选场景到位后测量。
- 物理扫掠按输入时其他实体姿态计算，未预测下一步两个运动体的相对轨迹。摆正为瞬时旋转，检查旋转后的起点、平移过程和终点。演出终点按世界轴和渲染几何计算，实际车体和场景仍须独立核验。
- 尚无正式场景，独立非规则场景清单、真实轨迹映射与复算、G01–G03、T01 三种正式注入、T02 正向 18 局和额外偏移 3 局均未执行。A07/A08 完整新会话流程与 M1 阶段验收留待后续。未提交、未推送。

## 建议提交清单

以下均为待确认的本地提交。路径以仓库根为准，共 36 个文件。各组按顺序提交，原始证据与私有归档不进入 Git。

### 1. `feat(contracts): 增加演出终点声明并收紧美术文本校验`

同步类型、Schema、注册表和手册，校验终点方向、目标坐标及美术文本，覆盖非法输入。

- `workshop/contracts/Level.schema.json`
- `workshop/contracts/README.md`
- `workshop/contracts/art.ts`
- `workshop/contracts/art.test.ts`
- `workshop/contracts/m1.test.ts`
- `workshop/contracts/registry.json`
- `workshop/contracts/validate.ts`
- `workshop/engine/types.ts`

### 2. `fix(engine): 修复拖拽穿透、摆正吸附、接触间隙和计时边界`

修复禁用后粘手、薄墙与复合碰撞体、贴桌旋转、角度读回及精度问题。补齐无效状态、嵌套规则与连续步数回归。

- `workshop/engine/world.ts`
- `workshop/engine/world.test.ts`
- `workshop/capabilities/rules.ts`
- `workshop/capabilities/rules.test.ts`

### 3. `fix(player): 校验松手命中与演出越线并扩展浏览器回归`

修复视口缩窄与误点，记录指针、暂停和呈现时序。用双输入验证贴桌吸附、尾端过线、重载、错误恢复和静音。

- `workshop/player/input.ts`
- `workshop/player/main.ts`
- `workshop/player/player.test.ts`
- `workshop/player/stage.ts`
- `workshop/player/style.css`
- `workshop/tools/basics.mjs`
- `workshop/tools/preflight.mjs`

### 4. `feat(replay): 支持外置修订双输入回放和失败留证`

支持 ID、修订、种子与批量选择，保留逐步观测和首次失败。校验真实命中、有效操作、末次输入生效与成功页。

- `workshop/tools/replay.ts`
- `workshop/tools/replay-browser.ts`
- `workshop/tools/replay-core.ts`
- `workshop/tools/replay-smoke.ts`
- `workshop/tools/replay.test.ts`
- `workshop/tools/REPLAY.md`

### 5. `feat(tools): 隔离制关工作区并校验公开交付包`

外置模型按本次数据目录组装，打包受限命令和只读副本，验证双包预览与白名单，提供成本记录和回滚模板。

- `workshop/tools/compose.ts`
- `workshop/tools/serve.mjs`
- `workshop/tools/author-run.mjs`
- `workshop/tools/handoff.mjs`
- `workshop/tools/DELIVERY.md`

### 6. `docs: 记录制关前检查结果并更新 M1 工作计划`

同步计划、团队、手册、开发验收报告、摘要哈希和逐局索引。保留未测项，私有 QA 与原始运行资料留在本地。

- `05-后续工作任务计划.md`
- `06-游戏开发团队.md`
- `README.md`
- `workshop/README.md`
- `reports/m1-preflight.md`
- `reports/m1-preflight.json`
