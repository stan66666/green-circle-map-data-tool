# Fantasy 主题最终报告

2026-09-28。目标是把 Fantasy 做成「冒险图鉴 × 魔法档案册 × 角色收藏册」。本轮只修改 Fantasy 呈现及截图辅助工具。Tech、Minimal 的运行样式没有改动。

## 1. Fantasy Design System

- **结构**：首页为带书脊的封面、六个章节入口、当前卷宗和最近修订；资料页以章节标题、索引条、记录卡和展开的档案页组织。
- **文字**：页名、章节名、实体名使用宋体序列；数据、说明和操作保持清晰的界面字体。纸色、墨绿、局部旧金组成基础色，章节色只用于识别。
- **组件规则**：按钮有蜡印式主操作与纸面次操作；输入和选择框用浅纸色与墨色；选中标签有底边标记；状态徽记同时保留文字；表格采用档案登记簿的分隔方式。键盘焦点轮廓保留。
- **材质**：封面插画是主要视觉锚点；章节卡使用轻纸纹、书脊色条和类别图案。内容区减少纹理，避免盖住模型、中文技能和来源信息。

## 2. 页面设计方向

| 页面 | 本轮呈现 |
|---|---|
| 首页 | 原创冒险插画书封、章节目录、当前卷宗、修订记录；版本与数量仍来自真实地图库。 |
| 成长塔 | 三列横向档案条目，模型与塔名分区；打开后为双页档案。 |
| 英雄塔 | 角色收藏册式纵向展陈，模型光环和下方名牌；详情增加英雄身份条、核心属性与来源状态。 |
| 分类塔 | 蓝绿色章节索引、当前分类摘要与塔条目。 |
| 怪物 | 暖琥珀色波次章节、首领强调与三列图鉴记录，提高单卡阅读宽度。 |
| 宠物 | 薄荷色页首、可选宠物索引、右侧身份与天赋档案。 |
| 地图管理 | 雾蓝档案登记簿，完整保留文件、版本、哈希和状态列；宽表在表格内部滚动。 |
| 版本对比 | 紫灰色对照章，旧版与新版选择区、变化数字、已有差异类别和证据状态保留原义。 |

## 3. 组件改动

全部新规则集中在 `src/app/styles/fantasy-adventure-codex.css`，最后导入且限定为 `data-theme='anime'`。覆盖 Button、Input、Search、Select、Tabs、Card、Section Header、Tag、Badge、Modal、Status、Table 和 Toolbar 的纸面、排版、焦点和选中态。首页只改 Fantasy 的展示文案；详情只为 Fantasy 英雄展示已有的核心属性、地图身份和来源状态，数值与技能仍由原有资料读取。

## 4. Motion

交互只保留短距离抬起和轻微亮度变化，沿用项目现有的低频环境效果。`prefers-reduced-motion` 与应用的 `data-motion='reduced'/'off'` 均会关闭本轮新增的动画和过渡；状态仍有文字与边框区分。

## 5. Accent 分配

| 首页 | 地图 | 成长塔 | 英雄塔 | 分类塔 | 怪物 | 宠物 | 对比 |
|---|---|---|---|---|---|---|---|
| 墨绿 | 雾蓝 | 苔绿 | 藕紫 | 湖蓝 | 琥珀 | 薄荷 | 紫灰 |

页面区别也来自封面、登记簿、横向记录、角色展陈、波次标题和双页详情的结构，不依赖换色。

## 6. 使用素材

- `src/assets/anime-archive-cover-v2.png`：本项目已有的原创 Fantasy 封面插画，仅作装饰，不表示地图中的单位。
- `src/assets/theme/fantasy/` 下的图鉴罗盘、纸纤维、章节页、目录和六个章节图案：组成封面、索引与实体卡。
- 原有模型展示图和宠物头像：继续对应真实实体，不用装饰图替代。

## 7. 素材许可

封面插画的生成与用途记录见 `src/assets/anime-archive-cover-v2.md`。纸面 `paper-001-soft.webp` 来自 ambientCG Paper 001，按 CC0 使用；项目原创 SVG 无外部署名要求。既有素材和来源清单见 `docs/theme-assets.md`。本轮未引入新外部素材。

## 8. 修改文件

- `src/app/styles.css`：末尾导入独立 Fantasy 层。
- `src/app/styles/fantasy-adventure-codex.css`：主题组件与八页视觉规则、响应式和减弱动态规则。
- `src/modules/maps/pages/ArchiveHomePage.tsx`：仅 Fantasy 首页展示文案。
- `src/shared/components/towers/TowerPlayerProfileDialog.tsx`：仅 Fantasy 英雄档案的现有资料呈现。
- `scripts/capture-fantasy-preview-data.ts`、`scripts/receive-fantasy-screenshot.mjs`：只读截图辅助；不会运行地图解析或修改正式数据库。预览数据写入忽略的 `dist/renderer`。
- `docs/screenshots/fantasy-theme-final/`：本轮前后对照与两种窗口尺寸的截图。

No business/data logic changed.

## 9. Build / Test

- `npm run build`：通过（类型检查、渲染器构建、Electron 构建与资源校验）。
- `npm test`：437 项通过，1 项失败。失败项是 `src/electron/__tests__/comparison-worker.test.ts`，构建工作线程时系统拒绝读取上级目录，无法解析 `src/electron/comparison-worker.ts`；与本轮 Fantasy 代码无关。
- 真实地图快照来自截图运行环境的数据库与工件，由现有服务只读生成；对比页显示现有对比服务计算的结果，没有伪造版本或属性。
- 应用自带 Electron 截图命令在本环境加载 `file:` 和本地预览 URL 时返回 `ERR_FAILED (-2)`。因此使用同一份生产渲染构建与只读数据快照在浏览器中验收。浏览器截图区域比设置的视口略小（1440×900 对应图像 1410×894；1366×768 对应 1356×762），视口内布局按目标尺寸检查。

## 10. Before / After Screenshot 路径

`before/` 使用同一生产构建、同一份只读地图快照，从编译样式中移除**仅本轮新增的 Fantasy 样式层**；展示文案与英雄详情新增的资料标记仍来自同一构建。它是本轮 CSS 改造的受控前态，不是另一个历史版本。`after/` 为最终 Fantasy 样式。所有链接都是实际截图。

| 页面 | Before（1440×900 视口） | After（1440×900 视口） | After（1366×768 视口） |
|---|---|---|---|
| 首页 | [前](screenshots/fantasy-theme-final/before/home-1440x900.jpg) | [后](screenshots/fantasy-theme-final/after/home-1440x900.jpg) | [窄窗口](screenshots/fantasy-theme-final/after/home-1366x768.jpg) |
| 地图 | [前](screenshots/fantasy-theme-final/before/maps-1440x900.jpg) | [后](screenshots/fantasy-theme-final/after/maps-1440x900.jpg) | [窄窗口](screenshots/fantasy-theme-final/after/maps-1366x768.jpg) |
| 成长塔 | [前](screenshots/fantasy-theme-final/before/growth-1440x900.jpg) | [后](screenshots/fantasy-theme-final/after/growth-1440x900.jpg) | [窄窗口](screenshots/fantasy-theme-final/after/growth-1366x768.jpg) |
| 英雄塔 | [前](screenshots/fantasy-theme-final/before/hero-1440x900.jpg) | [后](screenshots/fantasy-theme-final/after/hero-1440x900.jpg) | [窄窗口](screenshots/fantasy-theme-final/after/hero-1366x768.jpg) |
| 分类塔 | [前](screenshots/fantasy-theme-final/before/classified-1440x900.jpg) | [后](screenshots/fantasy-theme-final/after/classified-1440x900.jpg) | [窄窗口](screenshots/fantasy-theme-final/after/classified-1366x768.jpg) |
| 怪物 | [前](screenshots/fantasy-theme-final/before/monsters-1440x900.jpg) | [后](screenshots/fantasy-theme-final/after/monsters-1440x900.jpg) | [窄窗口](screenshots/fantasy-theme-final/after/monsters-1366x768.jpg) |
| 宠物 | [前](screenshots/fantasy-theme-final/before/pets-1440x900.jpg) | [后](screenshots/fantasy-theme-final/after/pets-1440x900.jpg) | [窄窗口](screenshots/fantasy-theme-final/after/pets-1366x768.jpg) |
| 对比 | [前](screenshots/fantasy-theme-final/before/comparison-1440x900.jpg) | [后](screenshots/fantasy-theme-final/after/comparison-1440x900.jpg) | [窄窗口](screenshots/fantasy-theme-final/after/comparison-1366x768.jpg) |
| 成长塔详情 | [前](screenshots/fantasy-theme-final/before/growth-detail-1440x900.jpg) | [后](screenshots/fantasy-theme-final/after/growth-detail-1440x900.jpg) | [窄窗口](screenshots/fantasy-theme-final/after/growth-detail-1366x768.jpg) |
| 英雄塔详情 | [前](screenshots/fantasy-theme-final/before/hero-detail-1440x900.jpg) | [后](screenshots/fantasy-theme-final/after/hero-detail-1440x900.jpg) | [窄窗口](screenshots/fantasy-theme-final/after/hero-detail-1366x768.jpg) |

对比页的数字和状态另见 [1440 结果](screenshots/fantasy-theme-final/after/comparison-summary-1440x900.jpg) 与 [1366 结果](screenshots/fantasy-theme-final/after/comparison-summary-1366x768.jpg)。

## 11. Remaining Issues

- Electron 自带截图入口在当前环境无法载入页面；浏览器预览已经完成全部页面和详情的视觉验收。真实桌面启动仍建议在正常用户环境复核一次。
- 宽字段的地图登记簿在 1366 视口采用表格内部横向滚动，保留了全部真实列。
- 工作线程单测受当前环境目录读取权限影响，见上。

## 12. Recommended Custom Assets

目前没有完成设计所必需的新素材。若以后继续强化次级章节，可制作与首页插画同一画风的怪物图鉴页眉和宠物章节章纹；应先确认来源与使用许可，再纳入项目素材清单。
