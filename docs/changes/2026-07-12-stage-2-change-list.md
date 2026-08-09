# 第二阶段变更清单

## 成长塔

- 新增独立类型、Repository、Service、Zustand 状态、桌面通信和管理页面。
- 支持新增、编辑、详情、删除、搜索、排序、地图版本筛选和输入校验。
- 修改、删除前写入历史快照；删除必须二次确认。
- 使用 `(map_id, identity_key)` 阻止同地图版本重复记录。

## 英雄塔

- 使用与成长塔完全分开的类型、Repository、Service、状态、桌面通信和数据库表。
- 功能与成长塔一致，但没有共享业务 Repository 或 Service。

## 数据库

- 新增第 2 版迁移：两类塔增加 `internal_id`、`legacy_id`、`identity_key` 和各自唯一索引。
- 新增 `migration_batches`，保存正式迁移批次和防重信息。
- 真实数据库未应用第 2 版迁移，仍停在第 1 版。

## 旧数据迁移工具

- `scripts/migration/analyze-legacy-data.ts`：只分析，不写库。
- `scripts/migration/preview-legacy-migration.ts`：生成 dry-run JSON、Markdown、文件清单和日志。
- `scripts/migration/validate-migration.ts`：校验源地图哈希和预览数量。
- `scripts/migration/migrate-legacy-data.ts`：正式入口，必须显式提供 `--execute` 和预览路径。
- 正式执行代码包含一致性备份、单事务写入、失败回滚、批次指纹和重复迁移拦截；本轮没有执行。

## 测试

- 新增长塔/英雄塔 Repository 和 Service 测试。
- 新增桌面通信、页面交互、字段映射、dry-run 零写入、事务回滚、备份生成和批次防重测试。

## 实际新增文件

- `src/database/migrations/002-tower-identity-and-migration-batches.ts`
- `src/shared/utils/tower-identity.ts`
- `src/shared/components/towers/TowerManagementPage.tsx`
- `src/test/database-fixture.ts`
- `src/modules/growth-towers/types/growth-tower.ts`
- `src/modules/growth-towers/repository/growth-tower-repository.ts`
- `src/modules/growth-towers/repository/__tests__/growth-tower-repository.test.ts`
- `src/modules/growth-towers/services/growth-tower-service.ts`
- `src/modules/growth-towers/services/growth-towers-client.ts`
- `src/modules/growth-towers/services/__tests__/growth-tower-service.test.ts`
- `src/modules/growth-towers/store/growth-towers-store.ts`
- `src/modules/growth-towers/pages/GrowthTowersPage.tsx`
- `src/modules/hero-towers/types/hero-tower.ts`
- `src/modules/hero-towers/repository/hero-tower-repository.ts`
- `src/modules/hero-towers/repository/__tests__/hero-tower-repository.test.ts`
- `src/modules/hero-towers/services/hero-tower-service.ts`
- `src/modules/hero-towers/services/hero-towers-client.ts`
- `src/modules/hero-towers/services/__tests__/hero-tower-service.test.ts`
- `src/modules/hero-towers/store/hero-towers-store.ts`
- `src/modules/hero-towers/pages/HeroTowersPage.tsx`
- `src/electron/ipc/growth-towers-ipc.ts`
- `src/electron/ipc/hero-towers-ipc.ts`
- `src/electron/ipc/__tests__/growth-towers-ipc.test.ts`
- `src/electron/ipc/__tests__/hero-towers-ipc.test.ts`
- `src/app/__tests__/TowerPages.test.tsx`
- `scripts/migration/analyze-legacy-data.ts`
- `scripts/migration/preview-legacy-migration.ts`
- `scripts/migration/validate-migration.ts`
- `scripts/migration/migrate-legacy-data.ts`
- `scripts/migration/lib/types.ts`
- `scripts/migration/lib/legacy-loader.ts`
- `scripts/migration/lib/legacy-mapper.ts`
- `scripts/migration/lib/analysis.ts`
- `scripts/migration/lib/dry-run.ts`
- `scripts/migration/lib/report-writer.ts`
- `scripts/migration/lib/migration-runner.ts`
- `scripts/migration/lib/__tests__/legacy-mapper.test.ts`
- `scripts/migration/lib/__tests__/dry-run.test.ts`
- `scripts/migration/lib/__tests__/migration-runner.test.ts`
- `docs/migration/legacy-data-analysis.md`
- `docs/changes/2026-07-12-stage-2-change-list.md`
- `docs/superpowers/specs/2026-07-11-tower-management-and-legacy-migration-design.md`
- `docs/superpowers/plans/2026-07-11-tower-management-and-legacy-migration.md`

## 实际修改文件

- `README.md`
- `.gitignore`
- `package.json`
- `package-lock.json`
- `tsconfig.electron.json`
- `docs/architecture/database-schema.md`
- `src/database/migrations/migrate.ts`
- `src/database/__tests__/migrations.test.ts`
- `src/app/App.tsx`
- `src/app/styles.css`
- `src/app/__tests__/App.test.tsx`
- `src/electron/main.ts`
- `src/electron/preload-api.ts`
- `src/electron/ipc/channels.ts`
- `src/electron/__tests__/preload-api.test.ts`
- `src/shared/types/desktop-api.ts`
