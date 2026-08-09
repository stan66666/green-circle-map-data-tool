# Tower Management And Legacy Migration Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 完成成长塔与英雄塔独立管理，并生成不修改数据库的旧数据迁移预览。

**Architecture:** 两类塔各自拥有 Repository、Service、类型、IPC 和状态；共享组件只处理展示。迁移工具读取旧 JSON/CSV，输出可审计预览，正式命令备份后在单事务内写入。

**Tech Stack:** Electron 43、React 19、TypeScript 严格模式、Zustand、Node `node:sqlite`、Vitest、tsx。

## Global Constraints

- 不修改或删除旧 `data/` 和地图文件。
- 不自动执行正式旧数据迁移。
- `h02S` 按用户确认归成长塔，英雄侧记录作为跨类重复跳过。
- 非等值攻击区间不写入 `attack REAL`；攻击间隔不猜测成攻击速度。
- 成长塔与英雄塔不得共用 Repository、Service 或数据库表。

---

### Task 1: 唯一键与数据库迁移

**Files:** `src/database/migrations/002-tower-identity-and-migration-batches.ts`、`src/database/migrations/migrate.ts`、`src/database/__tests__/migrations.test.ts`

**Produces:** 两张塔表的 `internal_id`、`legacy_id`、`identity_key`、独立唯一索引和 `migration_batches` 表。

- [ ] 先修改迁移测试，要求迁移版本 1、2 各执行一次并存在唯一索引。
- [ ] 运行该测试，确认因版本 2 尚不存在失败。
- [ ] 实现版本 2 迁移，给旧行生成 `record:<id>` 回填键，再创建唯一索引。
- [ ] 运行迁移测试，要求重复执行仍只有两条迁移记录。

### Task 2: 成长塔与英雄塔核心层

**Files:** `src/modules/growth-towers/{types,repository,services}`、`src/modules/hero-towers/{types,repository,services}` 及各自测试。

**Produces:** 独立 CRUD、查询、地图筛选、排序、快照和重复拦截接口。

- [ ] 分别写 Repository 失败测试，覆盖新增、更新快照、删除快照、地图隔离、搜索与排序。
- [ ] 实现两个独立 Repository，仅使用参数绑定和事务。
- [ ] 分别写 Service 失败测试，覆盖必填字段、数值、JSON、地图存在、唯一键优先级、重复和删除确认。
- [ ] 实现两个独立 Service；统一错误为可显示中文消息。
- [ ] 运行两模块测试和完整 Node 测试。

### Task 3: IPC 与管理页面

**Files:** `src/electron/ipc/*`、`src/electron/main.ts`、`src/electron/preload*`、`src/shared/types/desktop-api.ts`、两类塔的 store/client/page/component、共享塔 UI 组件。

**Produces:** 成长塔和英雄塔列表、新增、编辑、详情、搜索、排序、地图版本筛选及二次删除确认。

- [ ] 先写 IPC 固定通道测试与两页交互失败测试。
- [ ] 接入独立主进程 Service 和固定预加载方法。
- [ ] 实现共享无业务表格/表单组件与两套独立 store/client/page。
- [ ] 运行交互测试，确认页面不直接访问 SQL 或文件系统。

### Task 4: 旧数据分析与 dry-run

**Files:** `scripts/migration/lib/*`、`scripts/migration/analyze-legacy-data.ts`、`scripts/migration/preview-legacy-migration.ts`、`scripts/migration/validate-migration.ts`、迁移测试。

**Produces:** 文件清单、字段映射、候选、重复、缺失、unresolved、预览 JSON/Markdown 和日志。

- [ ] 先写字段映射测试，断言 `tower_id` 成为 `internalId`，等值攻击区间可转换，非等值区间与攻击间隔产生字段问题。
- [ ] 先写 dry-run 测试，断言数据库行数不变且 `h02S` 英雄记录只计为重复跳过。
- [ ] 实现只读加载、分类、映射、数据库查重和报告生成。
- [ ] 对 `data/current` 运行 dry-run，保存到 `app_data/migration/previews/`。

### Task 5: 正式迁移代码与安全测试

**Files:** `scripts/migration/migrate-legacy-data.ts`、`scripts/migration/lib/migration-runner.ts`、迁移事务测试。

**Produces:** 仅在显式 `--execute --preview <file>` 时运行的备份、批次防重、事务迁移和回滚能力。

- [ ] 写临时数据库事务回滚测试，制造英雄写入失败并断言成长写入和批次记录全部回滚。
- [ ] 实现预览指纹校验、数据库备份、单事务和批次记录。
- [ ] 实现成功/跳过/失败/未识别日志；默认无 `--execute` 时拒绝写入。
- [ ] 只运行测试，不对真实 `green-circle.db` 执行正式命令。

### Task 6: 文档、Git 与完整验证

**Files:** `docs/migration/*`、`docs/changes/2026-07-11-stage-2-change-list.md`、`README.md`、`.gitignore`

**Produces:** 旧数据报告、字段映射、dry-run 摘要、变更清单、Git 安装建议和验收记录。

- [ ] 记录 Git 检查结果；不自动安装 Git。
- [ ] 运行 `npm.cmd test`、`npm.cmd run typecheck`、`npm.cmd run build`、旧 Python 70 项测试和 `npm.cmd audit --offline`。
- [ ] 核对真实数据库塔表行数未因 dry-run 改变。
- [ ] 汇报完成项、数据质量问题和需要用户确认的正式迁移前置条件。

