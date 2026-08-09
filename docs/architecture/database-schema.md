# SQLite 数据库结构

数据库开发位置：`app_data/database/green-circle.db`

打包后默认位置使用 Electron 的用户数据目录，设置模块后续允许用户修改。所有时间字段保存 ISO 8601 字符串，所有 JSON 字段保存 JSON 文本并在 Service 层校验。

## 基础表

### schema_migrations

记录已执行迁移，禁止直接手改线上表结构。

| 字段 | 类型 | 约束 |
| --- | --- | --- |
| version | INTEGER | 主键 |
| name | TEXT | 非空 |
| applied_at | TEXT | 非空 |

### map_series

一张逻辑地图的版本集合。用于明确表达“同一地图的不同版本”。

| 字段 | 类型 | 约束 |
| --- | --- | --- |
| id | TEXT | 主键 |
| name | TEXT | 非空 |
| created_at | TEXT | 非空 |
| updated_at | TEXT | 非空 |

### maps

每行是一张实际地图文件或一个地图版本，通过 `file_hash` 去重。

| 字段 | 类型 | 约束 |
| --- | --- | --- |
| id | TEXT | 主键 |
| series_id | TEXT | 外键 `map_series.id`，非空 |
| name | TEXT | 非空 |
| version | TEXT | 非空，允许空字符串 |
| file_path | TEXT | 非空，用户选择地图时的原始位置，仅用于来源留档 |
| repository_file_path | TEXT | 可空，项目保存的只读地图副本；新地图必须写入，旧地图由安全回填补齐 |
| file_hash | TEXT | 非空、唯一 |
| file_size | INTEGER | 非空 |
| file_modified_at | TEXT | 可空，地图文件在系统中的修改时间 |
| data_directory | TEXT | 非空 |
| created_at | TEXT | 非空 |
| updated_at | TEXT | 非空 |
| notes | TEXT | 非空，默认空字符串 |
| deleted_at | TEXT | 可空，软删除时间 |

地图解析优先且正常情况下只使用 `repository_file_path`。仓库副本位于该地图独立数据目录的 `source/` 下，写入前后必须与 `file_hash` 一致；外部原地图被移动后，不影响重新解析和版本对比。

## 成长塔和英雄塔

`growth_towers` 与 `hero_towers` 是两张独立表，拥有独立外键、索引、Repository、Service 和导入导出流程。

### growth_towers

字段：`id`、`map_id`、`internal_id`、`legacy_id`、`identity_key`、`tower_name`、`tower_type`、`level`、`attack`、`attack_min`、`attack_max`、`attack_speed`、`attack_interval`、`range`、`skill_data`、`cost`、`tags`、`created_at`、`updated_at`。

### hero_towers

字段：`id`、`map_id`、`internal_id`、`legacy_id`、`identity_key`、`hero_name`、`hero_type`、`level`、`attack`、`attack_min`、`attack_max`、`attack_speed`、`attack_interval`、`range`、`skill_data`、`cost`、`tags`、`created_at`、`updated_at`。

两表都使用 `map_id` 外键关联 `maps.id`，删除地图时默认拒绝级联删除，避免误删塔数据。

两表分别对 `(map_id, identity_key)` 建立唯一索引。身份键优先使用地图内部 ID，其次使用稳定旧编号，最后才使用名称、类型和等级的组合；显示名称不是全局唯一键。

## 迁移批次

### migration_batches

记录正式旧数据迁移批次、源地图哈希、预览指纹、备份路径、状态和结果摘要，防止同一批数据重复迁移。该表由第 2 版数据库迁移新增。

原始设计包含 9 张业务表；加上 `schema_migrations` 共 10 张。第 2 版增加 `migration_batches`，第 3 版增加两类塔的攻击上下限和攻击间隔，第 4 版增加来源与人工核对字段，第 5 版重建对局完整性结构，第 6 版增加地图修改时间，第 7 版增加地图仓库副本路径。当前真实数据库已应用到第 7 版。

攻击字段规则：上下限相同时，`attack`、`attack_min`、`attack_max` 保存相同真实值；上下限不同时，`attack` 留空，真实值分别保存到 `attack_min` 和 `attack_max`；旧攻击间隔只保存到 `attack_interval`，不写入 `attack_speed`。

## 对局与快照

### battle_records

字段：`id`、`map_id`、`played_at`、`player_count`、`difficulty`、`duration`、`result`、`notes`、`created_at`。

### battle_record_towers

字段：`id`、`battle_record_id`、`tower_category`、`tower_id`、`final_level`、`total_damage`、`kills`、`investment`、`extra_data`。

这里允许 `tower_category`，因为它记录的是一次对局中的引用类型，不是把成长塔和英雄塔业务数据合表。

### data_snapshots

字段：`id`、`map_id`、`snapshot_type`、`target_id`、`snapshot_data`、`created_at`。可变业务数据更新前由 Service 在同一事务内写入快照。

## 预留表

- `comparison_results`：保存用户确认保留的一次对比结果。
- `app_settings`：保存数据库路径、地图目录、自动备份、导出格式和日志级别。

第一版迁移会一次创建完整基础表，但只启用地图相关读写；其他模块按阶段开放。
