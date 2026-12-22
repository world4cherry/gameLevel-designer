# Cozy 美术资源库

主线只分发经目录核验的 Grab3D 模型。共 17 个指定来源、481 条收录关系、480 个不同模型。儿童房的 Teddy Bear 和单件页共用一份文件。另有 19 个拆分件，合计 499 个独立 GLB，347,574,788 字节。生产目录仅放 24 份布局实际使用的 47 件。无外部模型请求的物理实验场使用 [同源网格](../../workshop/player/cozy-shapes.json)。

## 浏览和检索

先在 workshop 按锁文件安装依赖。下列命令在仓库根目录运行。

```powershell
node art-review/catalog/review.mjs
```

打开 [本机图鉴](http://127.0.0.1:4196/)，点「查看全部」或选择套装。按名称、中文标签或 ID 搜索。空格分隔的词须全部命中，例如 `Teddy Bear`。点图旋转和缩放。界面中的米制尺寸来自模型坐标系。缩略图按各自包围盒取景。

```powershell
node art-review/catalog/choose.mjs art-review/catalog/plan.json
node production/gallery.mjs
npm --prefix art-review/catalog run check
npm --prefix art-review/catalog test
node --test art-review/catalog/viewer.test.mjs
```

- [选材示例](plan.json)按桌面、苹果、咖啡杯、盆栽四个槽位选取。对照[结果](selected.json)的 ID、哈希和预算。重复使用的模型只计一次。无匹配和预算不足分别返回 E_NO_MATCH 和 E_BUDGET。
- [可用目录](assets.json)记录精确 ID、大小、三角面数、坐标系、包围盒、建议碰撞体和来源。style 为 cozy。cozy-parts 提供书、蜡笔、笔筒、茶杯、积木、滑块、铁轨、车头等拆分件。一般只用等比缩放。选择整室或多物件套装前确认交互对象能否独立拾取。
- 指定新目录执行 `node production/gallery.mjs .cache/cozy-rebuild` 可从布局重建美术文件和模型子集。默认只校验，既有文件和验收清单均不覆盖。
- [发现记录](sources.json)仅供研究，离线选材不读取它。应用范围由批准目录、来源锁和发布白名单共同限定。
- `check` 核对来源页、套装、原件、转换和拆分关系，复算每份运行模型摘要并比对对象目录，拒绝未登记副本。最后一项浏览器测试需要 Edge，会在本机临时端口打开图鉴，遍历全部模型检查加载、包围盒尺寸和中心，并验证筛选、检索与详情。
- 查看[作者操作](../../workshop/author/docs/ASSETS.md)和[三维质量检查](../../workshop/author/docs/VISUAL-QUALITY.md)。用实际画面、碰撞图与回放检查比例、遮挡和手感。

## 来源与重建

[Grab3D 许可](https://grab3d.com/license/)对应 CC0 1.0。逐件页和组合关系见 [grab3d.json](grab3d.json)，原件地址、SHA-256、转换及拆分选择见 [approved.json](approved.json)。逐件核对授权和第三方权利。模型许可不覆盖项目代码。不要把来源页截图或网页内容当作可交付模型。

日常使用无需原件和加工依赖。维护者在隔离副本中按 approved.json 的 original 取得已授权文件，按原文件名放入 .cache/cozy/raw 并校验 inputHash。原件、制作缓存和运行副本分别存放。使用 Node 24、sharp 0.34.5 及含 NumPy、SciPy 的 Python，输出目录从空目录开始。

```powershell
npm --prefix art-review/catalog ci
node art-review/catalog/convert.mjs .cache/cozy/raw .cache/cozy/compact
python art-review/catalog/parts.py .cache/cozy
Set-Location workshop
node --import tsx ../art-review/catalog/library.mjs build ../.cache/cozy
node --import tsx ../art-review/catalog/library.mjs check
```

转换保留 480 个源模型的几何。颜色与自发光贴图最长边 512，其他贴图最长边 256。19 件按原始连通组件拆分，部分转正或重新着色。拆分件的 inputHash 指向所属原始套装。

转换前保留 `approved.json`、`grab3d.json` 和 `workshop/tools/intake-pins.json`。转换器核对原件清单及输入输出摘要。拆分脚本同时写出播放器内置网格。目录重建先在内存中复算两份目录文件并比对既有锁，通过后才补齐缺失的对象、目录文件和选材结果。已有内容不一致时停止，命令不会更新校验锁。任何摘要变化须复核来源、版本、相应场景、校验锁与发布范围，禁止用新摘要覆盖已签收版本。封面、资源清单、发行 ZIP 和验收记录独立管理。
