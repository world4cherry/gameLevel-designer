# 5.1 发题前的材料与预封存检查

仅供签发人和独立 QA。适用 [V01–V04](../../19-第五批AI无答案独立制关验证需求与验收.md)。运行根为 workshop，使用经复核的同一版本与锁定依赖。本文及下列集成工具均不向受试者分发。

**范围**　`check` 退出 0 表示登记、版本、包内容及封存关联有效。输出固定为 `scope=materials-only`、`release=false`。没有启动作者、赋予权限或宣告整场独立性的功能。当前未接入有全场证据的 AI 宿主，不得据此发题。

## 流程和信任边界

1. 集成者在独立登记侧按 [H10](../H10.md) 准备演练工单、绑定只读包。任务身份、摘要、批准与发放权限由外层保存。首交无父，返修只准发放经外部核对属于本人、同一验证链的直接父版，复查脱敏修改单。V03 还要人工核对素材、内嵌文字、示例、图片、可见命令、错误回显与参数是否含题解。文件一致性不能代替语义复核。
2. 单独的 5.1 检查要求反例编号按顺序为 n001、n002 等，仅下发条数与中性编号。原第四批演练及 E03 不改变语义。集成者不得使用现成反例或旧作者脚本帮助受试者。
3. QA 在自己的受控目录审核任务。用独立渠道取得 taskHash 和 kitHash，与实际原件交叉核对。在开通任何作者输入前，另存原始预期 JSON，严格使用 taskHash 以及 success、forbidden、observations、tolerances、additional、stop 六个非空字符串数组字段。后六项分别记录成功、禁止结果、观察量、容差依据、附加覆盖、停止条件。即使某项不适用，也写明原因。QA 自行核实内容和范围，不能通过格式检查推断覆盖充分。
4. QA 将私有原件从标准输入交给 seal。保管原件、事件时间和输出，单独移交脱敏封存文件及通过可信渠道固定的文件 SHA-256。签发人不得从收到的未知文件自行推算期望摘要。摘要用于字节比对，不能证明签发人身份或可信时间。改动材料后重新预封存，禁止事后补封。
5. 集成者执行 check，留存原始结果及时间。该检查重算公开清单、实际材料与预算、工单摘要、基座与双包，检查有效期、撤回、拒收、尝试、已接收、封存身份、独立摘要与时间。同工单已有交件尝试时不能追认。登记侧查不到外部输入，仍须用外层记录证明首次开放在封存之后。
6. 环境组和独立 QA 在工具外确认宿主身份、上下文、网络、全部挂载与工具、保留的模型可见请求和回复、图片送达、撤销与会话停止措施。不得仅凭工作区 Agent、客户端自报或环境变量放行。执行方独占工单，开始前复查登记，状态变化立即停止输入并保留证据。工具进程离线，不会主动查询宿主的撤销记录。具体通道及审计见 [CHANNEL](CHANNEL.md)。
7. 后续获准制作且收件后，QA 还须在集成开跑前独立绑定实际对象、交付、批准、双包和矩阵，保留等效映射及原封存，沿用 H10.6 的原始轨迹复核和独立回执。材料检查不能替代运行回执。

## 命令

以下示意使用 Bash，变量均由实际负责该步骤的可信操作员提供。QA 的私有原件和输出位于作者挂载范围之外。使用新文件，禁止覆盖旧证据。

~~~bash
# 独立 QA，未成功退出不得移交
set -eC
node --import tsx tools/author-admission.ts seal "$task" "$kit_hash" < "$private_plan" > "$seal"
sha256sum "$seal"
# 集成者，qa_pin 由 QA 独立交接
node --import tsx tools/author-admission.ts check "$registry" "$task" "$kit" "$kit_hash" "$seal" "$qa_pin" > "$report"
~~~

## 不发题的复验

可用 [中性探针](../experiments/admission-probe.mjs) 在全新隔离副本检查集成行为。测试不包含创意、关卡文件或正式作者，禁止传入既有任务目录。先完成三构建、类型检查和演练批准。Windows 与 WSL 分别使用相同实物在本系统下的路径。独立 QA 只对中性目标执行上面的封存，公开输出放在 probe 目录的 qa-seal.json。各根不得重叠。

~~~bash
node --import tsx experiments/admission-probe.mjs prepare "$probe" "$approval"
# 暂停，独立 QA 核对 identity.json，完成预封存，交接 qa_pin
node --import tsx experiments/admission-probe.mjs check "$probe" "$approval" "$qa_pin"
# 以下一条在受控 Linux 环境执行，使用签发人提供的摘要
bash experiments/channel-probe.sh "$runtime" "$channels" "$probe/kit" "$kit_hash"
# 回到原签发环境核对实际审计和时序，撤销探测工单，复查已不可用
node --import tsx experiments/admission-probe.mjs finish "$probe" "$approval" "$qa_pin" "$channels/audit-public"
~~~

故障中断时保留全部目录与命令退出码，签发人按 H10 原流程撤销未关闭的探测工单。重新执行使用新目录。每次另存 sealed bytes、材料检查、通道摘要、首败及关闭状态，原始输入输出只供受控复审，公开报告不得抄录私有内容。
