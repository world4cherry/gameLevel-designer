# R10 实施 1–3 · 拟提交清单

以 fd7d8da 为基座。共 93 个文件，新增 38 个。所有路径相对仓库根目录，A 为新增，M 为修改。清单覆盖本次实现与此前待提交的方案文件。尚未暂存或提交。各组有关联，整体验收针对合并后的候选。

## 01 · docs(r10)：确认实施前三批的需求、验收范围与团队交接

保留 M1 成果确认，明确 E01–E10、阶段限制和未授权范围。 共 9 个文件。

~~~text
M 01-产品需求.md
M 02-验收标准.md
M 05-后续工作任务计划.md
M 06-游戏开发团队.md
M 11-R10游戏生产复用能力需求规格.md
M 12-R10游戏生产复用能力验收标准.md
M 13-R10游戏生产复用能力开发计划.md
M README.md
A reports/r10-plan-review.md
~~~

## 02 · feat(contracts)：校验七类能力装配并接入受控规则谓词

核对声明、参数与运行语义，拒绝未知版本、循环依赖及冲突，生产装配不含测试谓词。 共 14 个文件。

~~~text
M workshop/capabilities/rules.ts
M workshop/contracts/Level.schema.json
M workshop/contracts/README.md
A workshop/contracts/assembly.ts
M workshop/contracts/author.ts
A workshop/contracts/e02.test.ts
A workshop/contracts/errors.ts
M workshop/contracts/m1.test.ts
A workshop/contracts/predicates.test.ts
A workshop/contracts/predicates.ts
A workshop/contracts/testing/e02.fixture.ts
M workshop/contracts/validate.ts
M workshop/engine/types.ts
M workshop/engine/world.ts
~~~

## 03 · feat(player)：从站点加载导航并记录输入、物理步与绘制证据

保持发布入口字节，增加逐对象观测与回放核验，保留旧版打开路径。 共 19 个文件。

~~~text
M workshop/player/diagnostics.ts
M workshop/player/gallery.ts
M workshop/player/input.ts
M workshop/player/main.ts
A workshop/player/navigation.test.ts
A workshop/player/navigation.ts
M workshop/player/resources.ts
M workshop/player/stage.ts
M workshop/player/style.css
M workshop/tools/observe-check.mjs
A workshop/tools/observe-r10.test.ts
A workshop/tools/observe-r10.ts
A workshop/tools/offset.test.ts
M workshop/tools/publish.test.ts
M workshop/tools/publish.ts
M workshop/tools/replay-browser.ts
M workshop/tools/replay.ts
M workshop/tools/serve.mjs
M workshop/tools/site-check.mjs
~~~

## 04 · feat(production)：校验素材来源、完整交付与去重预算

区分草稿与正式交件，拒绝过期派生数据、缺失许可、模型错配及预算超限。 共 4 个文件。

~~~text
A workshop/tools/intake-assets.ts
A workshop/tools/intake-pins.json
M workshop/tools/production.test.ts
M workshop/tools/production.ts
~~~

## 05 · feat(tooling)：提供离线生产包和受限操作员会话

从源材料生成预览、资源清单和自检，保存操作凭据。 共 9 个文件。

~~~text
M workshop/tools/DELIVERY.md
M workshop/tools/author-run.mjs
M workshop/tools/handoff.mjs
A workshop/tools/isolated-author.sh
A workshop/tools/kit-launch.mjs
A workshop/tools/kit-pack.mjs
A workshop/tools/kit.ts
M workshop/tools/operator-kit.mjs
A workshop/tools/permission-check.mjs
~~~

## 06 · feat(release)：按批准范围发布、核对逐局证据并恢复原包

绑定范围、计划、双包与执行号，重验截图、轨迹和实收偏移，防同修订交付冲突。 共 8 个文件。

~~~text
A workshop/tools/approval.ts
A workshop/tools/release.test.ts
A workshop/tools/release.ts
A workshop/tools/review-policy.json
A workshop/tools/review-scope.json
M workshop/tools/runs.ts
A workshop/tools/trace-audit.ts
M workshop/tools/workshop.ts
~~~

## 07 · feat(workbench)：分开核验作者、集成和独立结果并支持跨快照对照

按时间识别最新完整运行，区分失败与缺证，保护原批决定、旧站与导出。 共 22 个文件。

~~~text
M workshop/workbench/README.md
A workshop/workbench/catalog/approved.test.ts
A workshop/workbench/catalog/approved.ts
M workshop/workbench/catalog/audit.ts
A workshop/workbench/catalog/author.ts
M workshop/workbench/catalog/index.test.ts
M workshop/workbench/catalog/index.ts
A workshop/workbench/catalog/intake.test.ts
A workshop/workbench/catalog/observation.test.ts
M workshop/workbench/catalog/snapshot.ts
M workshop/workbench/inspect/Inspector.tsx
M workshop/workbench/inspect/overlay.ts
M workshop/workbench/records/store.ts
M workshop/workbench/server.ts
M workshop/workbench/share/archive.ts
M workshop/workbench/share/host.ts
M workshop/workbench/shared/types.ts
M workshop/workbench/start.ts
M workshop/workbench/ui/common.tsx
M workshop/workbench/ui/evidence.tsx
M workshop/workbench/ui/main.tsx
M workshop/workbench/ui/runtime.ts
~~~

## 08 · feat(metrics)：保留首败、退回和人工介入并重算生产指标

按任务还原跨时区时间线，区分完整与局部重试、未知费用及未完成项。 共 2 个文件。

~~~text
A workshop/tools/ledger.test.ts
A workshop/tools/ledger.ts
~~~

## 09 · test(r10)：补充跨目录验收、体验复核与候选交付记录

登记复现步骤、证据指针、问题整改与复审边界。排除运行产物、临时区和私有材料。 共 6 个文件。

~~~text
A reports/r10-acceptance.md
A reports/r10-commits.md
A workshop/R10.md
A workshop/experiments/r10-browser.mjs
A workshop/experiments/r10-input.mjs
A workshop/experiments/r10-package.mjs
~~~
