# 从待验交件到可复核的批准集合

本入口仅用于 H10 隔离演练，需在 workshop 目录运行。作者区无批准权限。生产版授权、B 类扩展、C 类基座调整和人工签收均不由这条命令执行。

## 选版与批准

取签发时基座的完整批准号，使用工作台接收清单的 proof 选择不可变副本。集成者单独核定成员顺序、默认键、判类依据、公开反例和合集预算。下表列出决定文件的字段。可运行例子见 [h10-approval.mjs](../experiments/h10-approval.mjs)。

| 字段 | 含义和拒绝条件 |
|---|---|
| label / actor / source | 以小写字母开头的批名（后续可含小写字母、数字、短横线，最多 64 字符）、集成人与限额来源。一个接收库内相同批名只允许相同决定复查 |
| base / previous | 签发时的基座批准号。首批 previous 填 null，后续填直接前一合集批准号。返修任务的 parent.approval 必须是这一批的完整批准号。被沿用的交件不得替换 |
| defaultKey / collection | 默认修订必须在集合内。合集必须声明非负安全整数逻辑字节上限。责任人未核定上限时停止。各关计入运行文件和引用模型，合集对共享模型计一次 |
| members | 非空有序数组，每个 ID 只能选一版。每项包括 key、proof、classification、reason、negative、random、limits |
| classification / reason | 记录独立判类及理由。A 类须复用签发的双包和工具来源。B 类退回请求专项授权，C 类记作基座缺口。禁止通过修改字母掩盖缺口 |
| negative / random / limits | 公开反例按冻结 acceptance.cases 顺序列全，random 为布尔值。limits 允许 installation 与 level 字节上限。签发已有限额的字段必须精确一致。未定的单项可省略，仍计量 |

```powershell
node --import tsx tools/handoff-approval.ts approve <接收库> <决定.json> <第一个签发包> <第二个签发包>
node --import tsx tools/handoff-approval.ts verify <批准号>
node --import tsx tools/workshop.ts test --all --approved <批准号>
```

一个成员对应一个原签发包目录，传参顺序与 members 一致。以注册的实际接收时间核查任务有效期。初次成功输出批准号。核对 evidence/approved 下的 handoff.json、approval.json 和接收库 h10-approved/batch-批名/record.json。前两者受批准号对应的文件清单保护。独立保存批准号，复核时明确指定。记录含时间、执行者、授权、来源、交件、计量、范围及矩阵摘要。原任务、签发包、作者全检原件与接收库仍需按批准号和摘要另存，不能靠恢复站点取代。

计量失败在归档前拒绝。索引只在完整复核后以目录改名发布。中断可能遗留未发布的临时目录或完整归档，复演前保留原件，按批准号核对，不据此推断已建批或已签收。此入口不提供多人抢占同一接收库的事务保证，应单写者串行使用。不同批次的合并、人工阶段和生产统计仍由原台账和后续流程处理。

## 恢复和回退

```powershell
node --import tsx tools/handoff-approval.ts publish <批准号> <全新的试玩目录>
node --import tsx tools/handoff-approval.ts restore <批准号> <全新的恢复目录>
```

只使用与原站、接收库、证据库和决定库分离的新目录，禁止在旧站下创建子目录。publish 只提取纯站。restore 重建工具、依赖锁、双包、数据、批准链、历史身份和基座归档。在恢复目录的 workshop 下用离线缓存执行 npm ci --offline，重新 verify 原批准号，核对原批准清单、计划和矩阵，再按原方案复测。回退时用旧批准号输出到另一个空位置，并核对旧站的逐文件摘要。命令不会切换线上流量、修改旧链接或继承旧决定。缺包、不同内容占用相同修订、错误前版及旧目录覆盖都应中止。

## 两版合集演练

在 [H10 操作流程](../H10.md) 的两个初版 receive 后运行 `node --import tsx experiments/h10-approval.mjs <演练根> new <基座批准号>`。将 decision-new/result.json 的 id 作为两个返修 issue 和 receive 命令末尾的附加参数。两次返修接收后运行同一演练命令，把 new 改为 repair。验证 lab@101 沿用、gallery@101 变为 @102、拒绝路径、复原旧版站点、修订冲突与已受理资料不变。示例限额只针对这两组固定材料，不能套用到其他任务。原 3.7 单版复演仍可单独执行。
