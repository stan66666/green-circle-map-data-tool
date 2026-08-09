# 对局记录模块实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**目标：** 按已定稿设计实现可追溯、可软删除、支持两类塔独立明细的完整对局记录模块。

**架构：** `battle_records` 保存对局主记录与地图快照；`battle_record_growth_towers`、`battle_record_hero_towers` 分别保存两类塔汇总明细和真实外键。`BattleRecordService` 是业务规则唯一入口，通过三个 Repository 在单一事务中创建、更新、换图、快照和软删除。

**技术栈：** Electron 43、React 19、TypeScript 严格模式、Zustand、Node `node:sqlite`、Vitest、Testing Library、Vite。

## 全局约束

- 不修改原始地图和旧 `data/` 数据。
- 不创建怪物、波次、Boss、图表、排行榜或推荐算法。
- 成长塔和英雄塔使用独立明细表、独立真实外键和独立唯一约束。
- 页面、Store 和 IPC 不得直接访问 Repository 或 SQL。
- 所有写操作必须通过 `BattleRecordService`。
- 所有可空数值必须严格区分 `NULL` 与明确输入的 0。
- `result` 仅允许 `success`、`failure`、`unfinished`。
- `tower_data_status` 仅允许 `not_recorded`、`recorded`。
- 迁移、创建、修改、换图、快照和软删除都必须有事务与失败回滚测试。
- 实施过程使用 TDD：先写失败测试，确认失败原因正确，再写最小实现。
- 任何真实数据库迁移前必须生成一致性备份并记录迁移前 SHA-256。

---

## 预计文件范围

### 预计新增代码和测试文件：34 个

1. `src/database/migrations/005-battle-record-integrity-and-snapshots.ts`
2. `src/database/connection/migration-backup.ts`
3. `src/database/connection/__tests__/migration-backup.test.ts`
4. `src/modules/battle-records/types/battle-record.ts`
5. `src/modules/battle-records/types/battle-record-error.ts`
6. `src/modules/battle-records/repository/battle-record-repository.ts`
7. `src/modules/battle-records/repository/battle-record-growth-tower-repository.ts`
8. `src/modules/battle-records/repository/battle-record-hero-tower-repository.ts`
9. `src/modules/battle-records/repository/__tests__/battle-record-repository.test.ts`
10. `src/modules/battle-records/repository/__tests__/battle-record-growth-tower-repository.test.ts`
11. `src/modules/battle-records/repository/__tests__/battle-record-hero-tower-repository.test.ts`
12. `src/modules/battle-records/services/battle-record-validation.ts`
13. `src/modules/battle-records/services/battle-record-snapshot.ts`
14. `src/modules/battle-records/services/battle-duration.ts`
15. `src/modules/battle-records/services/battle-record-service.ts`
16. `src/modules/battle-records/services/battle-records-client.ts`
17. `src/modules/battle-records/services/__tests__/battle-record-validation.test.ts`
18. `src/modules/battle-records/services/__tests__/battle-record-snapshot.test.ts`
19. `src/modules/battle-records/services/__tests__/battle-duration.test.ts`
20. `src/modules/battle-records/services/__tests__/battle-record-service.test.ts`
21. `src/modules/battle-records/store/battle-records-store.ts`
22. `src/modules/battle-records/store/battle-record-editor-store.ts`
23. `src/modules/battle-records/store/__tests__/battle-records-store.test.ts`
24. `src/modules/battle-records/store/__tests__/battle-record-editor-store.test.ts`
25. `src/modules/battle-records/components/BattleRecordFormDialog.tsx`
26. `src/modules/battle-records/components/BattleTowerSelector.tsx`
27. `src/modules/battle-records/components/BattleTowerUsageTable.tsx`
28. `src/modules/battle-records/components/BattleRecordDetailDialog.tsx`
29. `src/modules/battle-records/components/BattleRecordDeleteDialog.tsx`
30. `src/modules/battle-records/pages/BattleRecordsPage.tsx`
31. `src/modules/battle-records/components/__tests__/BattleRecordFormDialog.test.tsx`
32. `src/modules/battle-records/pages/__tests__/BattleRecordsPage.test.tsx`
33. `src/electron/ipc/battle-records-ipc.ts`
34. `src/electron/ipc/__tests__/battle-records-ipc.test.ts`

### 预计生成桌面验收文件：5 个

- `docs/screenshots/battle-records/README.md`
- `docs/screenshots/battle-records/list.png`
- `docs/screenshots/battle-records/create.png`
- `docs/screenshots/battle-records/detail.png`
- `docs/screenshots/battle-records/edit-map.png`

### 预计修改现有文件：32 个

- 数据库与测试：4 个。
- 地图模块与测试：6 个。
- 成长塔模块与测试：5 个。
- 英雄塔模块与测试：5 个。
- Electron、预加载和共享 API：5 个。
- App、样式和页面测试：4 个。
- README 与数据库文档：3 个。

详细文件在各阶段逐项列出；同一文件跨阶段出现时，总数只计算一次。

---

## 最终类型接口草案

```ts
export type BattleRecordResult = 'success' | 'failure' | 'unfinished';
export type TowerDataStatus = 'not_recorded' | 'recorded';
export type BattleRecordDeletionScope = 'active' | 'withDeleted' | 'deletedOnly';

export interface BattleRecord {
  id: string;
  mapId: string;
  mapNameSnapshot: string;
  mapVersionSnapshot: string;
  mapFileHashSnapshot: string;
  playedAt: string;
  playerCount: number | null;
  difficulty: string;
  durationSeconds: number | null;
  result: BattleRecordResult;
  towerDataStatus: TowerDataStatus;
  notes: string;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface BattleRecordGrowthTower {
  id: string;
  battleRecordId: string;
  growthTowerId: string;
  towerNameSnapshot: string;
  towerInternalIdSnapshot: string | null;
  towerLegacyIdSnapshot: string | null;
  towerIdentityKeySnapshot: string;
  towerTypeSnapshot: string;
  towerUpdatedAtSnapshot: string;
  finalLevel: number | null;
  totalDamage: number | null;
  kills: number | null;
  investment: number | null;
  extraData: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface BattleRecordHeroTower extends Omit<BattleRecordGrowthTower, 'growthTowerId'> {
  heroTowerId: string;
}

export interface BattleRecordDetail {
  record: BattleRecord;
  growthTowers: BattleRecordGrowthTower[];
  heroTowers: BattleRecordHeroTower[];
  currentMapStatus: 'active' | 'archived';
  currentGrowthTowerStatuses: Record<string, 'active' | 'deleted'>;
  currentHeroTowerStatuses: Record<string, 'active' | 'deleted'>;
}
```

创建、更新、筛选、快照和错误类型在阶段 2、3 中补全，后续任务必须复用这些确切命名。

---

# 阶段 1：Migration 5、数据表、外键和索引

## Migration 5 核心结构

### battle_records 完整字段

| 字段 | SQL 类型 | 约束 |
| --- | --- | --- |
| id | TEXT | PRIMARY KEY |
| map_id | TEXT | NOT NULL，FK maps.id |
| map_name_snapshot | TEXT | NOT NULL，trim 后非空 |
| map_version_snapshot | TEXT | NOT NULL，trim 后非空 |
| map_file_hash_snapshot | TEXT | NOT NULL，trim 后非空 |
| played_at | TEXT | NOT NULL |
| player_count | INTEGER | NULL 或 > 0 |
| difficulty | TEXT | NOT NULL，trim 后非空 |
| duration_seconds | INTEGER | NULL 或 >= 0 |
| result | TEXT | success/failure/unfinished |
| tower_data_status | TEXT | not_recorded/recorded |
| notes | TEXT | NOT NULL DEFAULT '' |
| created_at | TEXT | NOT NULL |
| updated_at | TEXT | NOT NULL |
| deleted_at | TEXT | NULL 或 trim 后非空 |

外键：`map_id REFERENCES maps(id) ON DELETE RESTRICT ON UPDATE RESTRICT`。

### battle_record_growth_towers 完整字段

| 字段 | SQL 类型 | 约束 |
| --- | --- | --- |
| id | TEXT | PRIMARY KEY |
| battle_record_id | TEXT | NOT NULL，FK battle_records.id |
| growth_tower_id | TEXT | NOT NULL，FK growth_towers.id |
| tower_name_snapshot | TEXT | NOT NULL，trim 后非空 |
| tower_internal_id_snapshot | TEXT | NULL |
| tower_legacy_id_snapshot | TEXT | NULL |
| tower_identity_key_snapshot | TEXT | NOT NULL，trim 后非空 |
| tower_type_snapshot | TEXT | NOT NULL，trim 后非空 |
| tower_updated_at_snapshot | TEXT | NOT NULL |
| final_level | INTEGER | NULL 或 > 0 |
| total_damage | REAL | NULL 或 >= 0 |
| kills | INTEGER | NULL 或整数 >= 0 |
| investment | REAL | NULL 或 >= 0 |
| extra_data | TEXT | NOT NULL、json_valid、DEFAULT '{}' |
| created_at | TEXT | NOT NULL |
| updated_at | TEXT | NOT NULL |

外键：

- `battle_record_id REFERENCES battle_records(id) ON DELETE CASCADE ON UPDATE RESTRICT`
- `growth_tower_id REFERENCES growth_towers(id) ON DELETE RESTRICT ON UPDATE RESTRICT`

唯一约束：`UNIQUE(battle_record_id, growth_tower_id)`。

### battle_record_hero_towers 完整字段

字段与成长塔明细一致，将 `growth_tower_id` 改为 `hero_tower_id`。

外键：

- `battle_record_id REFERENCES battle_records(id) ON DELETE CASCADE ON UPDATE RESTRICT`
- `hero_tower_id REFERENCES hero_towers(id) ON DELETE RESTRICT ON UPDATE RESTRICT`

唯一约束：`UNIQUE(battle_record_id, hero_tower_id)`。

### 旧表处理

- 最终结构不保留 `battle_record_towers`。
- 当前 `battle_records` 和 `battle_record_towers` 均为 0 条，不迁移业务行。
- Migration 先用事务内守卫断言两表行数总和为 0。
- 任一表出现非 0 行时立即失败并回滚，不猜测旧 `duration` 单位，不删除旧表。
- 守卫通过后先删除旧子表，再删除旧主表，然后创建三张最终表。

### 索引

- `idx_battle_records_active_played_at`
- `idx_battle_records_active_map_played_at`
- `idx_battle_records_active_result_played_at`
- `idx_battle_records_played_at`
- `idx_battle_records_deleted_at`
- `idx_battle_record_growth_record_id`
- `idx_battle_record_growth_tower_record`
- `idx_battle_record_hero_record_id`
- `idx_battle_record_hero_tower_record`

### 软删除字段

Migration 为 `maps`、`growth_towers`、`hero_towers` 增加 `deleted_at TEXT`；`battle_records` 创建时直接包含 `deleted_at`。

地图哈希和两类塔身份唯一索引保持全表唯一，不改为只约束活动行。

## 预计文件

**新增：**

- `src/database/migrations/005-battle-record-integrity-and-snapshots.ts`
- `src/database/connection/migration-backup.ts`
- `src/database/connection/__tests__/migration-backup.test.ts`

**修改：**

- `src/database/migrations/migrate.ts`
- `src/database/connection/database.ts`
- `src/database/__tests__/migrations.test.ts`
- `src/test/database-fixture.ts`

## 实施步骤

- [ ] 修改 migration 测试，先断言版本 5、三张最终表、`deleted_at`、外键、CHECK、唯一约束和索引存在。
- [ ] 增加“旧对局表非空时版本 5 完整回滚”测试，断言旧表和 schema version 4 保持不变。
- [ ] 运行测试并确认因 migration 5 尚不存在而失败。
- [ ] 实现 `005-battle-record-integrity-and-snapshots.ts`，使用单一 SQL 事务内容和旧表零行守卫。
- [ ] 在 `migrate.ts` 注册版本 5，并导出 `latestMigrationVersion`、`hasPendingMigrations(database)`。
- [ ] 编写备份失败测试：版本 4 文件数据库打开前必须生成 `green-circle-before-schema-v5-YYYY-MM-DDTHH-mm-ss-SSS.db`，内存数据库不备份。
- [ ] 实现 `migration-backup.ts`，使用 SQLite `VACUUM INTO` 生成一致性备份，不直接复制 WAL 数据库文件。
- [ ] 修改 `openDatabase`：检测到文件数据库有待执行迁移时先备份，再调用 `runMigrations`；备份失败时不得执行 migration。
- [ ] 更新测试 fixture，使测试地图、成长塔和英雄塔可插入 `deleted_at = NULL`。
- [ ] 运行迁移和备份测试，确认全部通过。

## 执行命令

```powershell
npm.cmd run typecheck
```

## 测试命令

```powershell
npm.cmd test -- src/database/__tests__/migrations.test.ts src/database/connection/__tests__/migration-backup.test.ts
```

预期：目标测试全部通过；真实 `app_data/database/green-circle.db` 的 schema version 仍为 4，因为本阶段只使用内存和临时数据库。

## 验收标准

- 版本 4 到 5 的临时数据库升级成功。
- 意外旧对局数据导致迁移失败且原结构不变。
- 三张表字段与本计划完全一致。
- 外键 `ON DELETE`、`ON UPDATE`、唯一约束和 CHECK 实际生效。
- 备份失败时 migration 不开始。
- 不修改真实数据库。

## 失败回滚

- 代码阶段：只撤回本阶段文件，不触碰真实数据库。
- 临时数据库：删除临时测试目录即可，不执行正式恢复。
- 若误触真实 migration：立即停止程序，用 `Get-ChildItem app_data\backups\green-circle-before-schema-v5-*.db | Sort-Object LastWriteTime -Descending | Select-Object -First 1` 取得最新备份，再将其 `FullName` 传给 `npm.cmd run migration:restore -- --backup` 并附加 `--execute`，随后复核 schema version 和 SHA-256。

---

# 阶段 2：类型定义、三个 Repository 和 Repository 测试

## 类型计划

`battle-record.ts` 必须定义：

- `BattleRecord`
- `BattleRecordResult`
- `TowerDataStatus`
- `BattleRecordGrowthTower`
- `BattleRecordHeroTower`
- `BattleRecordCreateInput`
- `BattleRecordUpdateInput`
- `BattleRecordDetail`
- `BattleRecordSummary`
- `BattleRecordFilters`
- `BattleRecordSnapshot`
- `BattleRecordDeletionScope`
- 两类塔明细输入类型

`BattleRecordUpdateInput` 必须包含：`expectedUpdatedAt`、`confirmMapChange`。两类数值属性使用 `number | null`，不使用可选数字掩盖空值。

`battle-record-error.ts` 定义 `BattleRecordValidationError` 和稳定错误代码联合类型，不使用 `any`。

## Repository 计划

### BattleRecordRepository

方法草案：

```ts
list(filters: BattleRecordFilters): BattleRecordSummary[];
getById(id: string, scope?: BattleRecordDeletionScope): BattleRecord | null;
insert(record: PersistedBattleRecordInput): BattleRecord;
update(record: PersistedBattleRecordInput, expectedUpdatedAt: string): BattleRecord;
softDelete(id: string, expectedUpdatedAt: string, deletedAt: string): void;
insertSnapshot(snapshotId: string, mapId: string, targetId: string, snapshotType: string, snapshot: BattleRecordSnapshot, capturedAt: string): void;
listSnapshots(recordId: string): BattleRecordSnapshot[];
getSnapshot(snapshotId: string): BattleRecordSnapshot | null;
withTransaction<T>(operation: () => T): T;
```

列表查询一次返回主记录、成长塔数量、英雄塔数量和已知伤害合计。搜索使用地图快照、难度、备注以及两张明细表中的塔名称快照；不得逐行查询。

过滤支持：搜索、`mapId`、`dateFrom`、`dateTo`、`result`、`towerDataStatus`、`deletionScope`、排序方向。

### BattleRecordGrowthTowerRepository

```ts
listByRecordIds(recordIds: string[]): Map<string, BattleRecordGrowthTower[]>;
replaceForRecord(recordId: string, items: PersistedBattleRecordGrowthTowerInput[]): void;
deleteForRecord(recordId: string): void;
hasTowerReference(growthTowerId: string): boolean;
```

### BattleRecordHeroTowerRepository

接口与成长塔一致，使用 `heroTowerId` 和英雄塔表。

两个明细 Repository 的批量读取必须使用 `IN (...)` 参数绑定。空 ID 数组直接返回空 Map，不生成非法 SQL。

## 软删除查询计划

地图、成长塔、英雄塔 Repository 增加明确查询范围：

- 默认活动记录。
- 包含已删除或已归档。
- 仅已删除或已归档。

`getByIds` 必须支持历史模式，一次读取详情所需的全部当前塔状态，防止 N+1。

## 预计文件

**新增：** 类型 2 个、Repository 3 个、Repository 测试 3 个，共 8 个。

**修改：**

- `src/modules/maps/types/map.ts`
- `src/modules/maps/repository/map-repository.ts`
- `src/modules/maps/repository/__tests__/map-repository.test.ts`
- `src/modules/growth-towers/types/growth-tower.ts`
- `src/modules/growth-towers/repository/growth-tower-repository.ts`
- `src/modules/growth-towers/repository/__tests__/growth-tower-repository.test.ts`
- `src/modules/hero-towers/types/hero-tower.ts`
- `src/modules/hero-towers/repository/hero-tower-repository.ts`
- `src/modules/hero-towers/repository/__tests__/hero-tower-repository.test.ts`

## 实施步骤

- [ ] 创建严格类型文件，先运行 typecheck 确认尚未实现的导入导致失败。
- [ ] 分别写三个 Repository 失败测试，覆盖创建、批量读取、筛选、软删除范围和引用检查。
- [ ] 增加同局同成长塔、同局同英雄塔唯一约束测试；增加两类表相同文本 ID 可并存测试。
- [ ] 增加 `NULL` 与 0 往返映射测试。
- [ ] 实现三个 Repository，只做 SQL、映射和事务接口。
- [ ] 修改地图和两类塔 Repository，默认排除 `deleted_at`，并提供包含与仅删除查询。
- [ ] 增加 `getByIds` 批量历史读取，断言详情查询数量固定。
- [ ] 运行 Repository 测试和 typecheck。

## 执行命令

```powershell
npm.cmd run typecheck
```

## 测试命令

```powershell
npm.cmd test -- src/modules/battle-records/repository src/modules/maps/repository src/modules/growth-towers/repository src/modules/hero-towers/repository
```

## 验收标准

- 三个 Repository 边界独立。
- 默认查询排除软删除，显式范围可读取软删除。
- 搜索、地图、日期、结果、塔状态筛选正确。
- 详情最多使用主记录、成长塔明细、英雄塔明细和批量当前状态查询，不按塔循环 SQL。
- 唯一、外键、`NULL` 与 0 测试通过。

## 失败回滚

删除本阶段新增文件并撤回九个现有模块文件的变更；migration 5 测试结构保留，不执行真实数据库迁移。

---

# 阶段 3：BattleRecordService、校验、快照和事务测试

## Service 依赖

```ts
interface BattleRecordServiceDependencies {
  battleRecords: BattleRecordRepository;
  growthUsages: BattleRecordGrowthTowerRepository;
  heroUsages: BattleRecordHeroTowerRepository;
  maps: MapRepository;
  growthTowers: GrowthTowerRepository;
  heroTowers: HeroTowerRepository;
  createId: () => string;
  now: () => string;
  log: (entry: BattleRecordLogEntry) => void;
}
```

## Service 方法

```ts
create(input: BattleRecordCreateInput): BattleRecordDetail;
update(id: string, input: BattleRecordUpdateInput): BattleRecordDetail;
get(id: string, scope?: BattleRecordDeletionScope): BattleRecordDetail | null;
list(filters?: BattleRecordFilters): BattleRecordSummary[];
softDelete(id: string, expectedUpdatedAt: string, confirmed: boolean): void;
listSnapshots(id: string): BattleRecordSnapshot[];
```

## 校验规则

- 地图必须存在且新增/普通编辑时未归档。
- 难度 trim 后非空，`unknown` 合法。
- 结果必须为三值之一。
- `playerCount`、`finalLevel` 为 `NULL` 或正整数。
- 时长、伤害、击杀、投入为 `NULL` 或非负有限数字；击杀必须是整数。
- `not_recorded` 必须零明细；`recorded` 允许零明细。
- 导出 `isWinRateEligible(result)`，仅 `success` 和 `failure` 返回 true，`unfinished` 返回 false，为未来胜率口径提供可测试边界。
- 同一数组塔 ID 不重复。
- 成长塔、英雄塔必须存在、未删除并属于所选地图。
- 地图变更必须 `confirmMapChange === true`。
- 地图变更必须在事务中保存旧聚合快照、更新地图快照、清空两类旧明细并写入新明细。
- 更新使用 `expectedUpdatedAt`；不一致抛出并发错误。

## 快照计划

快照 JSON：

```ts
interface BattleRecordSnapshot {
  schemaVersion: 1;
  snapshotType: 'battle_record_update' | 'battle_record_map_change' | 'battle_record_delete';
  capturedAt: string;
  battleRecord: BattleRecord;
  growthTowers: BattleRecordGrowthTower[];
  heroTowers: BattleRecordHeroTower[];
}
```

创建时只保存表内最小身份快照，不写 `data_snapshots`。修改、换图和删除前保存完整聚合快照。解析未知 `schemaVersion` 时抛出可测试错误，不猜测结构。

## 错误处理计划

`BattleRecordValidationError` 包含：

- `code`：稳定联合类型。
- `message`：中文用户提示。
- `field`：可选字段名。
- `details`：日志上下文，不传给页面。

必须覆盖设计文档第 10 节全部错误代码。事务捕获底层错误后记录操作名、记录 ID、错误代码；不记录整份技能 JSON、快照 JSON或敏感路径。

## 预计文件

**新增：** 校验、快照、时长、Service 及四个测试文件，共 8 个。

**修改：** 本阶段不修改页面或数据库文件。

## 实施步骤

- [ ] 写校验失败测试，覆盖所有枚举、数字、`unknown`、空难度、`NULL` 与 0。
- [ ] 实现 `battle-record-validation.ts`，统一规范化输入并抛稳定错误。
- [ ] 写快照失败测试，要求完整保存主记录和两类明细，并拒绝未知版本。
- [ ] 实现 `battle-record-snapshot.ts`。
- [ ] 写时长格式化测试，覆盖 `NULL`、0 秒、59 秒、60 秒、3661 秒。
- [ ] 实现 `battle-duration.ts`，只处理秒数与显示文本，不处理数据库。
- [ ] 写 Service 创建失败测试，覆盖地图、塔、跨地图、重复和状态冲突。
- [ ] 写更新和换图事务失败测试，在删除旧明细后故意使英雄塔插入失败，断言主记录、两类旧明细和快照全部回滚。
- [ ] 写软删除测试，断言快照先写入、明细保留、重复删除报错。
- [ ] 实现 `BattleRecordService` 和事务编排。
- [ ] 运行 Service、Repository 和迁移测试。

## 执行命令

```powershell
npm.cmd run typecheck
```

## 测试命令

```powershell
npm.cmd test -- src/modules/battle-records/services src/modules/battle-records/repository src/database/__tests__/migrations.test.ts
```

## 验收标准

- Service 是所有业务规则唯一入口。
- 创建、编辑、换图、软删除任一步失败均完整回滚。
- 快照可恢复完整对局聚合，不包含完整塔技能和攻击数据。
- 所有稳定错误代码、中文消息和日志上下文可测试。
- `unfinished`、`not_recorded`、`recorded`、`NULL` 与 0 均有明确测试。

## 失败回滚

撤回本阶段 8 个新增文件；Repository 和 migration 阶段保持可独立通过。没有真实数据库变更。

---

# 阶段 4：新增对局、塔选择和塔明细录入

## Zustand 状态拆分

`battle-record-editor-store.ts` 只负责编辑器：

- 新建/编辑模式。
- 基本表单。
- 成长塔选择与明细。
- 英雄塔选择与明细。
- 地图变更确认状态。
- 保存状态和表单错误。

列表、筛选和当前详情不进入该 Store，避免单个超大 Store。

## IPC 和 Desktop API

新增通道：

- `battle-records:list`
- `battle-records:get`
- `battle-records:create`
- `battle-records:update`
- `battle-records:delete`
- `battle-records:list-snapshots`

IPC 只检查参数外形并调用 Service，不复制 Service 校验。

## 页面组件

- `BattleRecordFormDialog`：基本字段、塔状态和保存。
- `BattleTowerSelector`：成长塔/英雄塔分段选择，只显示当前地图活动塔。
- `BattleTowerUsageTable`：最终等级、伤害、击杀、投入；空字符串转换为 `null`。
- `BattleRecordsPage`：先提供新增入口和空列表容器，列表功能在阶段 5 完成。

## 预计文件

**新增：** Client、编辑 Store、Store 测试、三个表单组件、表单测试、页面、IPC 和 IPC 测试，共 10 个。

**修改：**

- `src/shared/types/desktop-api.ts`
- `src/electron/preload-api.ts`
- `src/electron/__tests__/preload-api.test.ts`
- `src/electron/ipc/channels.ts`
- `src/electron/main.ts`
- `src/app/App.tsx`
- `src/app/styles.css`
- `src/app/__tests__/App.test.tsx`
- `src/app/__tests__/TowerPages.test.tsx`

## 实施步骤

- [ ] 写 IPC 和预加载失败测试，断言六个固定方法只调用固定通道。
- [ ] 接入 Service 到 Electron 主进程和 preload。
- [ ] 写编辑 Store 失败测试，覆盖空值、明确 0、地图选择、两类塔分开存储和保存错误保留。
- [ ] 实现 Client 和编辑 Store。
- [ ] 写表单交互失败测试：难度空白拒绝、`unknown` 合法、三种结果、两种塔状态、零明细含义不同。
- [ ] 实现基本信息表单、时长输入和塔信息状态控件。
- [ ] 实现两类塔选择器和明细数值表格；重复塔在页面不可再次选择。
- [ ] 接入新增保存；成功后关闭并刷新，失败时保留全部输入。
- [ ] 用 `BattleRecordsPage` 替换 `App.tsx` 中阶段四占位页。
- [ ] 运行 IPC、Store、表单和 App 测试。

## 执行命令

```powershell
npm.cmd run typecheck
```

## 测试命令

```powershell
npm.cmd test -- src/electron src/modules/battle-records/store src/modules/battle-records/components src/app/__tests__/App.test.tsx src/app/__tests__/TowerPages.test.tsx
```

## 验收标准

- 页面只经 Desktop API 调用 Service。
- 新增对局可关联多条成长塔和英雄塔。
- 空值与 0 不混淆。
- 同塔不可重复选择。
- `not_recorded` 与 `recorded` 零明细明确区分。
- 保存失败不关闭表单、不丢输入。

## 失败回滚

撤回本阶段新增 UI/IPC 文件和九个接入文件；前三阶段核心层仍可独立测试。真实数据库仍不执行 migration 5。

---

# 阶段 5：对局列表、搜索和筛选

## 列表 Store

`battle-records-store.ts` 保存：

- 对局列表。
- 当前筛选条件。
- 当前详情 ID和详情数据。
- 列表加载状态。
- 详情加载状态。
- 页面错误。

筛选字段：`search`、`mapId`、`dateFrom`、`dateTo`、`result`、`towerDataStatus`、`deletionScope`、排序字段和方向。

## 列表列

- 对局时间。
- 地图名称和版本快照。
- 难度。
- 玩家人数。
- 格式化时长。
- 结果。
- 塔信息状态。
- 成长塔数量。
- 英雄塔数量。
- 查看、编辑、删除。

## 预计文件

**新增：** 列表 Store、Store 测试、页面测试，共 3 个。

**修改：** `BattleRecordsPage.tsx` 和 `src/app/styles.css`；样式文件已在总修改数中计算。

## 实施步骤

- [ ] 写列表 Store 失败测试，覆盖默认活动范围、筛选持久化、加载错误和重置。
- [ ] 实现列表 Store，不混入编辑器字段。
- [ ] 写页面失败测试，覆盖搜索、地图、结果、日期和塔状态筛选。
- [ ] 实现列表工具栏和表格。
- [ ] 对 `unfinished` 使用独立文字，不归类为失败。
- [ ] 对塔状态显示三种文字，不按明细数量猜测。
- [ ] 验证一次筛选只触发一次列表请求。

## 执行命令

```powershell
npm.cmd run typecheck
```

## 测试命令

```powershell
npm.cmd test -- src/modules/battle-records/store/__tests__/battle-records-store.test.ts src/modules/battle-records/pages/__tests__/BattleRecordsPage.test.tsx
```

## 验收标准

- 搜索、地图、日期、结果和塔状态筛选可组合。
- 默认不显示软删除记录。
- 未知数字显示“未记录”，不显示 0。
- 列表查询无 N+1。

## 失败回滚

撤回列表 Store、列表测试和页面列表部分；新增对局功能保持可用。

---

# 阶段 6：对局详情和历史快照显示

## 详情内容

- 地图历史名称、版本和 SHA-256。
- 当前地图活动/归档状态。
- 对局基本信息与软删除状态。
- 成长塔历史身份快照和战绩。
- 英雄塔历史身份快照和战绩。
- 当前塔活动/删除状态。
- “查看当前塔资料”入口。
- `not_recorded` 与 `recorded` 零明细的不同提示。

详情一次加载主记录、两类明细和批量当前状态，不逐塔请求。

## 预计文件

**新增：** `BattleRecordDetailDialog.tsx`。

**修改：** `BattleRecordsPage.tsx`、`battle-records-store.ts`、页面测试和样式。

## 实施步骤

- [ ] 写详情页面失败测试，覆盖归档地图、删除塔和两种零明细状态。
- [ ] 扩展列表 Store 的详情加载，不覆盖列表错误。
- [ ] 实现详情弹窗，历史字段和当前字段分区显示。
- [ ] 当前塔入口只打开现有塔详情；已删除塔显示状态，不伪造当前数据。
- [ ] 增加快照读取 Repository/Service 测试，确认 schemaVersion 1 可解析。

## 执行命令

```powershell
npm.cmd run typecheck
```

## 测试命令

```powershell
npm.cmd test -- src/modules/battle-records/pages src/modules/battle-records/services/__tests__/battle-record-snapshot.test.ts
```

## 验收标准

- 已归档地图、已删除塔仍可完整显示历史对局。
- 历史快照和当前资料不会混写。
- 零明细状态显示准确。
- 详情无 N+1。

## 失败回滚

撤回详情组件和详情加载改动；列表与新增功能保持通过。

---

# 阶段 7：编辑对局、更换地图和清空旧塔

## 编辑流程

- 普通字段编辑保留未变化塔的原身份快照。
- 新增塔使用当前最小身份快照。
- 移除塔保留在编辑前完整聚合快照中。
- 地图变化时显示差异提示和清空警告。
- 未确认换图时 Service 拒绝。
- 已确认换图时同事务保存旧聚合、更新地图快照、清空旧塔并写新塔。
- `expectedUpdatedAt` 不一致时拒绝覆盖。

## 预计文件

**新增：** 无。

**修改：** `BattleRecordFormDialog.tsx`、`battle-record-editor-store.ts`、`BattleRecordsPage.tsx`、Service 和对应测试。

## 实施步骤

- [ ] 写普通编辑失败测试，断言原塔快照不因塔改名刷新。
- [ ] 写未确认换图失败测试。
- [ ] 写换图中途失败回滚测试，断言旧地图、旧成长塔、旧英雄塔和旧更新时间全部保留。
- [ ] 写乐观并发冲突测试。
- [ ] 实现编辑器加载现有聚合和差异计算。
- [ ] 实现地图更换确认；确认后在页面清空两类塔选择。
- [ ] 实现 Service 同事务换图和明细替换。
- [ ] 保存成功后刷新列表和详情。

## 执行命令

```powershell
npm.cmd run typecheck
```

## 测试命令

```powershell
npm.cmd test -- src/modules/battle-records/services/__tests__/battle-record-service.test.ts src/modules/battle-records/components/__tests__/BattleRecordFormDialog.test.tsx src/modules/battle-records/store/__tests__/battle-record-editor-store.test.ts
```

## 验收标准

- 普通编辑保存修改前快照。
- 未确认不能换图。
- 确认换图后旧塔关联为 0，新塔全部属于新地图。
- 任一步失败完整回滚。
- 并发旧表单不能覆盖新数据。

## 失败回滚

撤回编辑与换图相关改动；新增、列表和详情保持不变。若临时数据库事务失败，直接丢弃临时数据库。

---

# 阶段 8：对局软删除、删除前快照和塔/地图删除保护

## 对局删除

- 二次确认。
- 事务内读取完整聚合。
- 写 `battle_record_delete` 快照。
- 设置 `deleted_at` 和 `updated_at`。
- 保留两类明细。
- 默认列表隐藏。
- `withDeleted` 和 `deletedOnly` 可查询。
- 重复删除返回 `BATTLE_ALREADY_DELETED`。

## 塔删除

- 两类对局明细 Repository 检查引用，包含已软删除对局。
- 已引用塔：保存塔删除前快照并软删除。
- 未引用塔：保存快照后允许现有硬删除流程。
- 无论软删除还是硬删除，决定都由成长塔/英雄塔 Service 完成。

## 地图归档

- MapService 只提供归档，不提供硬删除。
- 默认地图列表和首页统计排除归档地图。
- 历史详情用包含归档查询。
- 相同哈希归档地图阻止重复添加，并提示归档冲突。

## 预计文件

**新增：** `BattleRecordDeleteDialog.tsx`。

**修改：**

- `src/modules/maps/services/map-service.ts`
- `src/modules/maps/store/maps-store.ts`
- `src/modules/maps/services/__tests__/map-service.test.ts`
- `src/modules/growth-towers/services/growth-tower-service.ts`
- `src/modules/growth-towers/services/__tests__/growth-tower-service.test.ts`
- `src/modules/hero-towers/services/hero-tower-service.ts`
- `src/modules/hero-towers/services/__tests__/hero-tower-service.test.ts`
- 对局页面、Service、Repository 和相关测试。

## 实施步骤

- [ ] 写对局删除失败测试，覆盖确认、快照、软删除、重复删除和显式查询。
- [ ] 实现删除弹窗和对局软删除。
- [ ] 写已引用成长塔硬删除拦截测试。
- [ ] 写已引用英雄塔硬删除拦截测试。
- [ ] 写未引用塔快照后硬删除测试。
- [ ] 注入两个引用查询接口到两类塔 Service，避免 Service 自己执行 SQL。
- [ ] 实现地图归档与三种查询范围。
- [ ] 写归档地图仍可显示历史对局、但不能新建对局测试。
- [ ] 写归档哈希和软删除身份唯一冲突测试。

## 执行命令

```powershell
npm.cmd run typecheck
```

## 测试命令

```powershell
npm.cmd test -- src/modules/battle-records src/modules/maps src/modules/growth-towers src/modules/hero-towers
```

## 验收标准

- 对局删除不删除明细。
- 删除前快照完整。
- 默认查询隐藏删除记录，显式查询可找到。
- 被任意历史对局引用的塔无法硬删除。
- 归档地图和软删除塔不产生孤立外键或重复身份。

## 失败回滚

撤回软删除 Service/UI 改动；migration 中的 `deleted_at` 字段可以保留未使用，不对真实数据库执行手工 SQL。

---

# 阶段 9：全量测试、正式迁移、构建和桌面实际验收

## 预计文件

**新增：** `docs/screenshots/battle-records/README.md` 和四张 PNG 验收截图，共 5 个。

**修改：** `src/modules/battle-records/README.md`、`README.md`、`docs/architecture/database-schema.md`，共 3 个。

## 文档和接入

**修改：**

- `src/modules/battle-records/README.md`
- `README.md`
- `docs/architecture/database-schema.md`

记录 migration 5、三表关系、软删除范围、启动方式和验收结果。

## 测试命令

依次运行：

```powershell
npm.cmd test
npm.cmd run typecheck
npm.cmd run build:renderer
npm.cmd run build:electron
python -m unittest discover -s tests -p "test_*.py"
npm.cmd audit
```

预期：所有新项目测试、旧 Python 70 项测试、TypeScript、React、Electron 主进程、预加载构建和安全审计全部通过。

## 正式数据库迁移前检查

```powershell
(Get-FileHash -LiteralPath 'app_data\database\green-circle.db' -Algorithm SHA256).Hash
npm.cmd run migration:post-smoke
```

必须确认：

- schema version 4。
- 地图 1。
- 成长塔 17。
- 英雄塔 34。
- 旧 `battle_records` 0。
- 旧 `battle_record_towers` 0。

任一不一致立即停止。

## 执行命令：Migration 5

通过正常桌面启动触发 `openDatabase`：

```powershell
npm.cmd start
```

启动前代码必须自动生成 `app_data/backups/green-circle-before-schema-v5-YYYY-MM-DDTHH-mm-ss-SSS.db`。记录备份路径、迁移前后数据库 SHA-256 和 schema version。

迁移后确认：

- schema version 5。
- 三张最终对局表存在。
- 旧 `battle_record_towers` 不存在。
- 地图、成长塔、英雄塔数量仍为 1/17/34。
- 正式对局记录仍为 0。
- `foreign_key_check` 返回 0 条。

## 桌面 CRUD 验收隔离

正式数据库不写测试对局。桌面 CRUD 验收使用临时运行根目录：

1. 在 `%TEMP%\green-circle-battle-acceptance\app_data\database\` 放置正式迁移后数据库副本。
2. 从该临时目录启动项目绝对路径，使开发模式 `process.cwd()` 指向临时根目录。
3. 在临时副本中创建 success、failure、unfinished、not_recorded、recorded 零明细和具体塔明细样例。
4. 实际操作搜索、筛选、详情、编辑、换图和软删除。
5. 截图保存到 `docs/screenshots/battle-records/`。
6. 不将临时验收数据复制回正式数据库。

## 实际页面验收

- 列表：搜索、地图、日期、结果、塔状态筛选。
- 新增：难度 unknown、三种结果、空数字、明确 0、两类塔选择。
- 详情：地图快照、当前状态、两类塔快照、两种零明细提示。
- 编辑：普通字段、差异提示、换图确认和旧塔清空。
- 删除：二次确认、软删除、默认隐藏、显式查询可见。
- 首页：正式数据库对局数仍为 0；临时副本按活动对局计数。

## 最终验收标准

- 设计文档和本计划所有规则都有对应测试。
- migration 5 正式执行成功且备份有效。
- 正式地图和塔数据未改变。
- 正式数据库没有测试对局污染。
- 临时数据库完成桌面 CRUD 实际验收。
- 五个验收文件生成并可查看。
- 没有未完成的测试、构建或后台命令。

## 失败回滚

### Migration 失败

Migration 自身事务回滚；保留失败日志和迁移前备份，不继续启动页面。

### Migration 成功但验收失败

关闭 Electron，执行：

```powershell
$backup = Get-ChildItem 'app_data\backups\green-circle-before-schema-v5-*.db' | Sort-Object LastWriteTime -Descending | Select-Object -First 1
npm.cmd run migration:restore -- --backup "$($backup.FullName)" --execute
```

恢复后重新计算 SHA-256，确认 schema version 4 和 1/17/34/0/0 数量。

### UI 或测试失败

不回滚正式数据库结构；先在临时数据库复现并修复代码。若问题涉及 migration 数据正确性，则按上面的数据库恢复流程处理。

---

## 完整测试矩阵

实施结束前必须逐项通过：

- 同局同成长塔重复拦截。
- 同局同英雄塔重复拦截。
- 两类塔相同文本 ID 不冲突。
- `NULL` 与 0 正确区分。
- success、failure、unfinished 均可保存。
- unfinished 不进入胜率分母口径。
- not_recorded 与 recorded 零明细可区分。
- 跨地图成长塔和英雄塔引用均被拦截。
- 换图后旧塔清空，未确认时禁止换图。
- 事务中途失败完整回滚。
- 被引用成长塔、英雄塔不能硬删除。
- 归档地图仍能显示历史对局。
- 软删除对局默认隐藏，显式查询可找到。
- 删除前、编辑前、换图前快照完整。
- 秒数保存与小时/分钟/秒格式化正确。
- 玩家人数正整数校验。
- `difficulty = unknown` 合法，空难度被拒绝。
- 外键检查无孤立记录。
- migration 5 升级与回滚测试通过。
- 新项目全部回归测试通过。
- 旧 Python 项目全部回归测试通过。

## 实施阶段总数

共 9 个阶段。每完成一个阶段先运行该阶段目标测试并汇报，不跨阶段同时铺开。阶段 9 完成后停止，等待用户验收。
