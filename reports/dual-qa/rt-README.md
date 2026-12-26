# 双轨专项实时独立复算

从主线根目录运行。QA 使用已封存的 336 条实时试验清单、原四套计划摘要、启动日志、候选文件以及每局原始记录。仅供内部审计。不得随玩家、作者包或无答案工具包分发。「通过」不授予签收或正式发布权限。

## 版本登记与交接

2026-12-26 的 [第三份登记](rt-data-v3/plan.json) 绑定主线 `06b631f` 和未提交的集成快照。保留第二份登记的完整环境、336 条矩阵与准入条件。以下所有 QA 命令的登记目录统一使用 `reports/dual-qa/rt-data-v3`，CT 复算与实时封存必须一致。此登记只适用于本轮工程候选，提交后另立基线。旧登记保留历史用途。

2026-12-23 的 [第二份预登记](rt-data-v2/plan.json) 仅将工程 Edge 预期改为 159.0.4402.78，正式工单沿用原版本和独立批准流程。登记 SHA-256 为 `a78726acf3645962aea78054f1cfeee0785b1cb4c1b69e1a4d83965bd3639ef3`。登记引用原计划和原 336 条矩阵，原先所有设备、接电、计时、分组与偏移门槛继续生效。工程源配置、候选收据、CT 计划和 QA 封存须对应同一登记。实际设备与任一条不符就停止，不以运行结果反填预期。浏览器再次升级时须预先评审，另建登记、锁定摘要、隔离重建，旧运行不可续拼。

在主线根目录运行 `node --test reports/dual-qa/rt-registration.test.mjs` 检查防漂移措施。先核对登记和源配置，按 [CT 操作手册](README.md) 准备计划。以下各命令最后四个参数顺序相同。第一次使用的候选父目录下应已有 src/workshop 与 candidate.json，日志目录已有 pin.json 和 planCT.log，独立输出目录必须尚未存在。输出目录的上级须可写。

```powershell
$qaArgs = @($candidateParent, $logs, "reports/dual-qa/rt-data-v2", $independentOutput)
node reports/dual-qa/rt-seal.mjs @qaArgs
node reports/dual-qa/rt-fault.mjs @qaArgs
node reports/dual-qa/rt-controls.mjs @qaArgs
node reports/dual-qa/rt-review.mjs @qaArgs
node reports/dual-qa/rt-challenge.mjs @qaArgs
```

1. 在本次构建完成且任何计分运行开始前执行 seal，登记工程身份与已存在的证据目录。此处固化的是本轮提交、版本和批准前的工程模式。其他版须重审协议，不能沿用本次批准。
2. fault 在内存中编译独立的观察版模拟器，生成三组故障和恢复对照。前两项改隔离配置，第三项改独立实现副本。执行前后复查身份。模拟器用例不计入浏览器通关。
3. delay.log 对应的八组延迟实验执行后运行 controls。保留无派发、实收错误和正常匹配的差异。
4. 四套、压力、独立 X26 完成后执行 review。日志包含 steps.jsonl、current、history、lab、gallery、audit-对应套件、parallel18、independent41、review41 的同名 .log 文件及各主机的 *-timer.log。父目录保留 touch-check-env 和 touch-independent。逐组检查报告重出、封存计划、审计摘要、原件、时间、截图和轨迹唯一性。第六修订用 rt-oracle.mjs 对每一步重新判断，原件缺失或不符须人工核对。旧版保留其原报告与判据。
5. 原检查器结果 x26.log 和完整 review.json 就绪后，challenge 执行 24 组变异及正控。变异仅操作副本。独立检查的输出包含路径、摘要和故障定位，保留在私有目录。对同一批次重新审计时请把原 seal.json 复制到一个新输出目录，核实原始摘要，不得覆盖。异常退出、缺少任何必要文件或任一命令非零均不能作为通过。

## 历史批次

rt-data 保留首次独立预登记的原始字节。plan.json 的 SHA-256 为 `f38759f386555c29d712a12007971aacd71ffb226ff10ab2f645b6e80b914d12`。rt.json 为 41+104+18+24+41+90+18。跨组计数、原始文件和脚本不可互相代替。

旧版 159.0.4402.72 仅供复核。保留旧版私有副本、candidate.json、seal.json、归档脚本与原始日志。CT 按原接口省略 `--registration`，RT 第三个参数沿用 `reports/dual-qa/rt-data`。历史预登记不可用于新封存。新旧计划混用、实测版本漂移和原件缺失均会阻断。
