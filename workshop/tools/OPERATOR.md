# M1 操作员手册 · 关卡生产与回归

适用 Node 24、Windows PowerShell 及已安装的 Microsoft Edge。所有步骤都从本文指定的工作目录执行。示例仅使用已交付的 lab@1，正式关卡不改动。

- **独立操作包** 以含 README.md 的 author 为工作目录。已带锁定的工具、依赖、公开样例和双构建，直接运行。只把输出写到 data、selfcheck 和 evidence 内，禁止修改 public、tools、依赖或双构建。
- **源码** 以 workshop 为工作目录。全新检出运行 `npm ci`、`npm run check`、`npm run build`。运行 `npm run operator-kit` 生成同一版本的独立包，切换到它打印的 author 路径执行下节。已有制关交接工具见 [DELIVERY](DELIVERY.md)，独立操作包无需该文件。
- 命令成功退出码 0。遇到错误检查非零退出码、字段路径及消息。测试即使失败也保留本次运行目录，复测新开目录。不得删除失败证据。示例输出已存在时改用新操作包。

## 独立演练

先查询能力，基于已有原件初始化完整工作副本，然后校验。公共对象编辑示例仅生成临时配置，不会发布或覆盖原件。

```powershell
npm run workshop -- --help
npm run workshop -- list object 书本
npm run workshop -- init --from public/levels/lab/1 --out data/levels/lab/1
npm run workshop -- validate --dir data/levels/lab/1
npm run workshop -- edit public/examples/level.json public/examples/edits.json selfcheck/edit.json
```

预览使用随机本机端口。打开打印的链接，确认出现画布，按 Ctrl+C 关闭。无人值守时可由进程管理工具启动该命令、实际请求 URL 并仅关闭自己启动的预览进程。截图命令会自行启动临时服务和 Edge，等待正式播放器就绪后保存 PNG，退出即关闭。

```powershell
npm run workshop -- preview --id lab --revision 1
npm run workshop -- screenshot --id lab --revision 1 --width 390 --height 844
npm run workshop -- test --id lab --revision 1 --mode touch --case solution --seed 42
npm run workshop -- test --all --scope sample
```

全量 sample 遍历该独立包内全部练习内容，执行鼠标和触摸正反例，不能计作正式三关。每次测试首行打印 evidence/suite-… 路径，包含计划 plan.json、逐组 index.json、日志、report.json 与 report.md。用其相对路径复核，报告会另存 audit 子目录。每局子报告包含设备、输入、期望和实际、原始轨迹、截图、构建及内容摘要的引用。测试只能通过浏览器操作。

```powershell
$run = (Get-ChildItem evidence -Directory -Filter 'suite-*' | Where-Object { Test-Path "$($_.FullName)/plan.json" } | Sort-Object CreationTime -Descending | Select-Object -First 1).Name
npm run workshop -- report --run "evidence/$run"
npm run workshop -- build --scope sample
npm run workshop -- restore --from public/levels/lab/1 --out selfcheck/restored/levels/lab/1
npm run workshop -- diff --from data/levels/lab/1 --to selfcheck/restored/levels/lab/1
```

构建命令从已编译正式包和校验过的外置内容生成独立静态 site 目录及目录外 site.tsv。以 site 为站点根目录访问打印的 entry，不能直接双击 HTML。diff 成功表示完成比较，核对 equal 与 changes。恢复结果应为 equal=true。需验证恢复版时在 test 后追加 `--levels selfcheck/restored/levels`。

故意制造无效输入仅在 selfcheck 中操作。以下命令最后一步应返回非零并指出错误字段。再次 init 到已有目标也应被拒绝。

```powershell
npm run workshop -- init --from public/levels/lab/1 --out selfcheck/bad
$level = Get-Content selfcheck/bad/level.json -Raw | ConvertFrom-Json
$level.objects[0].position[0] = 'bad'
$level | ConvertTo-Json -Depth 100 | Set-Content selfcheck/bad/level.json -Encoding utf8
npm run workshop -- validate --dir selfcheck/bad
```

## 集成目录示例

仅在源码的 workshop 目录运行。回归清单在 tools/suites.json，按版本列出，禁止根据文件是否齐全推断范围。新增正式修订须同步维护清单。单关使用 --id 和 --revision，默认 touch，明确 --mode both 可运行双输入。回放允许显式种子和 --timeout-ms。--all 默认双输入，--mode mouse 或 touch 是诊断子集，不抵扣正式验收。

```powershell
npm run workshop -- list
npm run workshop -- validate --dir ../production/levels/L01/6
npm run workshop -- preview --id L01 --revision 6
npm run workshop -- screenshot --id L02 --revision 6
npm run workshop -- test --id L03 --revision 6 --mode both --seed 43
npm run workshop -- test --all
npm run workshop -- test --all --scope history
npm run workshop -- test --all --scope lab
npm run workshop -- test --all --scope gallery
npm run workshop -- build --scope current
```

源码目录下的 `test --all` 默认运行 current。当前为三关第 6 修订，逐关执行双输入反例、三轮正向和触摸偏移，共 41 局。history 单独核对第 1–4 修订共 104 局。两组均用 1280×720 鼠标和 390×844 触摸。第 5 修订为外置挡栏体验稿，不列入这两个范围。

lab、gallery、sample 的历史脚本使用固定手机像素，全量时两种输入都使用原始 390×844 视口，单独鼠标回放这些夹具也要加 `--viewport 390x844`。独立操作包只附 lab@1，继续使用 `--scope sample`。实验场没有作者解法，使用 node tools/interaction.mjs、node tools/view-review.mjs、node tools/oblique.mjs、node tools/desk-drag.mjs 独立断言。基座使用 npm run test:browser，正式包与观测版对照使用 node tools/observe-check.mjs。底层 replay 的 --all 仍表示遍历原始目录，详见 REPLAY.md。

**候选升级**　先退出旧预览、工作台和分享服务，备份原档案与证据，再按新候选重新构建、测试并登记运行目录。保留旧报告与意见，其结论仅对应原版本和构建。新服务启动后核对 v6，重新生成试玩链接。旧地址不会自动指向第 6 修订。详见[工作台手册](../workbench/README.md)。

制关数据按 levels/标识/修订 存放。init 与 restore 要求完整源目录及全新输出目录，外部模型需并列 models。edit 接受已有 Level 和操作数组，按顺序处理 add、clone、update、remove，返回新修订的单个 Level。正式交付需同步解法、作者反例、版本与资源清单，再执行 validate。静态构建必须包含导航所引用的全部目标。任何自检结果均不产生独立 QA 或负责人签收。
