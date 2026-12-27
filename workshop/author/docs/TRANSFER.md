# 无图形主机制作与本地续验

在两端各自解压经独立渠道核实过的相同版本、相同摘要的工具包。选较短的可写目录，保留原包。仅用接收方自己的工具运行，禁止从来包安装依赖或启动脚本。下文的 GAME、HASH、PLANHASH 等是占位符。全部命令从本端工具包根目录执行。

## 1. 分辨能做的工作

无图形的发端只做静态检查，核对固定依赖和清单。图形项保持待验。

```sh
node tools/level.mjs environment --static
node tools/level.mjs doctor --static
```

有图形的收端执行完整检查，验证浏览器、中文字体、WebGL 2、实际绘制读回、最小场景和截图。

```sh
node tools/level.mjs environment
node tools/level.mjs doctor
```

查看 environment 的 stages 各项、firstFailure 和提示，日志放在 .author-check 下的独立目录。静态可用时可按[快速开始](QUICKSTART.md)制作数据、选材和执行 draft。无法实绘时注明未采图、未通关、未验设备。软件渲染结果只代表该主机。收端完成图形检查后仍须进行作品自检。

## 2. 作者移交，验收方复建

先在包外创建 inbox 目录，指定已存在的项目和明确修订。单 JSON 限 64 MiB，只保留下表中的文件，含解法及测试输入，须按内部资料保管。导出时先在本地复建并做静态检查。用独立可信渠道传递返回的 sha256 和预期作品清单，不能仅凭来件附带的摘要信任来源。

| 来源 | 单件会带走的内容 |
|---|---|
| `data/levels/<id>/<revision>/` | `level.json`、`solution.json`、`acceptance.json` 必有。仅当 `scene.art` 启用时必须同时有 `layout.json` |
| 项目根与自检目录 | 存在时带 `budget.json` 和 `selfcheck/layout-plan.json`，这两项在项目内共享 |
| 当前修订的可选配置 | `selfcheck/<id>@<revision>.fit.json`、同键的 `.visual.json` 和 `.input.json` |

`choose.json`、设计单与说明、其他修订、模型二进制、生成清单、截图、审批、测试结果和脚本均不随件。新增设计说明后移交摘要可以不变。如需保留选材和修改过程，另作[完整可信备份](EXPORT.md)，不能往来件手工追加字段。接收方使用同版工具自带的模型目录。

先用 `doctor --static`、`list` 核对来源和目标键。有模型先 `compose`。运行 `draft / layout / inputs` 和 `diagnose GAME@1 --review`。把图形、真实命中、反例、终局、设备与审批等未验项列入交接单。前三条移交命令中只有第一条在发端执行，其余两条在收端执行。

```sh
node tools/level.mjs transfer create GAME@1 ../inbox/a.json
node tools/level.mjs transfer verify ../inbox/a.json HASH
node tools/level.mjs transfer receive ../inbox/a.json HASH
```

verify 比对协议、源文件、任务、双播放器和包身份，不创建项目。receive 再次核验，用本机工具复建并写入 projects 下的新项目。已有同名项目时换一个空白解压目录。失败现场保留在 .author-check。检查返回的 key、seed、files、tasks 和 pending。按[测试说明](TESTING.md)重新完成采图、自检、复核和导出。批验无需先 receive。

若 `E_VERSION`，核对两端发行版本、全量清单、播放器和可信 ZIP 摘要。若 `E_HASH` 或 `E_MANIFEST`，保留原来件，向发端索取同一任务的原件与独立摘要。`E_EXISTS` 时不要覆盖同名项目。受信收端用 `environment` 和 `doctor` 复核本机，再用实际修订键按[快速开始](QUICKSTART.md)逐项重验。

## 3. 批验与续跑

在 inbox 下新建 UTF-8 的 plan.json，每个文件与计划同目录，仅用简单英文文件名。替换 HASH 为 64 位小写十六进制，逐项核对发行摘要、身份和任务。计划文件不超过 1 MiB，包含 1–256 个不同修订。每个修订仍独立验收，批验不会生成合集。示例以字节为单位，每卷估算上限 4 GiB，预留 1 GiB。

```json
{"schemaVersion":1,"items":[{"file":"a.json","sha256":"HASH"}],"volumeBytes":4294967296,"reserveBytes":1073741824}
```

```sh
node tools/level.mjs batch plan ../inbox/plan.json
node tools/level.mjs batch run ../inbox/plan.json PLANHASH ../results 1
node tools/level.mjs batch status ../inbox/plan.json PLANHASH ../results
node tools/level.mjs batch resume ../inbox/plan.json PLANHASH ../results
node tools/level.mjs batch feedback ../inbox/plan.json PLANHASH ../results
```

用 plan 输出的 sha256 作为 PLANHASH。输出可指定其他盘的新目录，父目录须存在，工作区单机独占并限制写权限。每关每次尝试独立复制工具和重建项目。按预计大小分卷，另加每关 128 MiB、每局 16 MiB 和输入与观察时间每秒 1 MiB 等余量。估值不限制真实写入量，空闲空间不足请先释放其他空间。单关超卷需调整计划。run 和 resume 的可选末参限制本轮尝试关数。run 和 resume 仅在 complete 时退出码为 0。status 和 feedback 的退出码为 0 只表明查询成功，须另读 status。review 表示当前任务已完成，但历史尝试的目录、收据或证据受损，须人工查证。暂停和失败均保留现场。

复验先检查计划、移交件和每关证据。缺失、中断、失效或失败项另起尝试。通过项只计一次。卷内依次查看 item、attempt、failure.json、diagnose.json 与项目的 selfcheck 和 evidence。已写入会话的结果按文件摘要复核。恢复请使用同一批次的原件，禁止手改结果或补造失败记录。每次检查会重新读取工具和历史证据，大批量应先评估磁盘读取时间。变动计划或源数据后重新登记摘要，用新目录执行，E_PLAN_CHANGED 给出差异修订。更换工具须重新制包。中断后确认旧进程已退出再 resume，禁止跨主机共写同一目录。

批验执行环境探测、静态复建、四尺寸 cover、双端 check 和 verified。完成仍需作者预览和人工审图、设备实测及另行批准。feedback 的标准输出仅含序号、状态、次数和必要的失败阶段，按计划顺序定位。只对外提供此摘要，勿转发工作目录、原始日志或移交文件。摘要不能作为验收凭证。
