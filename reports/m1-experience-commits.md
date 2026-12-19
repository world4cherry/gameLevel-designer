# M1 体验复评 · 待确认的分提交清单

基线 `590d195`，共 6 个提交、24 个文件。按顺序提交，每个文件只归属一项。与[复评记录](m1-experience.md)对应。试玩 HTML、ZIP、本机日志与截图均留在仓库之外。正式关卡、解法、反例和独立验收数据保持原样。

## 1. feat(engine) 增加相对排齐、竖直入孔、单轴滑车和末个目标变速

扩展数据契约、参数校验与物理规则。支持局部向上方向的倾角判定、可撤销的整格移动和双段入孔检测。旧关卡未启用新参数时沿用原行为。

- `workshop/contracts/Level.schema.json`
- `workshop/contracts/registry.json`
- `workshop/contracts/validate.ts`
- `workshop/contracts/README.md`
- `workshop/engine/types.ts`
- `workshop/engine/world.ts`
- `workshop/capabilities/row.ts`
- `workshop/capabilities/rules.ts`

## 2. fix(player) 统一归位进度，修复触摸中断和小屏遮挡

按当前规则结果显示归位数，提供滑车步数、撤销和末个目标加速提示。修复滑车双指取消、横屏文字重叠和窄屏换行。补充输入及布局检查。

- `workshop/player/placement.ts`
- `workshop/player/main.ts`
- `workshop/player/input.ts`
- `workshop/player/stage.ts`
- `workshop/player/collection.css`
- `workshop/player/orbit.test.ts`
- `workshop/tools/covers.mjs`

## 3. fix(portable) 支持外置关卡目录并校验离线包输入

允许从外置目录生成体验包。打包前校验关卡、美术、资源长度、版本和导航关联，保留默认生产目录。

- `workshop/tools/portable.mjs`

## 4. feat(m1) 生成三关体验稿和十步调车布局

第一关自由排书并补齐笔筒碰撞，第二关保留挡栏对照稿并加入调车解谜，第三关扩大飞行范围并分阶段提速。两套草稿分别生成，不改正式关卡。

- `workshop/tools/m1-review.mjs`
- `workshop/tools/rail-yard.mjs`

## 5. test(m1) 补齐三关物理反例、最短解搜索和离线调车回归

对比旧版穿模，验证推动计数、杯子倾角、排齐及追拍。按布局枚举最短路线，实测双指取消、撤销和鼠标触摸通关。

- `workshop/tools/m1-review.test.mjs`
- `workshop/tools/rail-yard.test.mjs`
- `workshop/tools/m1-review-browser.mjs`

## 6. docs(qa) 归档 M1 三轮体验复评、代码整改与提交清单

分别记录历史稿和复审候选的结论、证据、复现命令和待确认范围。

- `reports/README.md`
- `reports/m1-experience.md`
- `reports/m1-experience-commits.md`
