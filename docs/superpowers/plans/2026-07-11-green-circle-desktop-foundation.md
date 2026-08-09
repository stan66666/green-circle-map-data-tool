# 绿色循环圈桌面工具基础 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在当前项目根目录交付可运行的 Electron 桌面工具，完成数据库迁移、首页、导航、地图管理和一键添加地图。

**Architecture:** Electron 主进程负责文件与 SQLite，React Renderer 负责展示，预加载桥接提供类型化 IPC。地图业务由独立 Repository 和 Service 组成，UI 不直接执行数据库或文件操作。

**Tech Stack:** Electron 43.1.0、React、TypeScript 严格模式、Vite、Zustand、Node `node:sqlite`、Vitest、Testing Library。

## Global Constraints

- 在当前项目目录内开发，不新建第二个项目文件夹。
- 旧 `data/`、`maps_inbox/`、地图文件、Python 工具和网页只保留，不覆盖、不删除。
- 成长塔与英雄塔使用独立表和模块。
- 不生成假数据冒充地图解析结果。
- 所有数据库结构变化只通过 migration。
- Renderer 不直接访问 Node 或 SQLite。

---

### Task 1: 工程与进程边界

**Files:** `package.json`、`tsconfig*.json`、`vite.config.ts`、`src/electron/main.ts`、`src/electron/preload.ts`、`src/shared/types/desktop-api.ts`

**Produces:** 可独立编译的 Electron 主进程、预加载脚本和 React Renderer 入口。

- [ ] 写入 TypeScript 严格配置、Vite 构建配置和运行脚本。
- [ ] 安装锁定依赖并生成 `package-lock.json`。
- [ ] 创建最小窗口测试，先确认缺少窗口工厂时测试失败。
- [ ] 实现窗口工厂，开启上下文隔离并关闭 Node 集成。
- [ ] 运行测试和类型检查。

### Task 2: 数据库迁移系统

**Files:** `src/database/connection/database.ts`、`src/database/migrations/001-initial-schema.ts`、`src/database/migrations/migrate.ts`、`src/database/__tests__/migrations.test.ts`

**Produces:** `openDatabase(path)`、`runMigrations(database)` 和完整初始表结构。

- [ ] 先写空数据库迁移测试，断言全部必需表和迁移记录。
- [ ] 运行测试并确认因迁移模块缺失而失败。
- [ ] 实现连接设置、迁移事务和初始 SQL。
- [ ] 增加重复执行测试并确认只记录一次迁移。
- [ ] 运行数据库测试。

### Task 3: 地图 Repository 与 Service

**Files:** `src/modules/maps/types/map.ts`、`src/modules/maps/repository/map-repository.ts`、`src/modules/maps/services/map-file-service.ts`、`src/modules/maps/services/map-service.ts`、对应 `__tests__`。

**Produces:** 地图文件检查、哈希去重、地图系列/版本创建、统计和列表接口。

- [ ] 先写 Repository 集成测试，覆盖哈希唯一、同系列多版本、列表和统计。
- [ ] 运行并确认测试因实现缺失失败。
- [ ] 实现参数化 SQL Repository。
- [ ] 先写 Service 测试，覆盖重复、同名冲突、新地图和新版本。
- [ ] 实现只读 SHA-256、选择预检和确认写入流程。
- [ ] 运行地图模块全部测试。

### Task 4: IPC 与预加载桥接

**Files:** `src/electron/ipc/maps-ipc.ts`、`src/electron/preload.ts`、`src/shared/types/desktop-api.ts`

**Produces:** `window.desktopApi.dashboard` 与 `window.desktopApi.maps` 类型化接口。

- [ ] 写 IPC 处理器注册测试，确认所需通道完整。
- [ ] 实现文件选择、预检、确认添加、列表和统计处理器。
- [ ] 只暴露固定通道，不提供任意 IPC 调用能力。
- [ ] 运行 IPC 测试和类型检查。

### Task 5: 布局、首页与地图管理

**Files:** `src/app/App.tsx`、`src/app/routes.tsx`、`src/app/store/app-store.ts`、`src/modules/maps/pages/MapsPage.tsx`、`src/modules/maps/components/AddMapDialog.tsx`、`src/shared/components/AppShell.tsx`、对应测试和样式。

**Produces:** 首页真实计数、最近地图、导航、地图列表和完整添加确认交互。

- [ ] 先写首页和导航测试，确认真实计数与入口文案。
- [ ] 实现固定侧栏、首页指标和空状态。
- [ ] 先写添加地图交互测试，覆盖取消、重复和同名不同哈希确认。
- [ ] 实现地图状态、地图管理页和确认对话框。
- [ ] 运行 Renderer 测试并修复无障碍查询问题。

### Task 6: 完整验证与启动

**Files:** `README.md`、`app_data/.gitkeep`、`app_data/maps/.gitkeep`、`app_data/database/.gitkeep`

**Produces:** 可重复运行的开发命令、生产构建和启动冒烟结果。

- [ ] 运行全部 Vitest 测试，要求零失败。
- [ ] 运行 TypeScript 严格检查，要求零错误。
- [ ] 运行生产构建，要求主进程、预加载和 Renderer 全部产物存在。
- [ ] 启动 Electron，确认数据库生成、首页可见且无启动错误。
- [ ] 写清启动方式、数据库位置、已完成和未完成范围。

