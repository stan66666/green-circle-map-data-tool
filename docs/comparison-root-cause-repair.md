# Comparison 根因修复与逐项诊断

- Accuracy Gate：**PASS**（9 组历史重点版本对；另含 17 组相邻版本正反向验收）。
- 正式数据库 SHA-256：`4805e77a7aff86e462dfbafff96bffcbbcea8ece626b6530f16218fd0443d08a`；检查以只读方式进行。
- 地图源：18/18 份 SHA 与正式 DB 的 `file_hash` 相同。没有重解析地图。
- 旧诊断异常：232 个正反向 canonical mismatch keys，可配为 116 个方向不对称案例。诊断明细在 comparison-root-cause-diagnostics.json（本地审计工件，未提交；retained in local CAS：`audits/comparison-root-cause-diagnostics.json`），含每一项旧值/新值、正反向候选、稳定身份和地图源哈希。

## 9 组重点版本对

| 版本对 | Forward / reverse差异数 | mismatch keys | 方向不对称案例 | Forward-only / reverse-only / 值不匹配 / 分类不匹配 / 仅旧显示键 | 按模块案例数 | 稳定身份数 |
|---|---:|---:|---:|---|---|---:|
| V8.2.4 ↔ V8.2.9 | 21 / 21 | 12 | 6 | 0 / 0 / 6 / 0 / 0 | tower-field 6 | 6 |
| V8.2.4 ↔ V9.0.1 | 493 / 493 | 80 | 40 | 0 / 0 / 37 / 0 / 3 | tower-field 37；monster-field 2；supplement 1 | 33 |
| V8.2.9 ↔ V8.5.4 | 242 / 242 | 34 | 17 | 0 / 0 / 14 / 0 / 3 | tower-field 14；monster-field 2；supplement 1 | 14 |
| V8.5.4 ↔ V8.5.8 | 136 / 136 | 54 | 27 | 0 / 0 / 13 / 0 / 14 | tower-field 21；supplement 6 | 30 |
| V8.5.8 ↔ V8.6.5 | 78 / 78 | 10 | 5 | 0 / 0 / 5 / 0 / 0 | tower-field 5 | 3 |
| V8.6.5 ↔ V8.7.0 | 59 / 59 | 6 | 3 | 0 / 0 / 3 / 0 / 0 | tower-field 3 | 2 |
| V8.7.5 ↔ V8.7.6 | 11 / 11 | 12 | 6 | 0 / 0 / 6 / 0 / 0 | tower-field 6 | 6 |
| V8.7.9 ↔ V8.8.1 | 38 / 38 | 12 | 6 | 0 / 0 / 6 / 0 / 0 | tower-field 6 | 4 |
| V8.7.9 ↔ V9.0.1 | 47 / 47 | 12 | 6 | 0 / 0 / 6 / 0 / 0 | tower-field 6 | 4 |

最大组为 V8.2.4 ↔ V9.0.1：80 keys / 40 个方向不对称案例，其中 tower 字面值失配 37、monster 显示身份误键 2、supplement 显示身份误键 1。全部 9 组中，192 个 mismatch keys（96 案例）是完整旧/新值反转不一致；40 keys（20 案例）在稳定实体身份和值上可配对，只因旧门禁把显示名称放进事件键而误报。稳定身份缺失与分类反转差异均为 0。

## 根因与修复

### 塔/技能完整值被不可逆压缩

旧逻辑对长文本按分隔符切成子句，再依据子句集合与数值骨架去重或重组，并生成“无”“已删除”等占位文本。该过程会改写公式顺序、丢失完整上下文，也无法保证反转后复原原始两端值。192 个 tower mismatch keys（96 个方向案例）来自这一类完整值反转失配；另有 16 个 tower mismatch keys（8 案例）仅因旧事件键使用可变化/重复显示名而误报。

现逻辑只对完整的 `oldValue + newValue + identity + kind` 精确相同的记录做去重；“实际效果”和“游戏内中文说明”仅在完整值逐字相同的情况下作为已声明别名合并。完整公式和长文本按原样保留。公式不做代数等价猜测。无序集合语义只应用于明确声明的 `attack_type`、`damage_type` 字段。

反转契约在 `src/modules/comparison/utils/comparison-inversion.ts`；精确去重在 `comparison-change-deduplication.ts`；塔/技能 stable entity/skill/field identity 在 `tower-comparison-service.ts`；公共事实投影别名与 raw/semantic 分层在 `common-fact-comparison-service.ts`；Gate 的事件 identity/reverse checks 在 `scripts/analysis/comparison-final-accuracy-gate.ts`。新增 regression fixtures 验证完整公式/长文本、字面反转、stable identity、目标事实精确别名，以及 raw 证据保留。

### 显示名称误作稳定身份

旧诊断键含怪物名称或补充事实的 subjectName。名称变化导致同一实体在正反向报告里无法配对，造成门禁误报。共 8 个 monster mismatch keys（4 案例）和 16 个 supplement mismatch keys（8 案例）。

现使用 monster key + field；补充事实使用 fact ID + domain + owner ID + sourceFieldPath；塔/技能使用实体 ID + 技能 ID + field ID。显示名称只作为可读信息，不参与稳定身份判定。逐条身份候选及来源定位已写入机器诊断；若某个字段没有行号级来源，仍保留地图 ID、地图源相对路径和 SHA-256，避免把缺少行号误写成没有来源。

旧捕获存在 8 个 mismatch keys 的技能状态身份歧义：旧报告没有 skillId，显示名“狗头分身”映射到多个不同能力 ID，无法回溯决定每个旧状态行属于哪一个能力。候选如下：

- v824-v901：狗头人觉醒者 / 狗头分身 / 技能状态，候选 skillId=A0SI、A0WN。
- v829-v854：狗头人觉醒者 / 狗头分身 / 技能状态，候选 skillId=A0SI、A0WN。

这些是旧捕获的证据限制，不是当前 ComparisonService 的身份缺失；当前 Gate 的 missing identity 计数为 0。

### 列表与不确定值边界

不会按文本片段相似度删除列表项或把不等值字段合并。只有 schema 明确声明为无序集合的 attack/damage type 字段会排序规范化。rawChanges 与 semanticChanges 分层；来源或解析不确定性不作为已确认业务变化。

## Gold：V8.8.2 → V9.0.1 原始 +1 semantic / +2 raw 的追踪

未改历史 expected。修复前的观测值 727 semantic / 3439 raw 与历史 726 / 3437 相差 +1 / +2。那条额外 semantic 不是新玩法事实：旧投影把同一个 A9IF 目标值同时记入 skill.comparison.targets 和 skill.actual.targets，两条 confirmed 值逐字相同；修复后只保留来源更直接的 skill.actual.targets 语义行，raw 证据仍保留。修复后为 726 semantic / 3439 raw，即历史语义计数相同、raw 净增 +2。受源码审计确认后，`skill:hID1:A9IF` 的 `skill.actual.targets` 从历史“未找到 / uncertain”演进为“玩家12所属的存活非建筑单位（地图内部未排除地面或空中）/ confirmed”。证据链见 `docs/audits/v901-target-field/investigation.md`：`war3map.j` 6736、6760、6857、6872 行；不通过塔名或技能 ID 特判解析规则。

| Common fact 摘要 | 历史 expected | 当前结果 | 增减 |
|---|---:|---:|---:|
| comparableFacts | 263504 | 263507 | +3 |
| added | 3785 | 3788 | +3 |
| uncertain | 136 | 135 | -1 |
| rawChanges | 3437 | 3439 | +2 |
| semanticChanges | 726 | 726 | +0 |

raw delta 为 6 条当前 only、4 条历史 only，净 +2；当前独有项均指向 source artifact artifact:tower_database_growth_towers_hID1.json-dfd02fe451。逐项如下。

| 相对历史 | fieldPath | oldValue | newValue |
|---|---|---|---|
| 当前 only | `artifact.raw/skills/@skill_id=A9IF/actual_data/targets` | ∅ | "玩家12所属的存活非建筑单位（地图内部未排除地面或空中）" |
| 当前 only | `artifact.raw/skills/@skill_id=A9IF/abilities/@ability_id=A9IF/actual_data/targets` | ∅ | "玩家12所属的存活非建筑单位（地图内部未排除地面或空中）" |
| 当前 only | `artifact.raw/skills/@skill_id=A9IF/unresolved_fields` | ∅ | {"$container":"empty_array"} |
| 当前 only | `artifact.payloadDigest` | ∅ | "ec63b60bb2f464163cba3aaf5b28026a79f79bcc12f5a81dd1ecfd12afe7587e" |
| 当前 only | `artifact.raw/skills/@skill_id=A9IF/comparison_fields/ability:A9IF:targets` | ∅ | "玩家12所属的存活非建筑单位（地图内部未排除地面或空中）" |
| 当前 only | `artifact.raw/skills/@skill_id=A9IF/comparison_fields/targets` | ∅ | "玩家12所属的存活非建筑单位（地图内部未排除地面或空中）" |
| 历史 only | `artifact.raw/skills/@skill_id=A9IF/unresolved_fields/0` | ∅ | "targets" |
| 历史 only | `artifact.raw/skills/@skill_id=A9IF/actual_data/targets` | ∅ | "未找到" |
| 历史 only | `artifact.raw/skills/@skill_id=A9IF/abilities/@ability_id=A9IF/actual_data/targets` | ∅ | "未找到" |
| 历史 only | `artifact.payloadDigest` | ∅ | "74d30ac5e35b6a4fa01858557348efdd6275713c3e967cb9a4a0e7422df540b7" |

历史完整报告保留原状。

## 数据源指纹

| 版本 | map ID | 地图源 SHA-256 | 校验 |
|---|---|---|---|
| V8.2.4 | `b47f4674-19ce-44df-9579-f77b41bcd284` | `4b4d4d9d22659b670e39656beb99ea7567e8ff492fd29a9aa51010db55bef109` | 匹配 DB |
| V8.2.9 | `a8b28dcf-8d49-4986-bc8d-5fb002209a40` | `8e859f621677b1303d03574d64d87109a8741c787b659c03325d4e38579a9d3a` | 匹配 DB |
| V8.5.4 | `847a516b-74db-4e06-aa1b-33840baf5ba7` | `fa5bebccae7dd0bb587bb6beb00129201c8cae023441263bfa00616f91c4a0d9` | 匹配 DB |
| V8.5.8 | `5c1106ee-7347-4d6e-9039-4995922bea10` | `55fb48ce7e373b435e776c779cd8747acd9164d93661bedf7fcbade35613a793` | 匹配 DB |
| V8.6.5 | `d29d68a2-4248-4041-8c66-6a906e6b343f` | `4380fdcb2e03d48a7259fc59e293fb36b120c7f65471ebaa94445674a9d24a43` | 匹配 DB |
| V8.7.0 | `b01e5ffc-31bb-4574-aea1-57d2776b2275` | `1627da90fa78905ba7e034215e504b8c7b1738bf19f5267b9f29b1cbd366c03e` | 匹配 DB |
| V8.7.1 | `44034ea2-1d28-4bf0-9da3-549072827188` | `619695781a68d987f9fd61da7d0ce7af56c3c732ba0e1cbee37b4a2c8f877996` | 匹配 DB |
| V8.7.2 | `4b71b5ae-da9d-40d9-90ce-9452ca29eb35` | `b78fe905a418b054fcad014d7ce01a2aab487cb293403f0d686b4c00ddffab09` | 匹配 DB |
| V8.7.3 | `f8db1bb5-a01e-40f2-8011-caa3d08c56d4` | `ccdf4cfb58c384fbe85097f1618adabd5181daac6e8ad50c70b36c4f6e9ea286` | 匹配 DB |
| V8.7.4 | `c302b47d-5734-4c55-997c-06a7efd5d3f9` | `40a9f1f9cf2d2b64260ae825425032763bcbd1fd75d0d16b296a29fff284bc05` | 匹配 DB |
| V8.7.5 | `fa24c4f3-aa5a-4225-bf0b-c194995732cf` | `1d860d71751dd45d0d84b38c09368c963a7e7cf3c3dfb0d18f4242f7ac73e1c1` | 匹配 DB |
| V8.7.6 | `f7e1a768-b1c3-4223-aee6-56e1a5bf92b8` | `107d803fae60a78c9510f824d3bdbc0159f34fd4f4481630056a51e8cf77130e` | 匹配 DB |
| V8.7.7 | `f209a262-4f72-4c9b-b7f4-75af2a9c8036` | `60a2b40c90e0e2e4aa314f9b796802bbad90842302462ba0bf9ba23e872de5d8` | 匹配 DB |
| V8.7.8 | `819987a4-bede-4d98-b56d-75c2f149c7f0` | `e9beb8394a000a68d256529416fc0bf44c6ed849ee949445a4ef7a6fadff240e` | 匹配 DB |
| V8.7.9 | `5af54bd3-b387-4ed6-982d-5cc1d3e5d355` | `ce8d92aea94584c31393f936c0b14b383ebc1db1a5934b9358dd9ea4f74b38f0` | 匹配 DB |
| V8.8.1 | `7961faf2-4336-4922-8a3f-540e8a8e1e68` | `395b05084d9abf70ecdf5acc3a5fe8fd6a4c2b97fb074efa28afb6326859541c` | 匹配 DB |
| V8.8.2 | `017fa366-23ee-4d51-9cfd-d238667d3cf1` | `7bb05beb48a779156d2b7ad3239905afb7d92335d3153f9e8a883456c3287689` | 匹配 DB |
| V9.0.1 | `34705375-2984-4b48-a679-6a3158532461` | `6b5be02ceaf906ceba16a93a74676567c2737c9b36dcc26d7a7695945d374938` | 匹配 DB |

## 验收边界

- Comparison Accuracy Gate 直接读取正式 DB 与既有解析 artifacts；没有重解析地图，也没有写入数据库或地图源。
- 完整值反转、身份稳定性、重复差异、摘要计数、Gold 历史演进均有自动检查；UI worker 另由其真实 worker 测试验证。
- 本修复不把不同公式书写形式宣称为等价：字面值不同仍显示为变化，只有 schema 明确声明的无序字段会做集合归一。
- 正式数据库 SHA 与 18 份地图源 SHA 在该次 Gate 前后保持一致。

## 最终构建与测试结果

- `npm run build`：通过；renderer、Electron main/preload 构建完成。
- `npm test`：通过，91 个测试文件、447 项测试。
- 定向 Python 比较/事实层测试：通过，版本比较 4 项、事实层 7 项、公共事实层 12 项，共 23 项。
- 全量 Python unittest：410 项中 405 项通过、2 项失败、3 项错误。失败均不涉及 Comparison：3 项旧 motion 测试因引用当前不存在的 `src/app/styles/theme-polish.css`（1 项）和 `interaction-motion-system.css`（2 项）报错；1 项转场策略测试要求所有 CSS 转场不含硬编码毫秒值，与当前主题样式现状冲突；桌面启动器 smoke test 的 `cscript.exe` 在当前环境返回访问拒绝。未为这些范围外问题修改 UI 或系统配置。
- 本轮 Comparison Accuracy Gate 在上述修改后重新运行：PASS；18 张登记地图、17 个相邻版本对与 2 个指定跨版本/金标准对、38 个方向；正反向检查通过，五类重复语义差异均为 0，缺少身份字段为 0，issues 为空。


公开视图说明：只调整路径与工件引用。原始报告 SHA-256：`965d047ad252d9be67ca9fe9718ae787ace0759acfd5a92a4133b020381fa97c`；原件字节数：12124。原件保存在本地 CAS `github-checkpoint-original-reports-20261003`，不随源码提交；Gate、计数、SHA 和失败历史保留。
