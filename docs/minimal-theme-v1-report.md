# Minimal Theme V1 精修报告

## 1. Minimal Design System

- 建立 Graphite / Charcoal 色阶，以石墨背景、分层表面、柔和边界和灰白文字构成稳定的桌面工具视觉。
- 通过主题变量统一背景、表面、文字、边框、控件、强调色、圆角和阴影；Minimal 页面不使用霓虹、纹理或大型渐变。
- 使用系统字体回退和等宽数字特性，不引入字体资源。

## 2. Surface hierarchy

- 背景为 `#17191b`，侧栏为 `#141618`；内容表面从 `#202326` 到 `#2d3235` 逐级抬升。
- 普通卡片不使用阴影，细边界只用于必要分隔、表格与焦点状态；减少纯黑面和重复线框。
- Dialog、表格、筛选区和选中项用表面差异建立层级。

## 3. Typography

- 建立标题、分区标题、实体名称、正文和元数据的明暗与字号层次。
- 标题保持稳重，辅助信息降低对比度；计数和属性启用 tabular numerals，提升纵向对齐。
- 控件、侧栏和状态标签统一字号与字重，保留中文字体回退。

## 4. Homepage hierarchy

- Minimal 首页入口按主入口、次入口和辅助入口分层：数据对比为主入口，成长塔与英雄塔为次入口，其余模块紧凑呈现。
- 保留当前地图上下文、版本列表和已有入口；没有增加虚构统计或快捷功能。
- 首页入口顺序和层级条件只针对 Minimal。

## 5. Modal redesign

- 玩家塔详情调整为 Graphite Inspector：抬升 Header，区分资料与技能区域，统计值紧凑分组。
- X 与底部关闭操作改为中性轻量按钮；弱化连续横线和纯黑背景，保留原有数据与交互。

## 6. Card differentiation

- Growth 使用三列结构化记录卡，模型、实体名称、属性与查看入口按阅读顺序排列。
- Hero 保留图像优先的画廊结构，弱化重复元数据，与 Growth 形成不同的卡片节奏。
- Monster 维持三列紧凑记录卡；Classification 保持高密度说明布局；Pet 保留主从详情结构。

## 7. Control System

- Minimal 范围内统一按钮圆角、输入/选择表面、悬停与焦点状态、标签页和分段控件。
- 焦点状态可见但不发光；次级和图标按钮使用中性石墨表面，危险语义不扩展成整块红色底。
- 动效限于短暂的颜色和表面过渡。

## 8. Comparison treatment

- 对比筛选区、摘要、公共事实覆盖提示和 Diff 表使用统一 Graphite 层级，压低纯黑和强烈斑马纹。
- 表格保持紧凑可扫读，1366 宽度下内部横向滚动由表格容器承接。
- 差异状态文案和语义保留；少量状态强调色只用于其状态含义。

## 9. Theme isolation

- 新增规则位于 `minimal-graphite-utility.css`，以 `data-theme='minimal'`、`.theme-minimal` 或 Minimal 首页专属类名限定。
- 首页排序只在 `theme === 'minimal'` 时应用。没有修改 parser、地图解析、比较语义、数据源或数据库。
- 工作区含有本轮之前的其他未提交改动；本轮没有清理或回退这些既有改动。

## 10. Build / Test

- `npm run build`：通过。包含应用与 Electron TypeScript 检查、Renderer 构建和资源可达性验证（127/127），以及主进程和 preload 构建。
- 相关 UI 测试：5 个测试文件、55 项通过（App、塔页面、Comparison、Monster、Pet）。
- `git diff --check`：通过；Git 只报告工作区行尾转换提示，没有 whitespace error。
- 未运行地图全量解析。临时预览脚本与注入产物已清理；最终构建已重建 `dist/renderer`。

## 11. Screenshot paths

截图保存在 `docs/screenshots/minimal-theme-v1/after/`。浏览器视口按 1440×900 和 1366×768 设置；宿主返回的 JPEG 实际像素分别为 1410×894 和 1356×762。

1440×900 组：

- `docs/screenshots/minimal-theme-v1/after/home-1440.jpg`
- `docs/screenshots/minimal-theme-v1/after/maps-1440.jpg`
- `docs/screenshots/minimal-theme-v1/after/growth-1440.jpg`
- `docs/screenshots/minimal-theme-v1/after/growth-detail-1440.jpg`
- `docs/screenshots/minimal-theme-v1/after/hero-1440.jpg`
- `docs/screenshots/minimal-theme-v1/after/hero-detail-1440.jpg`
- `docs/screenshots/minimal-theme-v1/after/classified-1440.jpg`
- `docs/screenshots/minimal-theme-v1/after/monsters-1440.jpg`
- `docs/screenshots/minimal-theme-v1/after/pets-1440.jpg`
- `docs/screenshots/minimal-theme-v1/after/comparison-top-1440.jpg`
- `docs/screenshots/minimal-theme-v1/after/comparison-diff-1440.jpg`

1366×768 抽查组：

- `docs/screenshots/minimal-theme-v1/after/maps-1366.jpg`
- `docs/screenshots/minimal-theme-v1/after/growth-1366.jpg`
- `docs/screenshots/minimal-theme-v1/after/growth-detail-1366.jpg`
- `docs/screenshots/minimal-theme-v1/after/hero-1366.jpg`
- `docs/screenshots/minimal-theme-v1/after/hero-detail-1366.jpg`
- `docs/screenshots/minimal-theme-v1/after/monsters-1366.jpg`
- `docs/screenshots/minimal-theme-v1/after/pets-1366.jpg`
- `docs/screenshots/minimal-theme-v1/after/comparison-top-1366.jpg`
- `docs/screenshots/minimal-theme-v1/after/comparison-diff-1366.jpg`

## 12. Remaining Issues

- 没有发现阻止 V1 冻结的视觉或功能问题。
- 截图工具输出像素比设置的浏览器视口略小；报告按文件实测值记录。捕获使用本地浏览器预览回退，没有修改 Windows 或系统快捷键。

## 13. Freeze Recommendation

首页主次、Graphite 表面层级、详情 Inspector、Growth/Hero/Monster 卡片区分、控件一致性和 Comparison 信息效率均达到本轮目标。相关 UI 测试、构建和差异检查通过。

**Minimal V1 freeze recommended.**
