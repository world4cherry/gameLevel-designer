# 工坊资产目录 v1 · AI 使用说明

这是 M0 美术候选，不是 M1 的六个玩法基准关。只收已核准的 CC0 3D 模型；不收网页截图、商标授权不明模型、需署名但尚无归属流程的资源。模型由原作提供，美术试关在同一个 M0 引擎中绑定物理体，桌面、背景、灯光和检测标记为展示层。目录不随播放器整包发送。

## 本地离线使用

Node 24，在本目录执行 `npm ci`。`assets.json` 为机器目录，`objects/<sha256>.glb` 为自包含运行副本。每项包含 `pack/name@version`、来源及作者、许可证据、输入及输出哈希、字节数、三角形估算、模型空间 AABB 尺寸/中心、标签、角色和建议碰撞体。Y 向上，包围盒基于模型当前坐标，不代表作者已按真实米制校准。碰撞体与拖拽由 Level 显式声明，标签不自动赋予交互行为。中文同义词由 tags.json 提供，英文来自原名拆词；未逐件人工确认语义。

```powershell
node library.mjs search "书桌" "*" 50000 5
node library.mjs search "茶具 杯子" polyhaven 300000 3
node library.mjs search "火车 车头" kenney-train 200000 3
node choose.mjs plan.json
npm run check
npm test
```

search 参数是关键词（空格表示同时满足）、包名或 *、单件最大字节、最多返回数。输出 JSON，空数组代表无匹配。`choose` 读取风格/可选包、总字节上限和槽位，逐槽精确词优先，再按字节和面数选取，复用按哈希去重。不自动跨风格兜底；未匹配、资源预算不足、对象缺失或哈希错误退出非零。不是全局最优求解，摆放与物理边界仍须验证。plan.json 实例从中文选择木桌、苹果、茶杯和绿植；selected.json 是真实输出。只把 placements 写入新布局，不把整个输出拷进布局。

## 候选来源检索（只读，不是模型入库）

AI 先在本地 `assets.json` 检索可用模型。若素材不合适，再查 [候选来源目录](sources.json)，只输出选型建议、授权风险和缺口。当前不新增下载；M1 完成后再结合实际关卡比较。不要把来源 ID、单件页面、样件哈希直接写到布局中，也不要将本目录当作许可白名单。

```powershell
node sources.mjs --query "书桌" --gallery 1
node sources.mjs --query "汉堡" --gallery 2
node sources.mjs --query "玩具 弹珠" --gallery 4
node sources.mjs --query "植物" --gallery 5
node sources.mjs --tier material
node sources.mjs --audit --tier excluded
```

在本目录执行，Node.js 24，无需联网。`--query` 对名称、标签、类型和样件名按空格分词并取交集，`--gallery` 是美术试关号，不是 L01–L06；样件按试关限定，来源命中后展示该关相关样件。查询返回 `research-only`、记录日期、数量及结果；无匹配返回空列表，非法参数非零退出。`--audit` 仅用于审查排除原因，不代表可选用。

| 分组 | 来源 | 使用边界 |
|---|---|---|
| priority | Grab3D、Poly Haven、Innerscene、ambientCG | 优先核对成套场景、写实道具、家具与环境；区分原作和转载。 |
| material | CGBookcase、TextureCan、3DTextures.me | 材质线索，不把纹理当可操作模型。 |
| per-item | Sketchfab 的 plaggy、floraZia，BlenderKit | 核实单件及贴图的最终 CC0 授权。 |
| discovery | Open Source 3D Assets、three.ws、Mint | 只作索引，回溯原作者、检查品牌、拓扑并去重。 |
| excluded | ShareTextures、Fab Standard、指定的 Sketchfab 螺旋弹珠机 | 分发限制或非 CC0，默认检索不可见。最后一条仅指该作品。 |

目录保留此前 8 件 Grab3D 样件的来源页、字节数、三角形数、网格数和 SHA-256，不含文件本体。单网格餐盘与弹珠塔不能视作可直接操作的分件；完整房间优先作布景。后续获准引入时，重新核验来源、许可、访问条款和交互拆分，按下方流程追加。不得绕过站点访问限制。原有 Poly Haven 11 件仍按既有批准记录使用。

## 组合、校验与预览

参考 `../../production/levels/gallery/6/`。创建新目录 `<id>/<revision>`，同步 level、solution、acceptance 的 ID/修订/种子，Level 的 scene.art 引用 `art@1`。在 layout.json 中填写标题、任务、来源标识、色板、同组修订导航、placements。每个摆件包含 asset、position（米，若 bind 则相对刚体中心，否则世界坐标）、extent（等比缩放最长边）、yaw（度）、pivot（top/base/center）、可选 stretch 三轴缩放。带 drag 的物体必须唯一绑定，非绑定件为不可碰撞装饰。默认静态地面顶面 y=0。布局不能含脚本或远程 URL。

从 `../../workshop` 执行：

```powershell
npm ci
node --import tsx tools/compose.ts ../production/levels/gallery/6 --check
# 新目录首次生成时省略 --check，操作会拒绝覆盖已有不同的 art.json
npm run check
npm test
npm run build
$env:SHOWCASE='1'; npm run preview
# 另一终端
node tools/gallery-smoke.mjs 1 2 3 4 5 6
```

本机 4183 正式、4184 观测；每关 `/?id=gallery&v=1` 至 `v=6`。远端部署须用 HTTPS 以支持 Web Crypto；站点根目录放正式 dist 内容与 models/、levels/<id>/<revision>/{level,art}.json。不要发布测试包、原库、解法、反例。生产清单由 compose 依据目录解析，不应手填哈希。渲染前复查文件长度、SHA-256 和引用，外部依赖默认拒绝。每关只加载所需模型。各关挂件、桌面和货物皆由布局描述；无关卡专属判胜。

## 可持续扩充

1. 把官方来源存到本目录同级的 `新包键/`，仅使用小写字母数字连字符。保留原件和许可。准备 `glb/`，每件自包含 GLB 2.0，避免依赖外部解码器。原始安装包和候选目录不能由制关者直接写入运行时。
2. 准备 `source.json`：`{"author":"原作者","source":"https://原始网址","license":"CC0-1.0","pack":"名称","version":1,"notes":"来源与转换说明","items":{"杯子英文名.glb":{"author":"作者","source":"https://单件网址","tags":["杯子","可移动"]}}}`。文件主体用英文命名。单件来源可覆盖包来源。要扩充已有库，另建追加包键，例如 studio-extra-02，不改旧版本或旧审核记录。
3. 由维护者核实授权原文、第三方权利、来源、文件是否对应，检查没有未知资源，再执行 `node review.mjs 新包键 low-poly --cc0-verified`。该命令只锁定已核验文件和来源摘要，**不会自行判定版权**。非 CC0 不走此入口。提交审查记录后执行 `node library.mjs build 新包键`、`npm run check`、`npm test`。对新资产试渲染并校准尺寸、建议碰撞体、材质、触摸热区。新增标签可以更新词典并重建索引，不允许静默修改旧 ID 的内容。
4. 重建本批次：仓库同级须有四套官方 Kenney ZIP、candidates.json、quaternius/ 和 polyhaven/ 的 source.json 及 glb/。运行 `node library.mjs build kenney-furniture kenney-food kenney-train kenney-marble quaternius polyhaven`。离线标准库压缩包中已包含完整运行副本；检索、选材及校验不依赖原站。站点 API 和站点展示图授权不等同于模型 CC0。

来源：Kenney Furniture、Food、Train、Marble Kit（四份许可位于上级）；Quaternius Ultimate House Interior（官方 FBX 原件、CC0 声明和转换记录位于 ../quaternius）；Poly Haven 本批 11 件精选 GLB，含从茶具和文具套装拆分的单件，原件与作者详见 ../polyhaven/source.json，不是整站下载。无需强制署名，仍保留来源供审计。开放许可不表示所有第三方商标或其他权利均已清除。
