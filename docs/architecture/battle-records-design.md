# 对局记录模块设计方案

设计定稿日期：2026-07-13  
状态：已确认，等待按独立实施计划开发

## 1. 目标与实施边界

对局记录模块用于保存每一局的地图版本、对局时间、难度、玩家人数、时长、结果、备注，以及本局使用的成长塔和英雄塔汇总数据。

本模块支持新增、编辑、查看、软删除、搜索、地图筛选、日期筛选和结果筛选。第一版不开发怪物、波次、Boss、图表、排行榜、推荐算法、自动识别、永久删除或无关界面美化。

所有数据由用户明确录入。空值不得自动转成 0，不从地图脚本、录像或其他字段推测对局数据。

## 2. 已确认架构

对局业务使用三张独立表：

- `battle_records`
- `battle_record_growth_towers`
- `battle_record_hero_towers`

成长塔和英雄塔使用独立明细表、独立真实外键和独立数据约束。`BattleRecordService` 负责统一校验和聚合，再向页面返回包含两个独立数组的对局详情。

旧 `battle_record_towers` 不保留在最终结构中。当前真实数据库中 `battle_records` 和 `battle_record_towers` 均为 0 条；migration 5 必须先验证两表仍为空，出现任何意外旧数据时立即回滚，不猜测旧 `duration` 的单位，也不静默丢弃数据。

## 3. 最终业务规则

### 3.1 同塔汇总

同一局、同一类别、同一塔 ID 只保存一条明细。

如果一局内存在多个相同塔实体，由用户录入汇总结果：

- `total_damage`：伤害合计。
- `kills`：击杀合计。
- `investment`：投入合计。
- `final_level`：本局同类实体达到的最高最终等级。

页面禁止重复添加，Service 再次拦截，数据库使用组合唯一约束兜底。成长塔和英雄塔即使文本 ID 相同也互不冲突，因为它们位于不同表并使用不同外键。

### 3.2 必填、空值与 0

必填字段：

- 地图版本。
- 对局日期时间。
- 难度。
- 对局结果。
- 塔信息录入状态。

允许 `NULL`：

- `player_count`
- `duration_seconds`
- `final_level`
- `total_damage`
- `kills`
- `investment`

空输入保存为 `NULL`。只有用户明确输入 0 时，允许 0 的字段才保存 0。`player_count` 和 `final_level` 填写时必须为正整数；`duration_seconds`、`total_damage`、`kills`、`investment` 填写时允许 0，但不能为负数。

### 3.3 对局结果

`result` 必填且仅允许：

- `success`
- `failure`
- `unfinished`

未来计算胜率时：

- 分子只统计 `success`。
- 分母只统计 `success + failure`。
- `unfinished` 不进入胜率分子或分母，但仍计入总对局数和使用次数。

### 3.4 难度

`difficulty` 是去除首尾空格后的非空文本，不硬编码未经真实地图确认的固定枚举。

页面提供统一特殊值 `unknown`，显示为“未知”，同时允许用户输入真实难度名称。空字符串和纯空格必须被页面与 Service 拒绝。

### 3.5 时长

数据库统一保存 `duration_seconds`。页面可用小时、分钟、秒输入或显示，但提交前必须转换为秒。未知时长保存 `NULL`，明确 0 秒可保存为 0。

### 3.6 玩家人数

`player_count` 可为 `NULL`。填写时必须为正整数。暂时不设置未经地图实际规则确认的最大人数。

### 3.7 塔信息录入状态

`tower_data_status` 必填且仅允许：

- `not_recorded`：本局塔信息尚未录入。
- `recorded`：用户已明确完成塔信息录入。

规则：

- `not_recorded` 时，两类塔明细必须均为 0 条。
- `recorded` 时，两类塔明细允许均为 0 条，表示“已确认没有可记录的塔明细”。
- `recorded` 时也可以包含任意数量的成长塔和英雄塔汇总明细。
- 不得根据明细数量推断 `tower_data_status`。
- 页面必须区分“未记录塔信息”“已记录，塔明细为零”“已记录具体塔明细”。
- 用户添加第一条塔明细时，页面将状态切换为 `recorded`；用户切换回 `not_recorded` 前必须先清空全部塔明细。

### 3.8 编辑和更换地图版本

普通编辑允许修改日期、难度、结果、人数、时长、备注、塔信息状态和塔汇总数据。

更换地图版本必须：

1. 用户二次确认。
2. 保存更换前的完整聚合快照。
3. 在一个数据库事务中更新地图及地图快照。
4. 删除原成长塔明细。
5. 删除原英雄塔明细。
6. 只允许重新选择新地图版本下未删除的塔。
7. 任一步失败时回滚全部变化。

请求未携带明确的地图更换确认标记时，Service 必须拒绝修改 `map_id`。不得保留旧地图版本的任何塔关联或塔身份快照。

### 3.9 对局软删除

删除对局必须二次确认。Repository 在同一事务内先保存完整删除前快照，再设置 `battle_records.deleted_at`，不删除两张塔明细。

普通页面和默认查询隐藏已删除对局。Repository 提供包含已删除和仅已删除的显式查询。当前版本不提供永久删除或恢复页面。

重复软删除必须返回稳定错误，不覆盖第一次删除时间，不重复制造删除快照。

## 4. 数据库结构

### 4.1 battle_records

| 字段 | 类型 | 约束与含义 |
| --- | --- | --- |
| id | TEXT | 主键，UUID |
| map_id | TEXT | 非空，外键 `maps.id` |
| map_name_snapshot | TEXT | 非空，创建或确认更换地图时保存 |
| map_version_snapshot | TEXT | 非空，创建或确认更换地图时保存 |
| map_file_hash_snapshot | TEXT | 非空，创建或确认更换地图时保存 SHA-256 |
| played_at | TEXT | 非空，ISO 8601 |
| player_count | INTEGER | 可空；非空时大于 0 |
| difficulty | TEXT | 非空，去除空格后非空，允许 `unknown` |
| duration_seconds | INTEGER | 可空；非空时不小于 0 |
| result | TEXT | 非空，`success/failure/unfinished` |
| tower_data_status | TEXT | 非空，`not_recorded/recorded` |
| notes | TEXT | 非空，默认空字符串 |
| created_at | TEXT | 非空，ISO 8601 |
| updated_at | TEXT | 非空，ISO 8601，乐观并发依据 |
| deleted_at | TEXT | 可空，软删除时间 |

外键：

- `map_id -> maps.id`
- `ON DELETE RESTRICT`
- `ON UPDATE RESTRICT`

索引：

- 默认列表：`played_at DESC`，仅 `deleted_at IS NULL`。
- 地图筛选：`(map_id, played_at DESC)`，仅活动记录。
- 结果筛选：`(result, played_at DESC)`，仅活动记录。
- 日期筛选：`(played_at)`。
- 删除查询：`(deleted_at)`。

### 4.2 battle_record_growth_towers

| 字段 | 类型 | 约束与含义 |
| --- | --- | --- |
| id | TEXT | 主键，UUID |
| battle_record_id | TEXT | 非空，外键 `battle_records.id` |
| growth_tower_id | TEXT | 非空，外键 `growth_towers.id` |
| tower_name_snapshot | TEXT | 非空 |
| tower_internal_id_snapshot | TEXT | 可空 |
| tower_legacy_id_snapshot | TEXT | 可空 |
| tower_identity_key_snapshot | TEXT | 非空 |
| tower_type_snapshot | TEXT | 非空 |
| tower_updated_at_snapshot | TEXT | 非空，塔资料当时更新时间 |
| final_level | INTEGER | 可空；非空时大于 0 |
| total_damage | REAL | 可空；非空时不小于 0 |
| kills | INTEGER | 可空；非空时为不小于 0 的整数 |
| investment | REAL | 可空；非空时不小于 0 |
| extra_data | TEXT | 非空 JSON 对象，默认 `{}` |
| created_at | TEXT | 非空 |
| updated_at | TEXT | 非空 |

外键：

- `battle_record_id -> battle_records.id`：`ON DELETE CASCADE`、`ON UPDATE RESTRICT`。软删除对局不会触发级联。
- `growth_tower_id -> growth_towers.id`：`ON DELETE RESTRICT`、`ON UPDATE RESTRICT`。

唯一约束：`(battle_record_id, growth_tower_id)`。

普通索引：`battle_record_id`、`(growth_tower_id, battle_record_id)`。

### 4.3 battle_record_hero_towers

字段、数值约束、时间字段和快照字段与成长塔明细一致，将 `growth_tower_id` 替换为 `hero_tower_id`。

外键：

- `battle_record_id -> battle_records.id`：`ON DELETE CASCADE`、`ON UPDATE RESTRICT`。
- `hero_tower_id -> hero_towers.id`：`ON DELETE RESTRICT`、`ON UPDATE RESTRICT`。

唯一约束：`(battle_record_id, hero_tower_id)`。

普通索引：`battle_record_id`、`(hero_tower_id, battle_record_id)`。

### 4.4 软删除字段

以下表都具有可空 `deleted_at`：

- `maps`
- `growth_towers`
- `hero_towers`
- `battle_records`

地图和塔现有唯一索引继续覆盖活动与已删除记录：

- `maps.file_hash` 仍全表唯一。
- `growth_towers(map_id, identity_key)` 仍全表唯一。
- `hero_towers(map_id, identity_key)` 仍全表唯一。

这样可防止软删除后创建重复业务身份。再次添加相同地图哈希或相同塔身份时，Service 必须提示已归档记录冲突；不得新建重复行。恢复功能不在当前阶段实现，但数据结构不得制造未来无法恢复的唯一键冲突。

## 5. 数据关系

```mermaid
erDiagram
    MAPS ||--o{ BATTLE_RECORDS : "地图版本"
    BATTLE_RECORDS ||--o{ BATTLE_RECORD_GROWTH_TOWERS : "成长塔汇总"
    BATTLE_RECORDS ||--o{ BATTLE_RECORD_HERO_TOWERS : "英雄塔汇总"
    GROWTH_TOWERS ||--o{ BATTLE_RECORD_GROWTH_TOWERS : "真实外键"
    HERO_TOWERS ||--o{ BATTLE_RECORD_HERO_TOWERS : "真实外键"
```

数据库保证对象存在和删除受限。`BattleRecordService` 额外保证所选塔的 `map_id` 与对局 `map_id` 完全一致。

## 6. 快照策略

### 6.1 创建对局

创建时直接在正式记录中保存最小身份快照：

- 地图：名称、版本、SHA-256。
- 塔：名称、内部 ID、旧稳定编号、稳定身份键、类型、塔更新时间。

创建没有“修改前状态”，因此不额外写入 `data_snapshots`。

### 6.2 修改对局

每次修改前写入完整聚合快照，`snapshot_type = battle_record_update`。如果修改包含地图版本变更，使用 `snapshot_type = battle_record_map_change`。

快照必须包含修改前的主记录、全部成长塔明细、全部英雄塔明细、软删除状态和全部身份快照字段。

### 6.3 删除对局

软删除前写入 `snapshot_type = battle_record_delete` 的完整聚合快照，然后设置 `deleted_at`。两张塔明细保留。

### 6.4 快照 JSON

快照结构固定包含：

- `schemaVersion: 1`
- `snapshotType`
- `capturedAt`
- `battleRecord`
- `growthTowers`
- `heroTowers`

`growthTowers` 和 `heroTowers` 保存对局明细的完整字段，但不复制成长塔、英雄塔正式表中的完整攻击、技能、标签或来源数据。

快照必须能够恢复当时的完整对局聚合状态。读取时先校验 `schemaVersion`；未知版本不得按当前结构强行解析。

## 7. 删除、归档和历史读取

### 7.1 查询范围

Repository 查询统一支持三种范围：

- `active`：默认，仅 `deleted_at IS NULL`。
- `withDeleted`：活动与已删除全部包含。
- `deletedOnly`：仅 `deleted_at IS NOT NULL`。

地图对用户显示为“归档”，对应查询名称可使用 `withArchived` 和 `archivedOnly`，底层仍由 `deleted_at` 表示。

### 7.2 塔删除

- 任意对局明细引用的塔，包括已软删除对局中的明细，都视为“已被历史对局引用”。
- 已被引用的塔禁止硬删除，只能保存塔删除前快照并设置 `deleted_at`。
- 未被任何对局引用的塔允许在保存删除前快照后硬删除。
- 判断是否引用属于 Service 业务规则，引用查询由两张对局塔 Repository 提供。

### 7.3 地图归档

地图管理不执行硬删除，只设置 `maps.deleted_at`。已归档地图不能用于新建对局，但历史对局详情和显式历史筛选仍可读取。

地图哈希唯一约束不因归档失效。再次添加相同哈希时提示已归档冲突，不创建重复地图。

### 7.4 历史对局详情

历史详情始终使用对局保存的地图和塔身份快照作为历史显示。即使地图已归档、塔已软删除，详情仍可完整读取。

“查看当前塔资料”是独立入口，必须标注为当前资料；不得把当前攻击或技能显示成历史对局时的数据。

## 8. Repository 和 Service 边界

### 8.1 Repository

数据库访问拆分为：

- `BattleRecordRepository`：主表、列表、筛选、软删除、聚合事务、快照读取。
- `BattleRecordGrowthTowerRepository`：成长塔明细批量写入、批量读取、引用检查。
- `BattleRecordHeroTowerRepository`：英雄塔明细批量写入、批量读取、引用检查。

Repository 只负责 SQL、映射和事务操作，不负责页面交互、中文业务判断、UUID 或当前时间生成。

列表和详情必须使用固定数量的批量查询，不允许按每条对局或每座塔循环查询，防止 N+1。

### 8.2 BattleRecordService

Service 是对局业务规则唯一入口，负责：

- 新建、编辑、查看、筛选和软删除。
- 难度、结果、塔状态和全部数值校验。
- `NULL` 与 0 的严格区分。
- 同类塔重复拦截和汇总规则。
- 跨地图塔引用拦截。
- 地图更换确认和同事务明细替换。
- 最小身份快照生成。
- 修改、地图更换和删除前完整聚合快照。
- 乐观并发校验。
- 已归档地图、已删除塔的历史读取。
- 稳定错误代码、中文提示和日志上下文。

页面、Store 和 IPC 不得绕过 Service 调用 Repository 拼装业务。

## 9. 页面交互

### 9.1 对局列表

列表提供：新增、搜索、地图筛选、结果筛选、日期范围、塔信息状态、查看、编辑和软删除。

普通列表默认隐藏 `deleted_at` 非空记录。列表明确显示：

- 成功、失败或未完成。
- 未记录塔信息。
- 已记录，塔明细为零。
- 已记录具体塔明细及两类数量。

### 9.2 新增与编辑

基本信息包含：地图版本、日期时间、难度、结果、玩家人数、时长、备注、塔信息状态。

塔录入使用“成长塔/英雄塔”分段选择。选择地图后，只加载该地图版本下未删除的塔。已选明细分别保存为两个数组，页面统一展示名称、内部 ID、最终等级、伤害、击杀和投入。

空数字输入提交为 `null`，明确输入 `0` 才提交 0。页面不得用默认值覆盖空输入。

更换地图时先显示差异和清空提示；用户确认后清空两类塔，再从新地图选择。保存时 Service 仍进行最终确认校验。

### 9.3 详情

详情显示地图历史快照、地图当前归档状态、两类塔历史快照、塔当前删除状态、当前塔资料入口、备注和所有战绩数值。

`not_recorded` 显示“未记录塔信息”；`recorded` 且零明细显示“已记录，塔明细为零”。两者不得使用相同空状态。

### 9.4 删除

删除弹窗说明记录将从普通列表隐藏但保留历史数据。用户确认后，Service 保存完整快照并软删除。页面成功后刷新列表；失败时保留当前页面并显示中文错误。

## 10. 错误模型

业务错误使用稳定代码和中文提示，至少包含：

- `BATTLE_NOT_FOUND`
- `BATTLE_ALREADY_DELETED`
- `BATTLE_CONCURRENT_UPDATE`
- `MAP_NOT_FOUND`
- `MAP_ARCHIVED`
- `MAP_CHANGE_CONFIRMATION_REQUIRED`
- `GROWTH_TOWER_NOT_FOUND`
- `HERO_TOWER_NOT_FOUND`
- `TOWER_DELETED`
- `TOWER_MAP_MISMATCH`
- `DUPLICATE_GROWTH_TOWER`
- `DUPLICATE_HERO_TOWER`
- `INVALID_DIFFICULTY`
- `INVALID_RESULT`
- `INVALID_TOWER_DATA_STATUS`
- `INVALID_NUMBER`
- `TOWER_DATA_STATUS_CONFLICT`
- `SNAPSHOT_WRITE_FAILED`
- `TRANSACTION_FAILED`

错误对象包含 `code`、用户可读中文 `message`、可选 `field` 和仅供日志使用的 `details`。页面只显示 `message`，日志记录错误代码、操作名和相关记录 ID，不记录敏感路径或整份快照 JSON。

## 11. 未来统计口径

- 总对局数：活动对局中所有结果之和；已软删除对局默认排除。
- 胜率：`success / (success + failure)`。
- `unfinished`：计入总对局和塔使用次数，不进入胜率分母。
- 伤害排行：只统计 `total_damage IS NOT NULL`；未知值不按 0 参与平均或合计。
- 常用塔：按真实塔 ID 统计使用对局数，同一局同塔只计一次。
- 常用组合：按同一 `battle_record_id` 下两张明细表的塔 ID 集合统计。
- 地图版本统计：按 `battle_records.map_id` 分组；历史展示使用地图快照。
- `not_recorded` 对局不参与塔使用和组合统计。
- `recorded` 且零明细可进入“已确认零明细”质量统计，但不产生塔使用次数。

本阶段只保证结构和口径可扩展，不创建图表、排行榜或预计算统计表。

## 12. Migration 5 原则

Migration 5 名称固定为 `battle_record_integrity_and_snapshots`。

执行前必须生成一致性数据库备份。Migration 在单一事务中：

1. 验证旧 `battle_records` 和 `battle_record_towers` 仍为 0 条。
2. 非 0 时立即失败，不猜测旧字段语义。
3. 为地图和两类塔增加 `deleted_at`。
4. 删除空的旧对局表。
5. 按本设计创建三张最终业务表。
6. 创建外键、唯一约束、CHECK 和普通索引。
7. 记录 schema migration 版本。
8. 执行外键和结构测试。

任一步失败由 migration 事务完整回滚；迁移前备份保留。当前迁移不创建示例对局，不修改 1 张地图、17 条成长塔和 34 条英雄塔的业务值。

## 13. 验收标准

- 三张对局业务表结构、外键、唯一约束和 CHECK 与本设计一致。
- `success/failure/unfinished`、`not_recorded/recorded` 均可被严格验证。
- 同局同类塔不可重复，跨类别相同文本 ID 不冲突。
- `NULL` 和 0 全链路不混淆。
- 地图更换在一个事务中清空旧塔并写入新关联。
- 修改、地图更换和删除前快照可恢复完整聚合状态。
- 软删除对局默认隐藏但可显式查询。
- 被对局引用的塔不能硬删除。
- 归档地图和软删除塔仍可用于历史详情。
- 所有新项目测试、旧 Python 测试、TypeScript 检查和三项构建通过。

## 14. 文档状态

本设计已定稿，不包含占位字段或未决规则。后续实现必须以本文件和 `docs/plans/battle-records-implementation-plan.md` 为准；任何业务规则变化必须先更新设计文档并重新确认。
