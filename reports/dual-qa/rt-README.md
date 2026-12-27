# 双轨专项实时独立复算

从主线根目录运行。QA 使用已封存的 336 条实时试验清单、原四套计划摘要、启动日志、候选文件以及每局原始记录。仅供内部审计。不得随玩家、作者包或无答案工具包分发。「通过」不授予签收或正式发布权限。

## 作者交付专项 v6

2026-12-26 13:50:56 UTC 新增 [v6 独立预登记](rt-data-v6/plan.json)，SHA-256 为 `49e3e3e15a8c28727b0bb9fca6bb14ee336e1e124337ca66e6a9dfe413f81965`。仅用于 [作者交付专项](../../29-AI作者交付体系验收标准.md) 当前工程 CT。基线为 `main` 的 `c667e3bb3f9c3ff2236c03a53f73e61a9647cb7b`，`dirty=true`。逐级验证 v5 至首份登记，沿用三关第 6 修订的 9 份输入摘要、全部矩阵、顺序及门槛。工程 Edge 为 `159.0.4402.78`，正式批准版本保留 `159.0.4402.55`。收据中接电和计时字段记录既定要求，不能证明实际供电或取得计分资格。336 条 RT 仅核验登记，暂缓实跑。

**封存范围**　源主线与隔离副本必须为两个独立的 `main` 工作树。在两边分别按 `git --no-optional-locks status --porcelain=v1 -z --no-renames --untracked-files=all` 取得全量文件路径。使用 Git 的相对路径和正斜线，由 NUL 分隔，去掉每条开头的两个状态字符和一个空格。日志目录的 `pin.json` 为 UTF-8 数组，每项包含路径 `name` 和对应文件原始字节的 SHA-256 十六进制值 `sha`。每条路径出现一次。封存时独立核对主副本路径、两侧文件字节和清单本身的摘要。文件缺失或任一方多出变更都要停止。

登记中的 38 条 `requiredChanges` 是最低必需变更，覆盖 01、02、05、06、21、28–30 号文、公开作者入口与手册、查询和诊断实现、QA 脚本与登记。所有额外变更也必须纳入，不套用 v5 的路径筛选。验收报告和证据回填留到封存完成后，保留原副本、清单、登记、独立封存及当时脚本。任何工程返修都要用新目录重新封存。

**离线检查记录**　Windows x64、Node.js v24.16.0，`node --test reports/dual-qa/rt-registration.test.mjs` 修改前 18/18，修改后 24/24。新增检查覆盖登记继承与字节篡改、主副本和清单的漏项与重复、两侧文件内容漂移、候选收据、CT 计划与独立封存的错误身份。详见 [CT 操作步骤](README.md#作者交付专项-v6-受控工程复演)。这些检查未运行浏览器、接电计分或正式审批。

## 版本登记与交接

2026-12-26 的两份新登记绑定主线 `bad2695358d081040821f8733a38bf33e9c67dcb`。执行前明确选择受测版本。两者都保留工程 Edge 159.0.4402.78、336 条矩阵、顺序、原时限、输入偏移和接电核验。正式批准环境仍为另一版本。使用相同的独立 QA 脚本核验两份候选，不能向干净受测副本写入新登记或其他补丁。

| 登记 | 提交状态与文件 | 登记文件 SHA-256 |
|---|---|---|
| [v4 主线重建](rt-data-v4/plan.json) | main，dirty=false。日志目录的 pin.json 为 UTF-8 空数组 `[]` | `f7735c782a7b391e3a4ba2880d70b01136d40d95429707c63c3be82a66cb5e1e` |
| [v5 三维相机工程候选](rt-data-v5/plan.json) | 同一提交，dirty=true。pin.json 逐一列出隔离副本 Git 工作区的所有变更路径与文件摘要，包括新增文件。每项使用 name、sha 字段 | `3d2d78c047502e056f27f2d1d60e5110e3091b871d78e10ca17c3a69208e4ecd` |

每个候选单独准备副本、日志、工程收据与审核目录。先生成 planCT.log、候选收据和 pin.json。封存时计划目录必须仅有 plan.json。封存后再开始三轮逻辑验证、CT、附加组和实时计分。CT 的 --registration 和实时脚本的登记目录必须相同。收据、工作树、计划与封存均校验对应的提交和 dirty，工程候选的变更目录应按 `git -c core.quotepath=false status --porcelain -uall` 展开到文件。主线和相机不得共享成绩，任何失败保留首轮并用新目录重做。v5 的三关正式回归仍用原第 6 修订，新增相机对照测试单独登记。

v5 新封存时，在保留完整改动的源主线运行 `rt-seal.mjs`。源主线与受测副本须是两个独立的 main 工作树，提交均为 `bad2695`。检查器从源主线另读 Git 变更，逐项比对副本、pin.json 与两边文件摘要，并核对镜头协议、投影、绘制、交互、审计和对照入口是否齐全。输入包括工程改动、01／02／05／21／25–27 号文、两个专项的脚本及登记。缓存、采集图、运行记录和后补验收报告留在证据目录，不复制进候选。v4 的干净副本仍用空清单。复算已封存轮次时，按该轮 seal.json 的 checks 使用当时冻结的脚本。

[第三份登记](rt-data-v3/plan.json) 仅绑定主线 `06b631f` 和当时未提交的快照。复核旧轮次时沿用当时登记和冻结脚本。

2026-12-23 的 [第二份预登记](rt-data-v2/plan.json) 仅将工程 Edge 预期改为 159.0.4402.78，正式工单沿用原版本和独立批准流程。登记 SHA-256 为 `a78726acf3645962aea78054f1cfeee0785b1cb4c1b69e1a4d83965bd3639ef3`。登记引用原计划和原 336 条矩阵，原先所有设备、接电、计时、分组与偏移门槛继续生效。工程源配置、候选收据、CT 计划和 QA 封存须对应同一登记。实际设备与任一条不符就停止，不以运行结果反填预期。浏览器再次升级时须预先评审，另建登记、锁定摘要、隔离重建，旧运行不可续拼。

在主线根目录运行 `node --test reports/dual-qa/rt-registration.test.mjs` 检查防漂移措施。先核对登记和源配置，按 [CT 操作手册](README.md) 准备计划。以下各命令最后四个参数顺序相同。第一次使用的候选父目录下应已有 src/workshop 与 candidate.json，日志目录已有 pin.json 和 planCT.log，独立输出目录必须尚未存在。输出目录的上级须可写。

```powershell
# $registration 由 CT 操作手册选定，与该批次预检使用同一目录。
$qaArgs = @($candidateParent, $logs, $registration, $independentOutput)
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
