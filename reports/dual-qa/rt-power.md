# AT13 系统中断核验

在执行本轮测试的同一台 Windows 电脑上，使用 PowerShell 7 和 Node 24。从主线根目录运行。该工具只读现有日志和本机 Windows System 通道，结果仅写入指定的新目录。不得复用输出目录、修改原记录或补跑被中断的分组。它单独核验系统中断，不替代实时回放、独立复算或验收批准。

## 历史回溯

第三候选启动时尚未部署该工具。等全部分组结束且最后的计时记录已释放后再运行。输出明确登记为 retrospective，不能当作开跑前已采集锚点，不能用于新候选的关联摘要。

```powershell
node reports/dual-qa/rt-power.mjs retrospective F:/GameWorkshopQA/dual-1223/r3 .cache/dual-1223-c .cache/dual-1223-c-power01
```

## 后续窗口

在封存工程候选之后、计时请求和正式回放之前，先采集本机 System 通道最新记录作为锚点。只有返回码 0 且状态为 armed 才进入计时窗口。测试期间不轮询系统、不改变计时或电源策略。结束后立即读取原始记录至同一锚点，核验同一主机、候选、脚本和时间方向。

```powershell
$freshBefore = Join-Path $independentOutput power-before
$freshAfter = Join-Path $independentOutput power-after
node reports/dual-qa/rt-power.mjs before $candidateParent $logs $freshBefore
# 独立执行整套回放，检查进程退出、五组结束及计时配对释放。
node reports/dual-qa/rt-power.mjs after $candidateParent $logs $freshAfter $freshBefore
```

关联前用 `attach.mjs` 重新核对两张回执、同一候选、脚本、系统记录、清单、五组主机记录和计时文件。步骤日志允许在核验后追加，截取时的全部字节和覆盖窗口仍须一致。缺少前锚点、版本漂移或中断均不生成绿色关联摘要。六项计数仅代表两轮各三次空载探测。

## 判读

- 范围从全部计时日志最早的 before 至最晚的 released。四套、压力、独立 41 局、两次预检与连续五组必须有完整的原始记录。覆盖它们之间的等待时间。回溯模式从通道尾部倒读至首个早于起点的记录。若无法找到该记录则阻断。
- Windows 记录按连续 RecordId 复核。检查睡眠、恢复、现代待机、断电、重启、日志清除和事件服务中断。提供者写入可能有延迟，TimeCreated 跨提供者不一定按写入顺序排列。系统时钟回退以 Kernel-General 事件 1 的 OldTime、NewTime 及采集和测试日志时序核对，保留 100 纳秒精度。首尾模式还核验主机运行时长单调递增。已存在的日志无法证明系统一定产生了全部事件，回溯也无法恢复被清除的记录。
- 查看 `result.json` 的 mode、status、window、coverage、files 和 reason。仅后验状态 passed 且退出码 0 才支持本项通过。采集文件 `system.json` 保留必要的记录头、系统校时字段和主机摘要，不复制其他日志正文。进程失联、结果缺失、日志不完整、检测到休眠或中断、记录缺口、时间倒退或脚本异常均不得放行。采集上限 30 秒、10 万条、32 MiB。失败保留现场，不对原窗口续跑。
- 模拟用例执行 `node --test reports/dual-qa/rt-power.test.mjs`，使用内存样本，不读取实际系统日志。
