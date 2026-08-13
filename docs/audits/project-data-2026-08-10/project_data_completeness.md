# 全项目数据完整性审计

生成时间：2026-08-09T18:28:00.207547+00:00

## 结论

- 已检查地图版本：15 个
- 版本状态：{"FAIL": 15}
- 最新版本：V8.7.9
- 最新版本确认缺失的塔技能伤害：6 组
- 最新版本仍未解析的塔技能伤害：8 组
- 怪物保留技能缺实际效果：8 组
- 随机技能池缺实际伤害：0 组
- 随机技能池缺明确伤害类型：4 组

说明：FAIL 表示结构、哈希或明确数值缺失；REVIEW 表示地图来源未给出足够证据，不能猜测。

## 各版本概况

| 版本 | 状态 | 英雄塔 | 成长塔 | 分类塔 | 怪物 | 确认缺失伤害 | 未解析伤害 |
|---|---:|---:|---:|---:|---:|---:|---:|
| V8.2.4 | FAIL | 31 | 17 | 51 | 198 | 6 | 8 |
| V8.2.9 | FAIL | 31 | 17 | 51 | 199 | 6 | 8 |
| V8.5.4 | FAIL | 34 | 17 | 51 | 204 | 6 | 8 |
| V8.5.8 | FAIL | 34 | 17 | 51 | 204 | 6 | 8 |
| V8.6.5 | FAIL | 34 | 17 | 51 | 207 | 6 | 8 |
| V8.7.0 | FAIL | 34 | 17 | 51 | 207 | 6 | 8 |
| V8.7.1 | FAIL | 34 | 17 | 51 | 207 | 6 | 8 |
| V8.7.2 | FAIL | 34 | 17 | 51 | 207 | 6 | 8 |
| V8.7.3 | FAIL | 34 | 17 | 51 | 207 | 6 | 8 |
| V8.7.4 | FAIL | 34 | 17 | 51 | 207 | 6 | 8 |
| V8.7.5 | FAIL | 34 | 17 | 51 | 207 | 6 | 8 |
| V8.7.6 | FAIL | 34 | 17 | 51 | 207 | 6 | 8 |
| V8.7.7 | FAIL | 34 | 17 | 51 | 207 | 6 | 8 |
| V8.7.8 | FAIL | 34 | 17 | 51 | 207 | 6 | 8 |
| V8.7.9 | FAIL | 34 | 17 | 51 | 207 | 6 | 8 |

## 最新版本确认遗漏

- 最新版本塔技能组：356；独立能力记录：521；缺独立中文说明：14

| 分类 | 塔 | 技能 | 技能 ID | 状态 |
|---|---|---|---|---|
| classified | 群攻塔 | 范围重击 | A0A8 | 实际伤害未结构化 |
| classified | 兽人塔 | 重击 | A025 | 实际伤害未结构化 |
| classified | 毒塔 | 慢性毒药 | A03P | 实际伤害未结构化 |
| classified | 重击塔 | 重击 | A025 | 实际伤害未结构化 |
| classified | 燃烧塔 | 燃烧之油 | A00Q | 实际伤害未结构化 |
| classified | 暗牧塔 | 减速 | A0OH | 实际伤害未结构化 |

## 怪物与宝宝技能

- 波次：48/48；怪物：207
- 怪物核心字段缺失：0；攻击栏字段缺失：22
- 宝宝技能前摇缺失：31；后摇缺失：5
- 保留技能缺实际伤害效果：8；随机技能池缺明确伤害类型：4
- 保留技能待补：高射炮火（Aflk）
- 保留技能待补：碎片攻击（Afsh）
- 保留技能待补：弹幕攻击（Aroc）
- 保留技能待补：驱逐魔法(B)（ACdm）
- 保留技能待补：粉碎（分裂）（A0A9）
- 保留技能待补：液体炸弹（Aliq）
- 保留技能待补：不稳定化合物(C)（Auco）
- 保留技能待补：液体炸弹（A0RO）
- 伤害类型待核对：腐蚀蜂群（A0MU）
- 伤害类型待核对：闪电链（A0MV）
- 伤害类型待核对：重击攻击（A0K9）
- 伤害类型待核对：火焰吐息（A0MT）

## 重复出现的问题

- confirmed_damage_gap：h004 A0A8，覆盖 15 个版本
- confirmed_damage_gap：h00J A025，覆盖 15 个版本
- confirmed_damage_gap：h00N A03P，覆盖 15 个版本
- confirmed_damage_gap：h03O A025，覆盖 15 个版本
- confirmed_damage_gap：h03T A00Q，覆盖 15 个版本
- confirmed_damage_gap：n06I A0OH，覆盖 15 个版本
- declared_skill_values_complete_but_gaps_found： ，覆盖 15 个版本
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
- retained_ability_damage_gap： Aflk，覆盖 15 个版本
- retained_ability_damage_gap： Afsh，覆盖 15 个版本
- retained_ability_damage_gap： Aroc，覆盖 15 个版本
- retained_ability_damage_gap： ACdm，覆盖 15 个版本
- retained_ability_damage_gap： A0A9，覆盖 15 个版本
- retained_ability_damage_gap： Aliq，覆盖 15 个版本
- retained_ability_damage_gap： Auco，覆盖 15 个版本
- retained_ability_damage_gap： A0RO，覆盖 15 个版本
- unresolved_damage：h046 Awrg，覆盖 15 个版本
- unresolved_damage：n041 A0ER，覆盖 15 个版本
- missing_ability_chinese_text：h097 A0VP，覆盖 13 个版本
- missing_ability_chinese_text：h097 A0VC，覆盖 13 个版本
- missing_ability_chinese_text：h097 A0VD，覆盖 13 个版本
- incomplete_attack_form：h09H ，覆盖 11 个版本
