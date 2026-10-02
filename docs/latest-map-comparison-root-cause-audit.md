# 最新地图 Comparison 根因审计

审计日期：2026-10-01
范围：V9.0.1 基线地图 qcloud_20196412 → 用户指定候选地图 qcloud_20197228
审计模式：只读调查；两张地图的定向解析只写入受管理 TEMP；未修复代码或数据。

## 结论摘要

这次输入的目标地图文件 qcloud_20197228.w3x **实际地图版本为 V9.0.2**。依据是地图内 war3map.w3i 的标题字段“绿色循环圈|cff20c000外传|rV9.0.2”和读取屏幕字符串中的“[V9.0.2]”；qcloud 编号只是文件/构建标识。该文件尚未登记在正式数据库中，因此本报告里的对比是：对正式 V9.0.1 数据与目标源文件分别做定向解析后，将新图放入隔离副本并调用当前 ComparisonService 重现。它不是一次正式数据库里的已登记版本对比。

隔离运行得到 53 座可比较塔、207 个怪物和 51 个分类塔；实体层没有新增或删除项。53 座塔中 3 座有已确认修改、2 座带不确定项。Common Fact 层报告 93 条 semanticChanges、401 条 rawChanges、8 个 changedArtifacts、0 个 unresolvedArtifacts 和 1 条 uncertain。UI 主变化列表共 23 行，其中 20 行标记为已确认、3 行需要复核。它们不是 23 个彼此独立的玩法变化：同一技能会被描述、效果、实际数值和来源事实重复投影。

本次已证实的 Compare 准确性问题包括：分母从 2 增至 3 的伤害公式被判为 buff；24 条来源/变量名变化的 Common Fact 被计入 semanticChanges，虽然经现有规范化后值相等；Corrosion Rain 描述格式化删掉 CD12/CD14，造成一条旧新显示文本完全相同的伪变化行。另一方面，猛犸公式信息缺失和 A06W 新图消耗未确认属于 fail-closed 不确定项，不能当成数据被删或 0。冰龙武器方式、冰封减速/冷却、巨人间隔等源数据变化有原始地图证据，不能将它们归为纯展示噪音。

**没有实施修复。** 未修改业务代码、Comparison、正式数据库、地图源文件、app_data、UI、发布包或 Git 历史。没有运行构建、测试、地图全量解析或 V8.8.2 → V9.0.1 回归。现有已知良好门禁 semanticChanges=726 本轮没有重跑，只作为后续修复必须保护的基准。

## 1. 数据身份、来源与可复现性

| 项 | 结果 |
|---|---|
| 基线 | qcloud_20196412.w3x，正式记录 id 34705375-2984-4b48-a679-6a3158532461，V9.0.1 |
| 当前候选 | qcloud_20197228.w3x，源文件存在，但当前正式数据库无此地图记录 |
| 候选真实版本 | V9.0.2；由 W3I 标题及读取屏幕字段直接确认 |
| 定向解析基线 | 35 hero towers、18 growth towers、51 classified towers、281 skills、207 monsters、48 waves、272,816 common facts；completeness 全部 true |
| 定向解析候选 | 35 hero towers、18 growth towers、51 classified towers、281 skills、207 monsters、48 waves、272,805 common facts；completeness 全部 true；announcementEntries 4（基线 5） |
| 基线源 SHA-256 | 6b5be02ceaf906ceba16a93a74676567c2737c9b36dcc26d7a7695945d374938 |
| 候选源 SHA-256 | 5f05d0a0ba3c20e730e9b0a0b5c09a580da0447941a7cb8c602c91d9086a0417 |
| 正式数据库 | app_data/database/green-circle.db；SHA-256 4805e77a7aff86e462dfbafff96bffcbbcea8ece626b6530f16218fd0443d08a；18 条地图记录 |
| 隔离对比 | 两张图均用 parser 52 定向解析；在正式 DB 的 TEMP 副本中注册候选身份 V9.0.2，再调用当前 ComparisonService |
| 已知良好基准 | V8.8.2 → V9.0.1 semanticChanges=726（用户提供的已验收值）；本轮没有重跑 |

基线源位于 Warcraft 下载目录的 qcloud_20196412.w3x；候选源位于同一下载目录的 qcloud_20197228.w3x。候选文件大小 2,144,798 bytes，最后写入时间 2026-10-01 06:04:06 UTC。解析 manifest 使用临时审计身份，未写入正式 maps 表。

### 关键源工件指纹

| 工件 | V9.0.1 | V9.0.2 |
|---|---|---|
| war3map.w3i | 1,215 bytes；SHA-256 1eed64c30ce9030b591dfb203bedff0ff7053b9b90772b7aa5bd189b41b6e723 | 1,245 bytes；SHA-256 e0eb4a041f6fa6cded71afb243419ced871022b6f3e6efe10abc3f02def55e0c |
| war3map.j | 4,622,716 bytes；SHA-256 b27513c4610393554133e2346fa80cd799ca274a47950353369b1af2dbad8fcb | 4,629,990 bytes；SHA-256 45da7e3836e9d07a494dee60aaa753b0be2a70497ae98356e83e9f7c714bdd30 |
| Units__CampaignAbilityStrings.txt | 968,515 bytes；SHA-256 759b6559e45bbff64fe7f6b31f72c98260c1e37367927d056d65b61331990bb1 | 968,218 bytes；SHA-256 eec511125445ecaece51cc27dcbddabd838da315c0c7b699422a6897a45d2c7c |
| Units__AbilityData.slk | 273,255 bytes；SHA-256 98ac217daf0930e4954d4de27fe3bfb8923bf348ccf665c5929b452c5c24737f | 273,255 bytes；SHA-256 3a713cdfb414083508ec88b35cabbc8df63216f1b1872d0f0a995d0d96bb0bbf |
| Units__UnitWeapons.slk | 345,483 bytes；SHA-256 5254aaefb5f994e96f805337aab6cf23ff6757fa37fa2bf85fc742777cab0190 | 345,663 bytes；SHA-256 061ed6009f629135bd69192bab19458ecf8240d618c8990eea17f5b43497e50b |

这些哈希标识的是从地图包中提取的原始成员文件，不是原始 W3X 包的哈希。两张包的 SHA-256 已单独记录于上表前段。

候选版本信息工件状态为 ready，且 completeness 全为 true，但 `version_info.json` 不包含 `mapVersion`。这说明工件覆盖门禁与地图版本识别是两个独立状态；不能以 ready 推导版本字段正确。

## 2. 全量对比面与计数口径

| 对比面 | 隔离 Comparison 结果 | 口径/解释 |
|---|---:|---|
| UI 主变化行 | 23 | 20 confirmed、3 needs_review；存在投影重复及 1 条格式化伪行 |
| UI 方向 | buff 4、nerf 9、neutral 10 | 这是当前分类器展示结果；其中 3 条 Giant `/2 → /3` 的 buff 均为方向错误 |
| 塔实体 | 53：新增 0、删除 0、修改 3、不确定 2、未变 48 | status 是塔层聚合，不等于独立事实数 |
| 怪物 | 207 可比，新增 0、删除 0、修改 0、未变 207 | 本次 pair scan 无怪物实体差异 |
| 分类塔 | 51，新增 0、删除 0、修改 0、不确定 0、未变 51 | 无分类塔事实差异 |
| Common Fact | 263,505 comparableFacts；added 0、removed 10、modified 492、uncertain 1 | `modified` 是 fact 数，不是唯一业务机制数 |
| Common Fact 语义/原始 | semanticChanges 93；rawChanges 401；structureChanges 0 | 93 条中 91 条为确认修改、1 条不确定修改、1 条确认 removed；不应与 UI 主行相加 |
| 工件完整度 | changedArtifacts 8；unresolvedArtifacts 0；availability complete；coverageComplete true | 文件覆盖齐全不意味着每个事实已能判定语义方向 |
| Domain coverage | translated 21、alreadyDisplayed 13、supplemental 8、uncertain 1、unassigned 0 | 8 条补充来自冰龙 2 种形态的 weapon_type、冰封 Cool1–3、A06W resource_cost、腐蚀之雨 Cool1–2 |

### 12 个检查面

1. **身份与版本元数据**：两张源文件哈希固定；V9.0.2 已由 W3I 确认，但解析 manifest 漏填版本；候选未登记正式 DB。
2. **塔实体身份与新增**：53 个塔实体可配对，新增 0。
3. **塔实体删除**：删除 0；缺字段不能用实体删除代替解释。
4. **攻击间隔与普通数值**：幽灵 2→1.6；巨人普通/技能攻击间隔 1.18→1.23、1.16→1.21。
5. **塔技能伤害与伤害方向**：巨人链接巨人 `/2→/3` 被判反；猛犸公式粒度不足并需复核。
6. **成长塔与武器方式**：冰龙 hID1、hID5 的 X57 都从 missile→msplash；同一种变化分别对应基础形态与满级形态。
7. **技能冷却、等级和聚合字段**：冰封 Cool1–3 1→5 秒；聚合值与逐级值重复投影。
8. **技能描述与效果投影**：冰息说明/效果有两行；腐蚀之雨有两条真实冷却行和一条伪描述行；同机制展示重复需要区分。
9. **怪物实体及脚本事实**：207/207 怪物实体未变，但隐藏的脚本来源/定位 Common Facts 有表示层变化。
10. **分类塔、技能绑定及身份缺失**：分类塔 51/51 未变；本次无新增或消失技能实体；A06W 的成本是解析状态未确认。
11. **空值、缺失值与不确定值**：A06W 从已人工确认 0 变为当前“未找到”/unresolved，Comparison 标 uncertain；不能推论成本改动或变成 0。
12. **工件、原始事实、覆盖和补充域**：changedArtifacts 8、rawChanges 401、supplemental 8、coverage complete；另检出 24 个归一化后相等的事实仍进入 semanticChanges。

## 3. A–H 案例逐例结论

### A. Giant 链接巨人 `/2 → /3` 的方向误判

V9.0.1 和 V9.0.2 的 Units__CampaignAbilityStrings.txt 中 A0WJ 说明均直接呈现 `[敏捷*敏捷/2] → [敏捷*敏捷/3]`。分子相同且敏捷为正时，新伤害是旧值的 2/3，属于伤害下降约 33.3%，不能判成 buff。当前 primary changes 有三条 Giant 链接巨人行：实际伤害、游戏内描述、实际效果；它们都显示 buff。三条 UI 行来自同一机制变化的不同投影。

机制：change-magnitude.ts 先把数字视为普通 token，再依赖比较偏好推断方向，不解析数字在分母、乘数、指数、概率或条件中的位置。Tower service 调用该分类器，ComparisonPage 展示保存的 direction。

源事实定位：src/module 对应 unit h098；A0WJ/A0WE 两个 raw ability 绑定同一链接技能，造成 description 与 effect 的再次投影。一个底层规则不能计成三次玩法改动。

### B. Giant 技能描述与实际效果重复投影

三条 primary 行及 Common Fact 中的实际伤害、比较伤害、效果、描述和 ability relation 字段共同表示同一公式变化。现有 dedupe 只对相同字段族且旧/新值完全相同的行去重；`*` 与“乘”等文本写法不同，规则不同字段也不会合并。因此本例不是三个独立伤害规则，但来源关系不同，不能简单按显示文本整体删除。

### C. Ice Seal 冷却聚合值与逐级值重复

A9IS 的 Cool1、Cool2、Cool3 都从 1.0 改为 5.0 秒，这是 3 个等级源字段。UI 列表同时显示一个“等级 1–3 聚合冷却”与三个逐级行，共 4 行。Common Fact 保存 2 个聚合路径（actual.cooldown、comparison.cooldown）以及 3 个逐级事实，共 5 个 modified fact。业务口径应优先按 Cool1–3 统计为 3 个级别变化，聚合字段是推导呈现，不应作为第 4/5 个独立事实再次计数。

### D. Ice Dragon 基础与满级形态武器方式

Units__UnitWeapons.slk 的 hID1 基础形态及 hID5 满级形态，两个 X57（weapon type）值均由 missile 改为 msplash；X58 均仍为 missile。Comparison 同时给出基础形态原始值 missile→msplash 和满级形态玩家语义 单体→范围，Domain supplemental 保留两形态的原始值。应保留两个不同形态/来源字段，但按玩法概念归为两种形态各一个变更，不能把 raw 与语义显示再相加成额外的两次改动。方向 neutral 表示当前 UI 未将攻击方式分类为 buff/nerf，不代表事实不成立。

### E. Ice Breath 描述和效果出现两次

A9IB 说明行与 actual.effect 变化来自同一 rawcode 和同一解析 profile，primary 有两行，而非两项独立技能效果。V9.0.1 原文已经在“冰冻路径”部分写有降低护甲 20%；V9.0.2 把“减少护甲20%”移到一次吐息命中说明旁，同时路径部分不再写减甲。旧解析 actual.effect 同样包含减甲20%，因此不是旧版漏抽数值后补出的新效果。

### F. Ice Breath 减甲文本位置改变，但实际作用范围未知

描述确实从路径持续效果移到了命中/吐息说明，文本适用对象和触发语境因此变化；不能按单纯排版改写消掉，也不能仅凭文字宣称范围没变或已有运行行为变更。当前解析工件无可直接证明减甲触发器/目标集的独立原始字段；已查看的 A9IB 相关 JASS 代码不足以确认运行时目标集合。结论：**源说明范围发生变化，运行时效果范围 UNKNOWN**。保留为需运行时/脚本闭环核对的事项。

### G. Mammoth 伤害公式从完整公式退化成系数碎片

比较中的两条猛犸实际伤害均为 needs_review。两版 JASS 对应局部函数仍包含相同的完整公式：基础敏捷/智力、塔数、常数以及随机区间仍可由源码还原；不是地图删除完整公式。

根因：mammoth_damage_text.py 对整个函数做 SHA-256 精确白名单命中。旧函数 hash `df810c355d6632cb347c8d6745b46114cfeee6bfa7510c0a845611691c438467` 在白名单；新函数 hash `39e257c161aeca788cd061fd96c94c43ed77d54b76945899571bbb2e5ccbaa9f` 不在。解析器 fail-closed 返回空解析后，build_player_tower_modules.py 的通用 humanize_formula 把数组索引替换为“玩家系数”，只剩局部系数片段。Comparison 当前正确标为需复核；问题是解析覆盖率/规则版本绑定，不是可确认的伤害数值改动。

### H. TianShen 雷霆一击 A06W 成本从已确认值变为 unresolved

技能身份 `n00W:A06W` 两边一致；能力/脚本仍在，其他效果和冷却仍能配对。旧侧 `0点魔法（用户确认）` 是源决策手工确认。新侧资源成本是 `未找到` 且 status=unresolved，primary 明确显示 needs_review/neutral。当前解析手工决策保护同时要求已确认地图哈希，或版本达到门槛并且脚本指纹等于已确认的雷霆脚本指纹；新 V9.0.2 版本虽然满足版本条件，但指纹不同，因而旧人工确认不会自动沿用。

结论不是“新图成本变了”，也不是“新图成本为0”；是新版本的成本来源未闭环。数据库/ Comparison 应保留 unknown 状态，后续由有证据的来源审核决定是否确认。SLK 表里没有显式 Cost 字段也不能单凭缺省推论游戏实际消耗。

## 4. 其他扫描结果与表示问题

### 有原始源证据的真实数据变化

- Ghost 攻击间隔 2→1.6。
- Giant 普通间隔 1.18→1.23，技能相关间隔 1.16→1.21（两个技能字段均对应实际属性变化）。
- Giant 链接伤害敏捷²/2→敏捷²/3；真实方向是 nerf。
- Corrosion Rain 冷却 12→14 秒；聚合和单级字段是同一属性层次的多个投影。
- Ice Dragon hID1、hID5 的攻击方式 missile→msplash。
- Ice Seal 减速20%→30%；描述行与实际效果行是同一技能事实投影。
- Ice Seal Cool1–3 各 1→5 秒。
- Ice Breath 护甲文字位置/语境迁移；运行时作用范围未确认。

### 不计作真实的 24 个语义值变化

semanticChanges 的 93 条中，有 24 条在复用 common-fact-domain-adapter.ts 的 withoutPetSourceLocations 规范化（剔除来源定位和局部变量命名）后，旧值与新值完全相同：6 条 `ability.monster.scriptDamageEffects` 以及 18 条 captureRules 来源/变量字段，包括 scriptDamageByAbility、randomSkillPool、additionalRandomSkillRolls。这 24 条是源代码重排/重命名导致的表示差异，不是观察到的玩家规则变化。现有 Domain supplemental 策略局部跳过这类值，但 `commonFactComparison.summary.semanticChanges` 仍计入它们，因此本轮比较计数仍虚高 24。

### Corrosion Rain 描述伪变化行

当前 Tower service 的 playerValue 处理用正则删除任意四字符 ASCII 标识符。CD12 和 CD14 都匹配并被删；结果旧/新描述被格式化成同一字符串“持续3秒，秒”。单独 Cooldown 字段仍正确显示 12→14 秒，故额外那条描述行既不携带变化也不能算一个独立变更。源码位置：tower-comparison-service.ts:308–324，特别是 line 323。

## 5. 根因分组、影响和通用修复方向

| ID / 根因 | 影响证据 | 通用方向（仅建议，本轮未实施） | 风险/保护 |
|---|---|---|---|
| RCA-01 分母/运算结构未参与方向推断 | Giant `/2→/3` 三行方向误判为 buff | 将表达式解析为结构化运算树，依据可验证场景评估方向；无法解析就 unknown/needs_review | 不允许把任意高数值等同 buff；保留 neutral 与条件公式的 fail-closed |
| RCA-02 技能事实多投影，展示去重只认完全相等文本 | Giant 三行、冰息两行、Ice Seal 描述/效果行 | 以 source fact/机制 identity 聚合展示，但保留每条来源链接与证据 | 避免隐藏不同形态/等级/触发条件的真实差异 |
| RCA-03 聚合冷却和值级 cooldown 同时计为事实 | A9IS 3 个源字段变 4 UI 行/5 semantic facts | 明确 canonical 粒度；派生聚合不计独立语义变化 | 逐级值要保留；聚合只用于展示/校验 |
| RCA-04 raw weapon type 与玩家语义跨形态重叠 | 冰龙两形态各有 raw 与语义输出 | 事实口径记录 form identity、engine raw 与 mapped semantic 的父子关系 | 不丢原始引擎证据，也不双计一个形态 |
| RCA-05 Mammoth 整函数哈希白名单过于脆弱 | 新函数 hash 不匹配，完整公式变系数片段 | 以稳定语法/函数特征及有版本的审核映射替代只匹配 whole-function SHA；继续 fail closed | 防止函数重命名掩盖真实变化；完整证据回归是必须条件 |
| RCA-06 旧人工确认只绑定旧 hash/脚本指纹 | A06W 从确认0变 unresolved | 决策状态显式按源/版本/脚本指纹迁移，并设置人工复核路径 | 不将“未找到”映射成0；不同实现不要静默套用人工值 |
| RCA-07 W3I 导入偏移解析不正确、manifest 版本漏填 | V9.0.2 标题可读，但 pipeline map_info 是 DE/乱码/空 version，manifest 不含 mapVersion | 修正通用 W3I 结构解析和版本字段校验；版本识别失败时 artifacts readiness 不应替代版本可信度 | 不能为 qcloud 文件名硬编码版本；验证旧图/新图标题和多语言地图 |
| RCA-08 来源变量变化进入 semanticChanges | 24 条 normalized-equal facts 仍被计入 | semantic count 应比较 canonicalized value；来源漂移另列 provenance/raw metric | 保持来源追溯和 rawChanges，不应删去用于审计的技术变化 |
| RCA-09 正则删去 CD12/CD14，制造描述伪行 | Corrosion Rain 有真实 Cooldown 行和 equal-text description 行 | 只剥离已知 Warcraft markup，不删除可构成游戏数值/标识的 token；添加相等显示值/no-op guard | 避免影响描述中的合法缩写、版本/等级/冷却标识 |

## 6. 完整性、known-good 与当前限制

1. 该隔离解析是 parser 52 的两张图定向重解析；没有运行项目全量地图解析、测试、构建或发布流程。
2. Common Fact 工件覆盖状态 complete，changedArtifacts 8，无 unresolved artifact；但 A06W 的事实级状态仍 uncertain，Ice Breath 运行时效果范围仍 UNKNOWN。工件完整不是语义确定的同义词。
3. 目标 qcloud_20197228 当前未在正式数据库登记，审计数据库行是 TEMP 合成记录；正式地图目录、正式 maps 表及正式 Comparison 结果未更改。
4. V8.8.2→V9.0.1 semanticChanges=726 是用户给出的已知良好门禁。本轮未重跑。任何未来修复前后都必须保护该 726，并重跑 adjacent/cross pair、方向/反向稳定性、重复变化及身份缺失检查。
5. 本轮没有在 UI 页面上执行交互验收，因此这里的 UI 行数和文案来自当前 ComparisonService 的机器报告，不代表经过视觉 smoke。

## 7. 变更与清理记录

- 业务代码：未修改。
- Comparison 实现：未修改。
- 正式数据库、正式地图、app_data：未修改；正式 DB 哈希前后均应为 `4805e77a7aff86e462dfbafff96bffcbbcea8ece626b6530f16218fd0443d08a`。
- UI/主题/正式发布包/Git 历史：未触碰。
- 临时产物：使用 `.packaging/work/managed/latest-map-rca-20261001`；报告落盘及 DB/源哈希最终核验后，通过 `tools/storage_lifecycle.py finish --id latest-map-rca-20261001 --state success` 清理。
- 验证：只验证报告 JSON 语法、报告路径、哈希/状态及 TEMP 生命周期；未运行测试或 build。
