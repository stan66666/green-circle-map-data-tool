# 全项目数据完整性审计

生成时间：2026-08-09T21:22:53.360402+00:00

## 结论

- 已检查地图版本：15 个
- 版本状态：{"REVIEW": 15}
- 最新版本：V8.7.9
- 最新版本确认缺失的塔技能伤害：0 组
- 最新版本仍未解析的塔技能伤害：0 组
- 怪物保留技能缺实际效果：0 组
- 随机技能池缺实际伤害：0 组
- 随机技能池缺明确伤害类型：4 组

说明：FAIL 表示结构、哈希或明确数值缺失；REVIEW 表示地图来源未给出足够证据，不能猜测。

## 各版本概况

| 版本 | 状态 | 英雄塔 | 成长塔 | 分类塔 | 怪物 | 确认缺失伤害 | 未解析伤害 |
|---|---:|---:|---:|---:|---:|---:|---:|
| V8.2.4 | REVIEW | 31 | 17 | 51 | 198 | 0 | 0 |
| V8.2.9 | REVIEW | 31 | 17 | 51 | 199 | 0 | 0 |
| V8.5.4 | REVIEW | 34 | 17 | 51 | 204 | 0 | 0 |
| V8.5.8 | REVIEW | 34 | 17 | 51 | 204 | 0 | 0 |
| V8.6.5 | REVIEW | 34 | 17 | 51 | 207 | 0 | 0 |
| V8.7.0 | REVIEW | 34 | 17 | 51 | 207 | 0 | 0 |
| V8.7.1 | REVIEW | 34 | 17 | 51 | 207 | 0 | 0 |
| V8.7.2 | REVIEW | 34 | 17 | 51 | 207 | 0 | 0 |
| V8.7.3 | REVIEW | 34 | 17 | 51 | 207 | 0 | 0 |
| V8.7.4 | REVIEW | 34 | 17 | 51 | 207 | 0 | 0 |
| V8.7.5 | REVIEW | 34 | 17 | 51 | 207 | 0 | 0 |
| V8.7.6 | REVIEW | 34 | 17 | 51 | 207 | 0 | 0 |
| V8.7.7 | REVIEW | 34 | 17 | 51 | 207 | 0 | 0 |
| V8.7.8 | REVIEW | 34 | 17 | 51 | 207 | 0 | 0 |
| V8.7.9 | REVIEW | 34 | 17 | 51 | 207 | 0 | 0 |

## 最新版本确认遗漏

- 最新版本塔技能组：356；独立能力记录：525；缺独立中文说明：14

没有确认遗漏。

## 怪物与宝宝技能

- 波次：48/48；怪物：207
- 怪物核心字段缺失：0；攻击栏字段缺失：22
- 宝宝技能前摇缺失：31；后摇缺失：5
- 保留技能缺实际伤害效果：0；随机技能池缺明确伤害类型：4
- 伤害类型待核对：腐蚀蜂群（A0MU）
- 伤害类型待核对：闪电链（A0MV）
- 伤害类型待核对：重击攻击（A0K9）
- 伤害类型待核对：火焰吐息（A0MT）

## 重复出现的问题

- incomplete_attack_form：Nalc ，覆盖 15 个版本
- incomplete_attack_form：Nfir ，覆盖 15 个版本
- incomplete_attack_form：Npbm ，覆盖 15 个版本
- incomplete_attack_form：Ntin ，覆盖 15 个版本
- incomplete_attack_form：Udre ，覆盖 15 个版本
- incomplete_attack_form：e006 ，覆盖 15 个版本
- incomplete_attack_form：edot ，覆盖 15 个版本
- incomplete_attack_form：hfoo ，覆盖 15 个版本
- incomplete_attack_form：hkni ，覆盖 15 个版本
- incomplete_attack_form：n083 ，覆盖 15 个版本
- incomplete_attack_form：n08T ，覆盖 15 个版本
- incomplete_attack_form：nbdm ，覆盖 15 个版本
- incomplete_attack_form：ncpn ，覆盖 15 个版本
- incomplete_attack_form：odoc ，覆盖 15 个版本
- incomplete_attack_form：ohun ，覆盖 15 个版本
- incomplete_attack_form：ugho ，覆盖 15 个版本
- missing_ability_chinese_text：h00Z A05B，覆盖 15 个版本
- missing_ability_chinese_text：h00Z A04G，覆盖 15 个版本
- missing_ability_chinese_text：h00Z A03H，覆盖 15 个版本
- missing_ability_chinese_text：h00Z A04E，覆盖 15 个版本
- missing_ability_chinese_text：h00Z A04H，覆盖 15 个版本
- missing_ability_chinese_text：h04O A0BM，覆盖 15 个版本
- missing_ability_chinese_text：h05D A0JE，覆盖 15 个版本
- missing_ability_chinese_text：h05I A0KD，覆盖 15 个版本
- missing_ability_chinese_text：h05M A0LI，覆盖 15 个版本
- missing_ability_chinese_text：h06A A0O2，覆盖 15 个版本
- missing_ability_chinese_text：n00J A07T，覆盖 15 个版本
- random_skill_damage_type_gap： A0MU，覆盖 15 个版本
- random_skill_damage_type_gap： A0MV，覆盖 15 个版本
- random_skill_damage_type_gap： A0K9，覆盖 15 个版本
- random_skill_damage_type_gap： A0MT，覆盖 15 个版本
- version_needs_review： ，覆盖 15 个版本
- missing_ability_chinese_text：h097 A0VP，覆盖 13 个版本
- missing_ability_chinese_text：h097 A0VC，覆盖 13 个版本
- missing_ability_chinese_text：h097 A0VD，覆盖 13 个版本
- incomplete_attack_form：h09H ，覆盖 11 个版本
