# 数据对比准确性最终验收

- Gate Result：**PASS**
- 验收时间：2026-09-29T19:12:30.664Z
- 执行方式：只读正式 SQLite + 当前现成 artifacts；直接调用 ComparisonService；没有地图重解析。
- 正式数据库：app_data/database/green-circle.db，24,145,920 bytes，SHA-256 4805e77a7aff86e462dfbafff96bffcbbcea8ece626b6530f16218fd0443d08a → 4805e77a7aff86e462dfbafff96bffcbbcea8ece626b6530f16218fd0443d08a（一致）。
- 数据集：18 张登记地图（5 活跃，13 归档），最新 V9.0.1；解析器 52 / profile schema 4 / common facts builder 9, schema 1, identity 1。
- 正式地图源：18/18 份均在 app_data/maps/<mapId>/source 中找到且 SHA 与数据库 file_hash 一致；比较前后哈希未变化。
- 对比覆盖：17 个相邻版本对（正反向）+ 2 个跨版本/金标准补充对；实际 38 个方向。
- 金标准：历史完整报告逐项一致=否；保留报告与当前结果的差异必须通过源码证据演进核对=通过。
- 正反向：通过；重复语义差异 {"tower":0,"classified":0,"monster":0,"commonFact":0,"supplement":0}；缺少身份字段 0。

## 相邻与补充版本对结果

| 版本对 | 范围 | 塔对象/差异 | 分类塔对象/差异 | 怪物对象/差异 | 资料补充 | 待归属 | 正反向 |
|---|---|---:|---:|---:|---:|---:|---|
| V8.2.4 ↔ V8.2.9 | adjacent | 1/6 | 2/2 | 6/13 | 2 | 0 | 通过 |
| V8.2.9 ↔ V8.5.4 | adjacent | 20/236 | 3/6 | 55/68 | 62 | 0 | 通过 |
| V8.5.4 ↔ V8.5.8 | adjacent | 8/64 | 0/0 | 29/30 | 53 | 0 | 通过 |
| V8.5.8 ↔ V8.6.5 | adjacent | 6/95 | 3/5 | 7/7 | 7 | 0 | 通过 |
| V8.6.5 ↔ V8.7.0 | adjacent | 6/78 | 1/2 | 4/6 | 7 | 0 | 通过 |
| V8.7.0 ↔ V8.7.1 | adjacent | 0/0 | 0/0 | 0/0 | 0 | 0 | 通过 |
| V8.7.1 ↔ V8.7.2 | adjacent | 1/4 | 4/7 | 0/0 | 1 | 0 | 通过 |
| V8.7.2 ↔ V8.7.3 | adjacent | 0/0 | 0/0 | 0/0 | 0 | 0 | 通过 |
| V8.7.3 ↔ V8.7.4 | adjacent | 1/2 | 0/0 | 0/0 | 0 | 0 | 通过 |
| V8.7.4 ↔ V8.7.5 | adjacent | 0/0 | 0/0 | 0/0 | 0 | 0 | 通过 |
| V8.7.5 ↔ V8.7.6 | adjacent | 3/15 | 1/2 | 0/0 | 0 | 0 | 通过 |
| V8.7.6 ↔ V8.7.7 | adjacent | 1/2 | 0/0 | 0/0 | 4 | 0 | 通过 |
| V8.7.7 ↔ V8.7.8 | adjacent | 0/0 | 0/0 | 0/0 | 0 | 0 | 通过 |
| V8.7.8 ↔ V8.7.9 | adjacent | 0/0 | 0/0 | 0/0 | 0 | 0 | 通过 |
| V8.7.9 ↔ V8.8.1 | adjacent | 5/26 | 0/0 | 11/12 | 1 | 0 | 通过 |
| V8.8.1 ↔ V8.8.2 | adjacent | 0/0 | 0/0 | 4/9 | 0 | 0 | 通过 |
| V8.8.2 ↔ V9.0.1 | gold | 1/1 | 1/2 | 5/5 | 1 | 0 | 通过 |
| V8.2.4 ↔ V9.0.1 | cross-version | 36/403 | 14/24 | 88/127 | 122 | 0 | 通过 |
| V8.7.9 ↔ V9.0.1 | cross-version | 6/27 | 1/2 | 15/19 | 2 | 0 | 通过 |

## Known-Good：V8.8.2 → V9.0.1

- 历史完整报告逐项一致：否（当前差异由新增来源证据及稳定身份元数据造成；不改写历史 expected）。
- 有证据的历史演进核对：通过；包含 A9IF 目标事实从未解析到转为源码确认，以及原始工件净增加 2 条。
- 历史预期来源：docs/audits/v901-semantic-integrity/semantic-audit.json 的 after，以及保留的 docs/audits/v901-semantic-integrity/after-report.json；本验收没有改写历史 expected。
- 历史语义摘要核对：displayedBusinessRows 一致；businessEvents 一致；playerTowers 一致；classifiedTowers 一致；monsters 一致；commonFacts 一致；domainCoverage 一致。
- Known-Good Common Facts 最终摘要：semanticChanges 726 → 726；rawChanges 3439 → 3439（净 2）。semantic 原始 +1 来自 A9IF targets 的 exact duplicate projection；修复后只计 skill.actual.targets，raw 证据未删除。
- A9IF：historical actual.targets=uncertain “未找到”；current actual.targets=confirmed “玩家12所属的存活非建筑单位（地图内部未排除地面或空中）”；current duplicate comparison.targets projection=absent。源码核对见 docs/audits/v901-target-field/investigation.md。
- 逐项根因、9 组原始 mismatch、Gold 六条当前 only / 四条历史 only raw paths 与 18 份 source SHA：docs/comparison-root-cause-repair.md 和 docs/audits/comparison-root-cause-diagnostics.json。
- 业务变化：无可用历史摘要

## 比较语义与 UI 摘要检查

- 每个结果检查数值均有限、无 undefined；tower/classified summary 与行数一致；monster summary 按服务定义核对实体行，宝宝技能池 synthetic rows 另与 ruleModified 核对。
- UI 总差异数依据 ComparisonPage 当前公式核对：塔字段差异 + 分类塔字段差异 + 怪物字段差异 + supplement 组内条数；confirmed、supplement、pending 仍分开统计。
- supplement 组条数等于 summary.supplemental，translated = alreadyDisplayed + supplemental；unassigned 单独核对。
- AnnouncementAudit 只检查 reconciliation 状态；比较结果保留真实差异，并分别记录公告未覆盖的 tower/monster；公告不作为 expected ground truth。
- Duplicate identity 检查覆盖 tower、classified tower、monster、common facts 和 supplement。Common fact 的唯一键含 factId + subjectId + fieldPath；supplement 含 id + ownerId + sourceFieldPath。
- 比较值按完整字面值保留；不拆分公式或长文本、不按子句集合/数值骨架合并，也不推断代数等价。仅 attack_type 与 damage_type 按字段定义视为无序集合。Gate 检查正反向可逆、身份唯一和汇总一致；它不宣称不同书写形式已被认定为业务等价。

## Findings

- 无阻断问题。
- Warning gold-evidence：历史 semantic audit 未声明 symmetry.passed=true；使用本轮正反向结果独立检查
- Historical diagnostic evidence limitation：8 个旧 tower status mismatch keys 只保留重复显示名，无法唯一回填旧 skillId；当前 ComparisonService identities 完整，missingIdentityTotal=0。候选和原值逐条列于 root-cause JSON。

## 限制

- 比较只读取当前登记地图和正式解析 artifacts；未重解析 source map。源 SHA 由 app_data/maps/<mapId>/source 与 DB file_hash 交叉确认。
- “最新”与“相邻”按 fileModifiedAt（缺失时 createdAt）排列，这是 ComparisonService 公告 adjacent 判定采用的时间顺序。
- 本 gate 直接调用 ComparisonService，不在门禁脚本里启动 Electron worker；worker 应由真实 worker 测试单独验证。

## 结果对象

- 当前数据库 SHA 一致：true
- 地图源 SHA 一致：true
- 相邻版本全部完成：true
- 正反向对称：true
- Gate Result：**PASS**

## 构建与测试核验

- `npm run build`：通过（renderer、Electron main/preload 均构建完成）。
- `npm test`：通过，91 个测试文件、447 项测试。
- 比较相关 Python 定向用例：通过，`test_compare_tower_versions.py` 4 项、`test_build_fact_layer.py` 7 项、`test_build_common_fact_layer.py` 12 项，共 23 项。
- 全量 Python unittest：410 项中 405 项通过；另有 2 项失败、3 项错误，均与本轮 Comparison 代码无关。3 项错误来自旧 motion 测试引用当前不存在的 `theme-polish.css` / `interaction-motion-system.css`；1 项失败是桌面启动器 smoke test 的 `cscript.exe` 访问被环境拒绝；另 1 项失败是旧 motion 测试要求所有 CSS 转场都没有硬编码毫秒值，与当前主题样式现状有关。主题样式与桌面启动器均不在本轮修改范围。
