# M0 数据契约 · v1

本目录是受保护的基座，不属于制关写区。五个 `*.schema.json` 是 JSON Schema draft-07；`$id` 用作离线标识符，不访问网络。第三方工具应将五份同时按 `$id` 注册（共用 Solution 的 ID、修订、种子与输入定义），再做引用和语义校验；只用 Schema 不等于完成联调。`validate.ts` 适用于 Vite 和 tsx，不导入 Node 文件 API、解法实例、断言库或测试数据。`cli.ts` 仅 Node 使用。

## 重现（在 workshop 目录安装锁定依赖后）

```sh
npx tsx contracts/cli.ts Capability contracts/registry.json
npx tsx contracts/cli.ts Level contracts/examples/level.json
npx tsx contracts/cli.ts Solution contracts/examples/solution.json contracts/examples/level.json
npx tsx contracts/cli.ts Acceptance contracts/examples/acceptance.json contracts/examples/level.json
npx tsx contracts/cli.ts Report contracts/examples/report.json contracts/examples/level.json contracts/examples/acceptance.json
npx vitest run contracts/validate.test.ts --reporter=verbose
```

错误演练：`npx tsx contracts/cli.ts Solution contracts/examples/level.json contracts/examples/level.json` 必须退出 1，stderr 含 `Solution /levelId E_REQUIRED`；正常退出 0。Vitest 为每类构造有效、错字段、未知主版本样本并测试交叉引用；随目录附带的 Level 是产品 §5 原文，工作区有基线时对照原文检验。所有 examples **只测数据契约**，不是独立验收、输入回放或性能证据。示例 Report 标记未测，零哈希是占位符，不纳入验收。

## 接口与边界

`validate(name: string, data: any, level?: any): void` 成功不改输入，失败抛 `ContractError`（`protocol`、JSON Pointer `path`、`code`）。`name` 大小写敏感。主版本均必填 `schemaVersion: 1`。`default` 为作者和引擎提供约定，不会填补缺失的必填字段或静默迁移。未知主版本 `E_VERSION`：保留原文，建立新修订，按已批准映射显式迁移再复测，禁止单改版本号跳过迁移。结构错误码为 `E_` 加 Schema 关键字大写，如 `E_REQUIRED / E_TYPE / E_ENUM / E_MINIMUM / E_ADDITIONALPROPERTIES`；引用、重复、依赖与冲突分别为 `E_REF / E_DUPLICATE / E_DEPENDENCY / E_CONFLICT`；文件错误 `E_FILE`。

- **Capability**：单条与内置目录解析，数组作为封闭目录检查重复、未知引用、依赖环和冲突。`id@version` 不覆盖更新；描述符不能注册可执行代码。`parameters` 按类型、单位、默认值及范围描述，`default:null` 表示必须显式填写；实际可执行字段以 Level Schema 为准。七类内置能力及程序化几何来源见 `registry.json`；内部使用标识不授予第三方发布权。`railway@1` 和 `rock@1` 是产品示例的 `studio@1` 和 `ball@1` 兼容别名，不含专关行为。
- **Level**：米、千克、秒，Y 向上、XZ 拖动，全尺寸三元组、球等径。初始内置能力省略 `version` 表示 1；物体默认尺寸 `[1,1,1]`、颜色 `#ff784e`、质量 1、摩擦 0.6、弹性 0.2、阻尼 1、锁旋转；对象与区域共用 ID 空间。M0 只接收 §5 顺序的 HOLD(ALL(非空有效、全部释放、指定区计数为零))，三项同标签。固定 1/60 秒，物理后先标记失效/复位，再采样、判条件、连续计时、单次结算和反馈；暂停冻结，中断清零。检测按碰撞体相交、按对象去重，不以中心点代替。Schema 不证明运行时实现了这些行为。
- **Solution**：与后两种文档一样，必须提供第三参 Level（`E_CONTEXT`），核对 `levelId/revision/seed`。按顺序 `click/down/move/up/wait`，等待不带位置，其他动作只能给对象 `target` 或屏幕 CSS px 的 `x,y`。按下后方可移动、抬起；标准解不留悬空按压。`durationMs`、单步和全局 `timeoutMs` 都显式填写。预算不足是可执行的超时负例，不能判 Schema 错；执行器必须按真实时钟判超时失败。连续移动由输入端插值，T02 的实际轨迹、时长和命中另行留证。
- **Acceptance**：单文件只有一种 `source`（`author` 或 `independent`），`initial:reset`，可空步骤或保持按下，`observeMs` 观察；`expected.raw` 为原始数值/布尔量，数值按绝对容差、布尔量精确匹配，另验 `settlements`。缺量不可通过。该标记不能代替独立仓库权限隔离。
- **Report**：一局一条。`caseId` 可为执行器的解法/故障实验编号；反例报告用 `validateCaseReport(report,level,acceptance)` 或 CLI 第四个参数额外校验用例归属。`input` 是实际输入记录，可带对象 `target/hitId` 或空命中 null。允许保留运行器扩展观测量；不执行其中内容。通过要求非空证据路径及空错误码，其余结果给错误码。`manual` 和 `failures` 是字符串历史，不得因重试删除。校验器不访问证据文件、不重算构建清单、不复判结果、不代签；集成和独立测试需核实路径、哈希、真实输入与原始量后再作阶段结论。
