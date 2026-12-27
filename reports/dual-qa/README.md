# 工坊内部双轨验证操作手册

适用于 [专项需求](../../22-自动化测试体系评审与需求规格.md) 和 [验收合同](../../23-自动化测试体系验收标准.md)。仅供工坊开发、独立 QA 与工程候选复查使用。关卡作者继续使用原工具包的 check、diagnose 和 export。

## 作者交付专项 v6 受控工程复演

本轮先核对 [v6 登记与检查记录](rt-README.md#作者交付专项-v6)。下方旧轮次的 v4、v5 不适用于本候选。以下命令在 PowerShell 中执行。`$qa` 指向保留全部变更的源主线 `reports/dual-qa`。`$candidateParent` 为隔离父目录，副本在其 `src` 下。日志目录 `$logs` 和尚未创建的审核目录 `$independentOutput` 均在两个工作树之外。各变量都用绝对路径。

1. 按下文完成依赖和构建。在副本 `src/workshop` 运行 `npm run ct:build`，将输出的 `evidence/controlled-…` 相对路径记为 `$build`。用下列命令生成完整计划和工程收据。每条命令退出码必须为 0，否则保留原件并停止本轮。

```powershell
$registration = Join-Path $qa 'rt-data-v6'
$work = Join-Path $candidateParent 'src/workshop'
Set-Location -LiteralPath $work
$expected = (Get-Content -LiteralPath "$registration/plan.json" -Raw | ConvertFrom-Json).environment.engineering
node --import tsx qa/ct.mjs plan $build $expected | Tee-Object -FilePath "$logs/planCT.log"
node experiments/touch-policy.mjs seal ../../candidate.json
```

2. 按登记要求准备全量 `$logs/pin.json`。此时 CT 目录应只有 `plan.json`。调用源主线脚本完成身份封存，再按日志最后一行的计划路径和摘要做独立预检。

```powershell
node "$qa/rt-seal.mjs" $candidateParent $logs $registration $independentOutput
if ($LASTEXITCODE -ne 0) { throw '身份封存失败' }
$dir, $pin = (Get-Content -LiteralPath "$logs/planCT.log" -Tail 1).Trim().Split(' ')
node "$qa/ct-review.mjs" --registration $registration $work $dir $pin | Tee-Object -FilePath "$logs/preflight.log"
if ($LASTEXITCODE -ne 0) { throw 'CT 预检失败' }
```

3. 确认预检输出为 `stage=preflight`、`scope=current`、`expected=123`，且 `registration`、`candidate`、`pin` 分别等于独立 `seal.json` 的 `planHash`、`candidate`、`ctPlan`。在副本 `src/workshop` 执行下方原命令中的 `qa/ct.mjs run` 和 `report`，计划参数继续使用同一 `$dir $pin`。保存原始轨迹、截图、索引和首败。禁止重用历史成绩。
4. 本轮接电窗口暂缓。没有同一候选的真实 RT 原件时，完整独立复算、跨模式反证和双轨关联均记受阻。预检与 CT 自带报告分列。以后另获授权且具备同一封存身份的合规原件后，完整复算命令为 `node "$qa/ct-review.mjs" --registration $registration $work $dir $pin $realtimeTrace`，输出应为 `stage=review`。不得用旧轨迹或模拟数据填充最后一个参数。

## 路径和身份

在全新隔离父目录下准备 src 工作副本，保留提交号、完整修改及新增文件、package-lock.json、构建清单与预登记矩阵。不得把含历史证据的主工作区直接用作计分根。先在 src/workshop 执行 npm ci、npm run check、npm run build、npm run desk:build，随后构建专用包。用独立 QA 认可的环境版本。下面给出本轮 Windows / PowerShell 工程复现命令，正式批准工单另遵循 [REPLAY](../../workshop/tools/REPLAY.md)。

先按[独立预登记](rt-README.md)核验配置与登记摘要。将 `$qa` 设为独立审查根的 `reports/dual-qa` 绝对路径。主线 `bad2695` 干净副本使用 v4，同提交的三维相机工程快照另用 v5。每份先生成工程候选和 CT 计划，独立封存通过后才能采集。

```powershell
# 干净重建选 v4，相机集成改用 rt-data-v5，登记不能跨批次混用。
$registration = Join-Path $qa 'rt-data-v4'
$expected = (Get-Content "$registration/plan.json" -Raw | ConvertFrom-Json).environment.engineering
npm run ct:build
# 抄录最后一行 evidence/controlled-…，保持相对路径和正斜线
node --import tsx qa/ct.mjs plan $build $expected | Tee-Object -FilePath "$logs/planCT.log"
# 在工程父目录中生成全新的 candidate.json，单独保管摘要
node experiments/touch-policy.mjs seal ../../candidate.json
# 暂停，按实时核验文档从独立审查根运行 rt-seal.mjs 后回到 src/workshop
# 抄录输出的目录 $dir 和 64 位小写摘要 $pin，由独立人员核对后再执行
node "$qa/ct-review.mjs" --registration $registration $PWD.Path $dir $pin
node --import tsx qa/ct.mjs run $dir $pin
node --import tsx qa/ct.mjs report $dir $pin
node experiments/ct-extra.mjs $build
```

若隔离副本没有独立 QA 脚本，可从独立审查根调用脚本，使用绝对路径指定受测 workshop。plan 默认枚举 current，末尾可附单个修订键做定位。种子、视口、输入端、偏移与反例来自原计划，不能临场更改。局部命令不计全套覆盖，也不能作为三关摘要导入。不得在旧目录重新启动。执行失败保留已写入的证据，若 index.json 完整，仍执行 report 生成失败摘要。缺索引或身份漂移必须阻断。

- plan.json 固定当前内容、脚本、模型、工具、构建、环境、导航与独立会话。每轮全新上下文，串行执行。每个三位编号对应一份压缩原件和一张 PNG。index.json 记录摘要，report 从原件重验。目录与摘要均要保留。
- A 每物理步分段，B 按 1、7、13 分段，C 启动前真实等待 600 ms，每次按目标取点后实际等待 75 ms。每秒 3,000 单位，每步 50 单位。命令必须匹配会话、序号、步号和已收输入。驱动只走真实鼠标或 CDP 触摸。受控模式禁止预测。停表依然接收操作，不进入游戏暂停状态。
- 过关后时钟停在胜利页首次显示。scheduledEnd 存完整脚本时长。仅正例最终的纯等待可超出已完成的演出，实收步骤必须完整。负例覆盖到完整观察截止，手持反例不补松手。所有实测墙钟、指针编号、颗粒特效数及音频仍留在原件。规范状态忽略这些展示和宿主量，逐步比较物理、接触、传感器、输入、投影、随机消耗和演出。首个差异见 failures.json，出现差异不允许补局。
- 先跑 [实时核验](rt-README.md) 的预登记。按原顺序执行受控和实时回归，用同一候选的实时轨迹作为 ct-review.mjs 末尾附加参数，执行独立复算及跨模式反证。由 QA 另存 JSON、命令状态和原始文件摘要。history.mjs 接收输出文件与多个旧 evidence 目录生成历史排重清单，再以该文件与本批 review.json 校对。历史残件只核对现有字节。

## 分项展示

原报告与工作台决定保持原样。CT 摘要必须在站点目录之外，使用已独立核验的摘要值。无 CT 时仍可只读查看原批。仅当原件复核成功且同候选的独立证据齐备时，使用 attach.mjs 生成独立的 linked.json。它校验三次逻辑测试的相同清单和全部成功、两轮探测及 RT 独立报告，不修改原始 summary.json。

```powershell
npm run desk -- --run $current --ct-summary $linked --ct-sha256 $digest --home $newHome
```

关联脚本沿用 rt-review 的四个参数，日志须含 runCT、reportCT、ctReview、logic1–3 的步骤记录。三份逻辑结果以 Vitest 的 JSON reporter 在 observe 模式单进程采集，限定下列文件。浏览器受控与实时、人工结果分别显示。关联命令只读，禁止向原始签收库写入。

```powershell
npm test -- --maxWorkers=1 --mode observe --reporter=json --outputFile=$json engine/world.test.ts engine/productionPhysics.test.ts player/controlled.test.ts experiments/physics.test.ts experiments/m1-levels.test.ts
```

## 失败、清理与回退

保留计分目录、八组时延实验、每局首次错误、原截图、派发和实收，登记失败所在的预定计划位置。技术受阻和未执行均不计入通过。正式站和普通观测站不得加载受控脚本。停止受控入口时不启动专用构建，工作台省略两个 CT 参数。若需恢复原回放，另建隔离目录，按修改前清单从历史提交及当时的修改备份恢复，重新构建并与当时播放器摘要比对。在原工具上单独重出报告。不得让回退成绩替补当轮失败，不覆盖现役工作区、游戏数据、验收资料或签收决定。
