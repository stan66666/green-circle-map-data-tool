# 旧塔数据迁移分析

分析日期：2026-07-12。分析过程只读取 `data/current/` 和现有 SQLite 数据库，没有修改旧数据、原始地图或新数据库。

## 实际来源

| 文件 | 格式 | 记录数 | 字段数 | 用途 |
| --- | --- | ---: | ---: | --- |
| `data/current/version_info.json` | JSON 对象 | 1 | 16 | 地图版本、源文件和 SHA-256 |
| `data/current/growth_towers/growth_towers.json` | JSON 数组 | 17 | 13 | 成长塔迁移主数据 |
| `data/current/growth_towers/growth_towers.csv` | CSV | 17 | 18 | 成长塔扁平索引 |
| `data/current/growth_towers/growth_tower_skills.csv` | CSV | 139 | 14 | 成长塔技能明细 |
| `data/current/growth_towers/growth_tower_raw.csv` | CSV | 4,119 | 14 | 成长塔原始证据 |
| `data/current/hero_towers/hero_towers.json` | JSON 数组 | 35 | 13 | 英雄塔迁移主数据 |
| `data/current/hero_towers/hero_towers.csv` | CSV | 35 | 18 | 英雄塔扁平索引 |
| `data/current/hero_towers/hero_tower_skills.csv` | CSV | 73 | 14 | 英雄塔技能明细 |
| `data/current/hero_towers/hero_tower_raw.csv` | CSV | 1,024 | 14 | 英雄塔原始证据 |
| `data/current/tables/growth_towers.csv` | CSV | 17 | 20 | 旧版中文成长塔汇总 |
| `data/current/tables/hero_towers.csv` | CSV | 35 | 20 | 旧版中文英雄塔汇总 |

旧项目另外保留 18 个生产 Python 脚本、15 个 Python 测试，以及根目录旧网页 `index.html`、`search.html`、`tower_changes.html`。它们只作为旧解析能力和数据来源参考，本轮没有修改。

`data/` 共 7,227 个文件，其中 JSON 3,824 个、CSV 679 个、Markdown 2,645 个。迁移没有扫描怪物、网页展示数据或未知塔，只处理上述成长塔和英雄塔主数据及其证据清单。

## 字段映射

| 旧字段 | 新字段 | 处理 |
| --- | --- | --- |
| `tower_id` | `internal_id` | 直接映射，作为首选稳定身份 |
| `tower_name` | `tower_name` / `hero_name` | 按确认分类直接映射 |
| `tower_type` | `tower_type` / `hero_type` | 只接受明确的 `growth_tower` / `hero_tower` |
| `UnitBalance.slk.level` | `level` | 有限数字才映射 |
| `unit_data.attack` | `attack`、`attack_min`、`attack_max` | 上下限始终分别保存；相等时同时写入单值，不等时单值留空 |
| `unit_data.attack_interval` | `attack_interval` | 保存真实攻击间隔，`attack_speed` 保持空值 |
| `unit_data.attack_range` | `range` | 有限数字才映射 |
| `skills` | `skill_data.items` | 原样保留旧技能证据数组 |
| `UnitBalance.slk.goldcost` | `cost` | 有限数字才映射 |

`classification_*`、`script_evidence`、`notes` 等额外字段没有擅自塞入新表，完整保留在旧 JSON 和分析报告中。

## 分析结果

- 旧主记录总数：52。
- 可识别成长塔：17。
- 可识别英雄塔：34。
- 跨分类重复：1，`h02S 剑圣塔1级`。按用户已确认结论保留成长塔记录，英雄塔记录跳过。
- 无法分类：0。
- 缺少塔 ID 或塔名：0。
- 攻击上下限相同并写入单值、下限和上限：14。
- 攻击上下限不同、分别保存且单值留空：37。
- 旧攻击间隔写入独立字段：51；写入攻击速度：0。
- 技能数组为空：2，保持空数组，不补写猜测内容。
- 所有 51 条候选记录仍带旧数据的人工核对要求，正式迁移不会改变其原始技能内容。

## Dry-run 结果

源地图 SHA-256 为 `619695781a68d987f9fd61da7d0ce7af56c3c732ba0e1cbee37b4a2c8f877996`。地图已经通过 MapService 登记，最新预览将新增 51、跳过 1 条跨分类重复；成长塔 17、英雄塔 34、无法分类 0。

预览通过源地图哈希和数量校验。51 条候选技能数组与旧 JSON 原文逐条完全一致。正式成长塔和英雄塔表仍为 0 条。

详细机器可读报告位于 `app_data/migration/previews/`，当前预览指针为 `app_data/migration/previews/latest.json`。
