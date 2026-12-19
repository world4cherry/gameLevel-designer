# 互动游戏工坊 · 基座开发手册

R07/R08 统一入口见[操作员手册](tools/OPERATOR.md)。`npm run workshop -- test --all` 依照明确的版本清单测试当前正式三关，历史、样例、实验场、基座与发布检查分开执行。结果边界和复现命令见[专项验收报告](../reports/m1-tools.md)。

M1 研发先行，M0 保留原验收状态。按[当前任务计划](../05-后续工作任务计划.md)执行。使用[契约与对象编辑命令](contracts/README.md)查询七类能力、编辑并生成新修订。在本目录执行以下命令。

```powershell
npm ci
npm run check
npm test
npm test -- --mode observe
npm run build
npm run test:browser
```

最后一条命令使用系统 Edge、独立临时浏览器配置和两条随机本机端口。开发证据写入 `evidence/basics-<时间戳>`。运行前必须从同一源码构建两套包。只读观测由测试包提供，在暂停对话框中可点「单步」。轨迹在初始帧之外保留最近至少 3600 个物理步，长局需按 tick 分段采样。测试范围和限制见[首轮报告](../reports/m1-basics.md)。

手动预览默认使用 4183/4184。[通用回放器](tools/REPLAY.md)自动启动临时服务。完整浏览器回归时不要设置 `BROWSER_CASE`，它只用于按名称复测单项。最新结果见[制关前检查](../reports/m1-preflight.md)。

## 公开交付与回放

```powershell
node --import tsx tools/replay.ts
node --import tsx tools/replay.ts --all --mode touch
node --import tsx tools/replay-smoke.ts
node tools/handoff.mjs
```

集成者在双构建完成后执行最后一条。它在仓库的 `.cache/m1-handoff-随机串` 下创建全新副本，输出目录、受保护清单和 `receipt.json`。仅将其中的 `author` 目录复制到新会话独享的工作区，保留只读属性，核对 `public.tsv`。使用 Node 24 和锁文件中 Vite 使用的 esbuild 打包公开命令。每次运行会验证查询、对象编辑、选材、派生清单、预览、受限写入和前后哈希。演练材料只放在 selfcheck，data/levels 与 data/models 初始为空。[交付模板](tools/DELIVERY.md)列出版本、封面、资源、自检、初次失败、退回和回滚记录。每次交付用独立目录，回放的 `--levels` 指向该副本的 data/levels。

权限边界包含只读文件和受 Node 权限约束的命令。手动启动的其他进程仍受操作系统账号权限约束。制关会话不开放集成仓或 QA 写区。独立 QA 从自己的只读封存副本复核，只接收对应修订和原始观测。以下旧版 M0 记录保留当时的端口及限制。

## 历史记录 · M0 生产手册

这是通用播放器的最小验证剖面，不是七关成品。受控能力范围和错误码见 [五协议手册](contracts/README.md)。V0.2 四份中文原文是唯一产品与验收基线；本手册不改阈值。Node 24.16.0、npm 11.13.0、Windows、系统 Edge。工程、制关与独立 QA 是并列的三个 Git 仓库。以下在 workshop 下用 PowerShell 运行，安装前确认锁文件随源码一同检出。

```powershell
npm ci
npm run check
npm test -- --reporter=verbose
npm run build
# 创建外置证据目录、登记正式和测试清单；已封存清单只准 CHECK，不得重写
New-Item evidence -ItemType Directory -Force
node tools/hash.mjs dist evidence/release.tsv
node tools/hash.mjs dist-test evidence/test.tsv
npm run preview
```

保持服务运行。正式版 http://127.0.0.1:4173/?id=lab&v=1 ，切到 v=2 可看数据增量；只在本机访问。4174 是同源测试包，仅测试者使用。可设 `$env:LEVELS` 指向外部 levels 绝对目录。服务只提供构建和白名单关卡文件，不提供解法、反例、日志、源码。移动部署需另设可信 HTTPS 静态站点，网站根放 dist 内容，另挂 `/levels/<id>/<revision>/level.json`；启用 gzip，勿复制整个工作区。正式版没有 observe。切换与重置采用整页重载，M1 再引入同页销毁。

## AI 自检（另一终端）

```powershell
# 查询 14 个版本描述、生成新数据草稿（只在制关者的隔离副本操作）
node -e "console.table(require('./contracts/registry.json').map(({id,version,category})=>({id,version,category})))"
node -e "const fs=require('fs'),d='../production/levels/draft/1';fs.mkdirSync(d,{recursive:true});for(const file of ['level','solution','acceptance']){const v=require('../production/levels/lab/1/'+file+'.json');v[file==='level'?'id':'levelId']='draft';fs.writeFileSync(d+'/'+file+'.json',JSON.stringify(v,null,2),{flag:'wx'})}"
npx tsx contracts/cli.ts Level ../production/levels/draft/1/level.json
npx tsx contracts/cli.ts Solution ../production/levels/draft/1/solution.json ../production/levels/draft/1/level.json
npx tsx contracts/cli.ts Acceptance ../production/levels/draft/1/acceptance.json ../production/levels/draft/1/level.json
# 打开 http://127.0.0.1:4173/?id=draft&v=1 无需重建
npm run replay -- 1
npm run replay
node tools/browser.mjs
```

生成示例是命令行复制，不是任意玩法生成器。示例任务「球完全移出条纹区，松手保持半秒」。增删对象同步三个引用文件、版本、种子，修改 size/physics/color/tags 后重校验。模板 studio@1 的桌面顶面为 y=0、相机正交、世界中心边界 x±4、z±3.5、y[-3,10]；检测区按全尺寸，默认提供无显式固定物体时的地板。M0 交互文案、导航、回放器固定为实验样板；回放参数是 lab 的修订号，M1 扩展为任意 ID 和命令。M0 运行时没有按关卡 ID 决定行为或胜负。基座测试器只比较 inZone 和结算次数；独立测试者另用真实几何复算，不能用自检替代。

replay 输出 `evidence/replay-时间戳/`：每局 .json 是可复校报告、.frames.json 含物理步、.png 是截图。50ms 超时用例必须报告失败 E_TIMEOUT，测试器只有检出它且其余断言满足才退出 0。浏览器检查输出 `evidence/browser-时间戳/results.json` 和屏幕截图；冷启时间是实测数据，不在命令内宣判 D02。校验、构建、非预期回放失败退出非零。反例报告示例：`npx tsx contracts/cli.ts Report <报告路径> ../production/levels/lab/1/level.json ../production/levels/lab/1/acceptance.json`。保留每轮失败，按原种子重跑。不得对测试包暴露的状态写入。

## 归档及回滚（集成者）

```powershell
$env:CHECK='1'
node tools/hash.mjs dist evidence/release.tsv
node tools/hash.mjs dist-test evidence/test.tsv
Remove-Item Env:CHECK
git archive -o ../runtime-m0.zip f5865ed
git -C ../production archive -o ../data-m0.zip 8517914
# 不覆盖既有工程，在全新目录检出同一对提交
New-Item ../restore -ItemType Directory
git clone . ../restore/workshop
git -C ../restore/workshop checkout --detach f5865ed
git clone ../production ../restore/production
git -C ../restore/production checkout --detach 8517914
```

在还原目录重新安装、构建，以上述 CHECK 模式指向原清单。8517914 是实跑 JSON 的内容提交，后续封面单独追加。原始字节清单按 UTF-8 路径排序，拒绝符号链接、越界及换行；源码归档注意 CRLF/LF，字节差异必须核实而不是重写历史清单。C02 复现：在临时空目录复制 `engine`，从该目录制清单，副本追加一个字节后以 `CHECK=1` 比对，须非零且原件仍为 0。独立 QA 另行封存，不打入发布包。
