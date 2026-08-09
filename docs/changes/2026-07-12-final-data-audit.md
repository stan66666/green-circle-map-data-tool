# 正式迁移前最终数据审计

本轮只读审计当前 dry-run 的 51 条候选，没有执行正式迁移，没有向成长塔或英雄塔正式表写入数据。

## 审计来源

- `data/current/growth_towers/growth_towers.json`
- `data/current/hero_towers/hero_towers.json`
- `data/current/tables/growth_towers.csv`
- `data/current/tables/hero_towers.csv`
- 两类塔的技能明细 CSV
- 两类塔的原始证据 CSV
- 当前 dry-run JSON、SQLite 地图记录和源地图 SHA-256

## 结果

- PASS：0。
- WARNING：51。
- FAIL：0。
- 成长塔通过：17。
- 英雄塔通过：34。
- 技能数组完整一致：51/51。
- 攻击上下限相同：14。
- 攻击上下限不同且完整保留：37。
- 攻击间隔写入 `attack_interval`：51。
- `attack_speed` 写入：0。

51 条记录均为 WARNING，是因为旧主数据均标记为需要人工核对。37 条攻击为区间值，部分成长塔旧原始证据 CSV 还包含重复证据行；重复行不表示候选数据重复，去重后的证据字段和值与主 JSON 双向一致。

## 特殊检查

- 剑圣 `h02S` 在成长塔候选中恰好 1 条，在英雄塔候选中为 0 条。
- 17 条成长塔 ID 不重复。
- 34 条英雄塔 ID 不重复。
- 两类塔内部的 ID、名称、等级组合均不重复。
- 字段不一致明细为 0 条。

## 新增代码

- `scripts/migration/audit-legacy-candidates.ts`
- `scripts/migration/lib/final-audit.ts`
- `scripts/migration/lib/audit-loader.ts`
- `scripts/migration/lib/audit-report-writer.ts`
- `scripts/migration/lib/__tests__/final-audit.test.ts`
- `scripts/migration/lib/__tests__/audit-loader.test.ts`

审计结果表位于 `app_data/migration/audits/`。当前数据从自动审计角度具备正式迁移条件，但必须等待用户明确批准。
