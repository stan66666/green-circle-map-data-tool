# Fantasy Theme V1.5 收尾报告

## 1. 本轮修改了什么

- 收尾重点是 Comparison、塔详情弹窗和分类塔，沿用现有信息结构和真实数据。
- Fantasy 样式与现有章节装饰放在 `src/app/styles/fantasy-adventure-codex.css`，Fantasy 入口保留在 `src/app/styles.css`。
- 补齐修订卷页边签、技能卷页眉细节和弹窗关闭按钮；装饰素材只保留实际引用的文件。
- 补做 20 张最终状态截图，并完成正式构建、目标测试和全量测试复核。

## 2. 哪些区域主动不改

- 不重做首页、封面、章节入口、英雄收藏卡、成长塔目录、怪物和宠物页面。
- 不改塔/怪物/宠物/比较数据、解析器、数据库结构和业务流程。
- 地图管理、怪物、宠物只核对最终显示和交互密度；地图表格保留原有可横向滚动行为。

## 3. Comparison 如何深化

- 旧地图与新地图以两张版本卷牌并列，中间用简短箭头连接，开始对比仍是清楚的主操作。
- 公告核对保持原状态与编号，呈现为修订注记；未被公告提及的变动保留暗红棕语义并收成附录注释。
- 全量差异保留表格、旧值、新值、差异和状态；表头、变化标记和分页标签改为校订稿与页签样式。
- 实际预览载入 V8.8.2 → V9.0.1：8 个变化对象、9 项差异；表格数据未改写。

## 4. Detail 如何深化

- 保留详情原有基础属性与技能分栏、来源状态和既有技能编号。
- 页眉以肖像框、地图/版本标签、淡罗盘纹和类型 Accent 形成档案身份；藕紫只用于英雄档案的局部层级。
- 技能区使用细分隔线和已有编号；弹窗以 210ms 轻量展开。
- 底部关闭从实心主按钮收为浅纸色细金边，保留文字、键盘焦点、hover 微光和按下反馈。

## 5. Classification 如何深化

- 分类摘要保留“当前地图、当前分类、塔条目、联动规则”原字段，改为分册索引行。
- 分类卡仍显示真实等级、攻击和技能说明；湖蓝进入卡片上沿、章节标记和关键数值，没有假图标或新数据。

## 6. Motion System

- 动态只用于 hover/focus 微光、宠物肖像弱光、卡片轻反馈和弹窗展开；表格不加 sparkle。
- `prefers-reduced-motion`、`data-motion="reduced"` 与 `data-motion="off"` 均有静止样式覆盖。
- 动画在真实浏览器预览中未做逐项 hover 录屏验收；静态状态已截图，设置状态覆盖保留现有 CSS 与 App 测试语义。

## 7. Sidebar Accent Bookmark

- 侧栏底色保持统一墨绿；当前章节通过书签/窄边和小范围图标反光显示页面 Accent。
- 首页、地图、成长、英雄、分类、怪物、宠物和对比使用同一书脊结构。

## 8. New / Modified Fantasy Tokens

- 原有 `--codex-ink`、`--codex-muted`、`--codex-paper`、`--codex-leaf`、`--codex-gold`、`--codex-line` 与页面 Accent 保持语义。
- 新增 `--fantasy-accent`、`--fantasy-accent-soft`、`--fantasy-accent-muted`、`--fantasy-ink`、`--fantasy-ink-soft`、`--fantasy-paper`、`--fantasy-paper-raised`、`--fantasy-gold`、`--fantasy-line`、`--fantasy-shadow`、`--fantasy-glow`。
- 纸色/弱墨语义可由 `--codex-leaf` 与 `--codex-muted` 表达；动画时间仍是组件局部值，没有另外建立 duration token。

## 9. CSS Architecture 状态

- CSS AST 检查到 259 条规则，除 keyframes 帧选择器外，未发现非 anime 主题规则（0 条未限定规则）。
- 文件约 58 KB，包含 455 处 `!important`；覆盖量偏高。它用于压过已存在的主题级级联，本轮没有做大范围级联重写，以免改变已认可页面。
- 本轮只对新增语义颜色和阴影抽取 token；没有重拆样式文件。

## 10. Tech / Minimal Isolation

- 本轮未修改 Tech 或 Minimal 的主题样式与组件。
- 新增/修改 Fantasy 选择器均以 `html[data-theme='anime']` 开头；静态审计结果为 0 条未限定规则。
- 因而不存在通过这些规则改写 Tech / Minimal 的 Button、Modal、Select、Card 或塔档案弹窗的路径。

## 11. Build

- `npm run build`：通过，包括 TypeScript、Renderer、Renderer 输出校验、Electron 和 preload 构建。
- Renderer 输出检查：127 个资源文件全部可达。
- 截图临时注入清理后再次正式构建；`dist/renderer/preview-api.js` 与 `preview-data.json` 均不存在。

## 12. Tests

- 目标 Vitest：3 个文件、47 项通过（ComparisonPage、App、TowerPages）。
- 全量 `npm test`：89 个测试文件中 88 个通过；438 项中 437 项通过。
- 唯一失败是 `src/electron/__tests__/comparison-worker.test.ts`：沙箱读取父目录 `../..` 被拒绝，并导致 `comparison-worker.ts` 无法解析。本轮未改 comparison 业务代码，也没有扩大权限绕过该限制。
- `git diff --check`：通过；输出只有现有工作区 CRLF 转换提示，没有 whitespace 错误。

## 13. Screenshot 路径

1440×900 CSS 视口组：

- `docs/screenshots/fantasy-theme-v1-5/after/home-vw1440x900.jpg`
- `docs/screenshots/fantasy-theme-v1-5/after/maps-vw1440x900.jpg`
- `docs/screenshots/fantasy-theme-v1-5/after/growth-vw1440x900.jpg`
- `docs/screenshots/fantasy-theme-v1-5/after/growth-detail-vw1440x900.jpg`
- `docs/screenshots/fantasy-theme-v1-5/after/hero-vw1440x900.jpg`
- `docs/screenshots/fantasy-theme-v1-5/after/hero-detail-vw1440x900.jpg`
- `docs/screenshots/fantasy-theme-v1-5/after/classified-vw1440x900.jpg`
- `docs/screenshots/fantasy-theme-v1-5/after/monster-vw1440x900.jpg`
- `docs/screenshots/fantasy-theme-v1-5/after/pet-vw1440x900.jpg`
- `docs/screenshots/fantasy-theme-v1-5/after/comparison-top-vw1440x900.jpg`
- `docs/screenshots/fantasy-theme-v1-5/after/comparison-diff-vw1440x900.jpg`

1366×768 CSS 视口补充组（9 张）：地图、成长塔、Growth Detail、英雄塔、Hero Detail、怪物、宠物、Comparison 顶部、Comparison Diff；同目录以 `-vw1366x768.jpg` 结尾。

## 14. Screenshot 环境限制

- 使用生产 Renderer、应用内浏览器预览和只读 SQLite 数据快照；快照脚本只写入忽略的 Renderer 输出。
- 视口分别设置为 1440×900 与 1366×768，但主机截图接口输出栅格分别为 1410×894（11 张）与 1356×762（9 张），差额来自浏览器宿主可用截图区域。
- 预览服务器和接收器已关闭，临时预览注入已由正式构建清除；没有改注册表、系统快捷键或输入设置。

## 15. Remaining Issues

- 全量 Vitest 的唯一失败受当前沙箱父目录读取限制影响；目标 47 项测试与正式构建均通过。
- Fantasy 样式的 `!important` 数量偏多，是目前唯一代码维护负担；未在本轮末尾展开级联重构。

## 16. V1 Freeze Recommendation

首页、英雄收藏卡、成长档案、地图登记簿、分类分册、怪物图录、宠物档案、Comparison 校订页与 Detail 弹窗均达到本轮约定方向；表格密度、旧/新值和横向滚动仍可用。静态主题范围审计没有 Tech / Minimal 污染。

**Fantasy V1 freeze recommended.**

