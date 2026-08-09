# 正式迁移前最后准备变更清单

## 数据结构

- 新增第 3 版迁移 `003-tower-attack-bounds-and-interval.ts`。
- 成长塔和英雄塔分别增加 `attack_min`、`attack_max`、`attack_interval`。
- 保留 `attack` 和 `attack_speed`，旧攻击间隔不写入攻击速度。
- 类型、Repository、Service、列表、表单、详情、排序和快照全部支持三个新字段。

## 迁移映射

- 14 条上下限相同：`attack`、`attack_min`、`attack_max` 保存相同真实值。
- 37 条上下限不同：`attack` 留空，真实下限和上限分别保存。
- 51 条攻击间隔写入 `attack_interval`，`attack_speed` 写入 0 条。
- 51 条技能数组与旧 JSON 原文逐条完全一致。

## 地图登记

- 新增安全命令 `npm.cmd run map:register-current`。
- 命令先校验原图哈希，哈希不一致时不会打开或迁移数据库。
- 哈希一致后先备份数据库，再通过 MapFileService、MapService 和 MapRepository 登记。
- 登记地图 ID：`44034ea2-1d28-4bf0-9da3-549072827188`。
- SHA-256：`619695781a68d987f9fd61da7d0ce7af56c3c732ba0e1cbee37b4a2c8f877996`。

## Dry-run

- 原始记录 52，有效候选 51。
- 成长塔 17，英雄塔 34。
- 重复跳过 1，无法分类 0，预计新增 51。
- 剑圣塔 `h02S` 只保留在成长塔候选中。
- 正式塔表没有写入数据。

## 新增文件

- `src/database/migrations/003-tower-attack-bounds-and-interval.ts`
- `scripts/maps/register-current-map.ts`
- `scripts/maps/__tests__/register-current-map.test.ts`
- `docs/superpowers/plans/2026-07-12-pre-migration-final-preparation.md`
- `docs/changes/2026-07-12-pre-migration-final-preparation.md`

## 主要修改文件

- `src/database/migrations/migrate.ts`
- `src/database/__tests__/migrations.test.ts`
- `src/modules/growth-towers/types/growth-tower.ts`
- `src/modules/growth-towers/repository/growth-tower-repository.ts`
- `src/modules/growth-towers/services/growth-tower-service.ts`
- `src/modules/growth-towers/pages/GrowthTowersPage.tsx`
- `src/modules/hero-towers/types/hero-tower.ts`
- `src/modules/hero-towers/repository/hero-tower-repository.ts`
- `src/modules/hero-towers/services/hero-tower-service.ts`
- `src/modules/hero-towers/pages/HeroTowersPage.tsx`
- `src/shared/components/towers/TowerManagementPage.tsx`
- `scripts/migration/lib/types.ts`
- `scripts/migration/lib/legacy-mapper.ts`
- `scripts/migration/lib/migration-runner.ts`
- `scripts/migration/lib/report-writer.ts`
- 两类塔和迁移工具的相关测试文件
- `package.json`、`tsconfig.electron.json`、`README.md`、`.gitignore`
