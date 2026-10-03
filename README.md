# 绿色循环圈地图数据管理工具

这是在原项目目录内重构的桌面程序。第一次验收后已清理旧网页、旧数据仓库、历史中间产物和重复证据副本。程序只读取用户选择的 `.w3x` / `.w3m`，不会修改原始地图。

## 当前可用

- Electron + React + TypeScript 严格模式桌面框架
- SQLite 数据库和迁移系统
- 首页真实数据统计
- 完整业务导航
- 地图管理列表
- 一键选择地图文件
- 自动解包并建立独立地图版本仓库
- SHA-256 重复检测
- 同名不同哈希的新地图/新版本选择
- 每个地图版本独立数据目录
- 添加地图时保存只读仓库副本，原始位置只留档、不再作为解析依赖
- 仓库副本写入前后进行 SHA-256 校验，失败时不登记地图并清理半成品
- 成长塔独立列表、新增、编辑、详情、删除、搜索、排序和地图版本筛选
- 英雄塔独立列表、新增、编辑、详情、删除、搜索、排序和地图版本筛选
- 两类塔独立 Repository、Service、类型、状态和数据库表
- 每个塔的中文玩家档案和技能实际数值查看
- 地图版本间的英雄塔、成长塔和怪物数据对比
- 怪物波次、护甲、生命、攻击力以及宝宝数据查看
- 塔稳定身份键和同地图版本重复拦截
- 攻击单值、攻击下限、攻击上限、攻击间隔和攻击速度分字段保存
- 修改、删除前自动生成数据快照
- 已完成旧塔数据迁移：成长塔 17 条、英雄塔 34 条
- 正式数据库备份、迁移和恢复验证

## 一键启动

双击根目录的 `启动新桌面工具.bat`。

开发模式：

```powershell
npm.cmd run dev
```

完整测试与构建：

```powershell
npm.cmd test
npm.cmd run build
```

应用内截图（先完成构建）：

```powershell
npm.cmd run screenshot -- --capture-route=comparison --capture-output=docs/screenshots/app-capture/comparison.png --capture-wait-text=地图数据对比
```

截图直接使用 Electron 页面捕获，不依赖 Windows Graphics Capture。支持页面：`home`、`maps`、`growth-towers`、`hero-towers`、`monsters`、`comparison`。截图成功前会校验页面文字、图片尺寸、PNG 大小和像素内容。

`qcloud_20191880.w3x` 已按 SHA-256 校验并通过 MapService 登记。经用户批准后，51 条审计候选已经正式迁移：成长塔 17 条、英雄塔 34 条，重复剑圣记录未写入。

构建后启动：

```powershell
npm.cmd start
```

## 安全清理

2026-10-04 全项目清理记录见 [最终清理报告](docs/final-project-cleanup-report.md)。当前界面验收见 [最终界面报告](docs/theme-final-art-finish-report.md) 和 [图册](docs/theme-final-art-finish-gallery.html)；旧阶段资料的恢复位置见 [历史与恢复索引](docs/project-history-archive.md)。

默认命令只生成预览和日志，不删除文件：

```powershell
npm.cmd run cleanup:preview
```

确认预览后，才可显式执行：

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/cleanup-project-artifacts.ps1 -Execute
```

脚本只处理可重新生成的临时产物和过期分享包，默认保留最新两个分享版本。`app_data`、`data`、`docs`、`maps_inbox`、`src` 和 `tools` 始终受保护，执行记录保存到 `app_data/logs/`。

## 发布审计

常规测试和分享包发布默认按地图修改日期检查最新 5 个版本，并追加固定历史回归对：

```powershell
npm.cmd run release:gate
```

只有解析器、公共事实模型或对比底层发生重大变更时，才手动执行全历史模式：

```powershell
npm.cmd run release:gate:full
```

滚动窗口大小、日期依据和固定回归对统一配置在 `config/version-audit-policy.json`。

## 数据位置

- 开发数据库：`app_data/database/green-circle.db`
- 地图版本数据目录：`app_data/maps/<地图记录ID>/`
- 地图只读副本：`app_data/maps/<地图记录ID>/source/<原地图文件名>`
- 地图解包原文：`app_data/maps/<地图记录ID>/artifacts/raw/`
- 塔与怪物核心数据：`app_data/maps/<地图记录ID>/artifacts/`
- 新程序日志：`app_data/logs/`
- 第一次验收数据库备份：`app_data/backups/green-circle-first-acceptance-*.db`

## 当前边界

四层数据链路的最新实现、历史记录对账、验收状态和已知边界见[公共事实四层收尾](docs/audits/common-fact-layer-closeout.md)。其中地图原始事实、模块事实、跨版本对比和发布门禁分层维护；来源推断与已确认数据分开保存，来源缺失不自动等于0。

地图内部解析继续复用已验证的 Python 数据工具，但由桌面程序自动调用仓库副本。解析结果只保留软件运行和重新核验所需的数据，不再复制整套生成中间仓库。对局记录开发已经暂停，当前工作重心是塔、怪物和地图版本对比。

架构说明见 `docs/architecture/`，实施计划见 `docs/superpowers/plans/`。

## 普通分享包规则

普通分享包永久不携带开发数据基座，首次运行初始化用户自己的空数据库。发布必须来自干净且已推送的源码，通过最终收官回执、成品目录与 ZIP 门禁。入口、参数、allowlist / denylist 和验收边界见[永久发布规则](docs/share-package-policy.md)。
