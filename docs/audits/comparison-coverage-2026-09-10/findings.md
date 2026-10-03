# V8.8.1 → V8.8.2 对比覆盖检查

检查时间：2026-09-10。此次只检查，没有修改比较业务逻辑。

## 结论

发现一处未进入当前报告的脚本规则变化。已核对的单位对象表、波次与驯化技能主要变化均在报告中有所体现。不能把 commonFactComparison.coverageComplete=true 理解为全地图脚本语义无遗漏。

## 当前版本已确认的漏项

新版 war3map.j 第54832行（函数 BdR）在玩家名条件中新增“东山如睡”“清风夜夜”“忽帅帅”。满足条件后执行第54833–54834行：设置 ID 数组并对 u019 单位调用 BdQ。BdQ 在第54486行，调用 nM 将单位转换为 u001。此次仅确认分支条件及调用链变化，不推断奖励、权限或具体玩法名称。函数其余内容保持一致。当前完整 comparison report 未包含此条件变化。

## 已覆盖的主要变化

- 原始脚本共有5个同名函数发生变化，无新增函数：BIq、BIX（两塔抓取额外技能），xI（第9波），BdR（上述漏项），config（地图版本名）。
- 五份发生变化的单位SLK表按单位ID解析后，排除了删除行导致的行号整体移动。实际变化只有删除 h09I，以及 h07X 的 abilList 移除 A0MK。
- h09I 的删除已在剑士“同名怪物分支”中体现；h07X 自带雷霆一击移除已体现。
- 第9波剑士与另一怪物概率、三个目标的驯化额外技能变化已体现。
- 英雄塔/成长塔共52项、分类塔51项，当前报告均未变化；匹配技能的 actual_data 差异为0，单边 comparison_fields 为0。此结果与本次原始单位表和相关脚本差异一致。
- 地图信息 war3map.w3i 和图片 war3mapMap.blp 也发生二进制变化，此次未将其判为战斗数据漏项，也未完成地图信息的逐字段语义审计。

## 潜在覆盖风险（本次未发现对应真实数值变化）

- monster-comparison-service.ts 的 attacks 只保留攻击力；compareMonster 未完整比较等级、移动速度、攻击间隔、攻击类型、范围等字段。
- abilityDetail 只取 actualEffectText 或 description，不独立比较冷却、目标、追加伤害公式等字段。
- tower-comparison-service.ts 的 compareFieldMaps 跳过只存在于一侧的字段；已有具体变化时隐藏 script.fingerprint。未来版本可能漏掉独立的新字段或额外规则变化。
- 共同事实补充区可能补充部分字段，但此次 BdR 变化未被补充区覆盖，因此不能把补充区当作任意脚本的兜底。

## 证据与复核

- report.json：通过实际 ComparisonService、只读数据库产生的完整对比报告。
- coverage.json：两版提取结果的对应字段核对及原始函数差异清单。
- raw-objects.json：按对象ID解析SLK后的真实变化，避免行号移动造成误报。
- 复核入口：scripts/analysis/audit-current-comparison.ts；tools/audit_current_comparison_coverage.py。

范围限制：本次未在游戏内运行验证，也未对二进制地图元数据和图像做逐项语义分析。确认的漏项是脚本条件变化，不代表已确认它对普通玩家造成何种实际影响。
