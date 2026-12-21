# H10 受限工具会话与外层记录

此页仅供环境组与 QA。工具经 [集成入口](isolated-channel.sh) 启动，作者包不带启动器、宿主路径或审计资料。当前证据为 `scope=tool-only`、`independence=blocked`。工具层检查通过只证明本次进程和通道的行为。普通项目 Agent 仍能接触仓库和历史，不可据此发题。

## 启动与材料

使用 Linux / WSL Ubuntu、bubblewrap 和已批准的独立 Node 24 / Chromium 运行时。从 workshop 启动。签发侧核对任务有效期、版本、撤回状态、材料审查及 QA 封存，独立传递 `WORKSHOP_KIT_HASH`。只支持已签发的 H10 演练包。禁止将 E03 对照或旧样例演练的标准输入送入会话。首次交件空父，返修仅放行本作者已授权直接父版。

宿主按任务和会话分配唯一的空写区。运行时、包、写区和审计根互不包含，禁止链接。审计根必须尚不存在，父目录由环境组独占。运行期间不得有第二个写入者。环境组须隔离其他主体访问，尤其注意 Windows 挂载上的 Linux 文件权限不能代替宿主访问控制。对接前记录操作系统、组件版本和摘要、宿主权限策略及受控入口版本。

~~~bash
export WORKSHOP_KIT_HASH="$issued_digest"
bash tools/isolated-channel.sh "$runtime" "$kit" "$empty_author" "$new_audit"
~~~

集成者将上述进程的标准输入输出连接受控客户端。不得把宿主命令行、任意脚本、文件系统、错误日志、连接器或其他工具同时暴露给受试者。全程共用一个隔离进程，结束时发送 close，再关闭输入流并等待进程退出。旧的 isolated-author.sh 允许集成者运行任意演练脚本，不能当作受试者的交互入口。

## 受控请求和结果

每行一个 UTF-8 JSON 对象。字段、命令参数及路径见 [author-channel.mjs](author-channel.mjs) 和 [作者首读](TASK-DELIVERY.md)。每次等回复后再发下一次。宿主限制请求行长度，单次请求、单个读取文件、单次命令标准输出及错误输出各不超过 16 MiB。读写仅支持规定路径，禁止改动工具生成的历史尝试和证据。

| op | 输入 | 成功结果 |
|---|---|---|
| list | path 为目录 | entries，仅当前可见项 |
| read | path 为公开说明、数据或本次文本产物 | text 与 sha256 |
| write | path 为指定 JSON 源、设计单或说明，value 为对象 | sha256 |
| image | path 为本次工具产出或获准父版的 PNG、WebP | mime、base64、sha256。外层受控查看器还须记录送给作者的实际图像身份 |
| run | args 为 author-run.mjs 后的参数数组。禁用 shell、preview、edit、任意文件参数与子进程标准输入 | exitCode、stdout、stderr，非零须保留 |
| close | 无其他字段 | closed 为 true |

每个回复含 seq、请求行摘要、开始和结束时间。拒绝时记录 denied。工具执行成功与会话留痕完整分别判断。出现真实越权、泄题、异常介入立即停止并封存。中性探针中的预期拒绝和故障对照须事先登记，不能用来掩盖实际失败。

## 宿主证据

外层保存 requests.jsonl、responses.jsonl、session.jsonl、status.txt 及 summary.json。包括拒绝和命令失败。缺少 close、非零进程退出、摘要不匹配、请求回复不成对或父子探针不完整不得形成有效摘要。独立保存启动时的工具版本及结束时的 summary.json 摘要，核查前先对照独立保存的原值。用同版工具重算如下。

~~~bash
LD_LIBRARY_PATH="$runtime/lib:$runtime" "$runtime/node_modules/node-linux-x64/bin/node" \
  tools/verify-channel.mjs "$audit" "$kit" --check
~~~

外层原始记录可能含全部任务资料和生成内容，仅供独立核验，公开报告使用脱敏摘要。该记录无法证明 AI 宿主的上下文来源、授权变化、真实画面送达、全部工具调用、内部文件活动或其他外联。整场核验仍需受管宿主、外部独立留痕、撤回时立即关闭通道，以及每名受试者的单独审计，缺证即阻塞。

## 无题目探针

~~~bash
bash experiments/channel-probe.sh "$runtime" "$new_probe_root"
bash experiments/channel-probe.sh "$runtime" "$another_new_root" "$neutral_kit" "$issued_digest"
~~~

第一种使用两个中性标记包与模拟命令，复核持续写区、公开读取、图像传递、拒绝、失败退出、旧写区重用、中断与交叉混入。第二种追加真实中性 H10 包的首读、静态与浏览器预检、能力列表和限定写读。两者均不初始化关卡。另按原流程运行 [父子进程探针](../experiments/h10-boundary.sh) 核对临时标记与链接限制。
