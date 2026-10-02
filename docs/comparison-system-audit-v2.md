# Comparison Core Architecture & Data Integrity Audit V2

审计日期：2026-10-01（Asia/Shanghai）

评级：Comparison Reliability **LOW**；Data Completeness **MEDIUM**；Future-map Robustness **LOW**。Comparison Purity **FAIL**，固定工件调用顺序 **PASS**。问题族：P0=3、P1=8、P2=3、P3=2。

## 1. Current pipeline architecture

当前链路：源W3X只读仓库副本 → MPQ解包/对象表/w3a/w3u/W3I/JASS → 定向regex/trigger/机制契约 → player profiles + tower modules + monster/pet repositories → Common Fact graph → ComparisonService 双边读取 → Tower/Monster/Classified/CommonFact报告 → Domain Adapter补充/展示映射 → AnnouncementAudit旁路 → Worker传输 → UI聚合。

可取的现有保护：每图隔离目录、source SHA、manifest身份检查、塔module校验、common archive/graph哈希、双边parserVersion相同、未知值Primary多为needs_review、每次worker退出、CommonFact reader最多2图且manifest/archive重新校验。Comparison读取的是解析工件，不直接读取人工编辑塔表作为真值；MapRepository仅提供地图身份与路径，分类塔compare使用fallbackView同图工件。

关键边界错误：RAW覆盖名义上的source artifacts实际是`generatedFrom=normalized_runtime_artifacts`，不是整个原始地图的无损事实层；description/effect/comparison各投影进入事实；部分人工选择进入actual_data；Core返回对象夹带依赖第三图的公告核对。公告本身没有覆盖玩法结果，这是旁路非纯，而不是公告决定buff/nerf。

证据：tools/parse_registered_map.py:530-588；tools/build_common_fact_layer.py:313-354,1828；src/modules/comparison/services/comparison-service.ts:326-400；src/modules/classified-towers/services/classified-tower-service.ts:725；src/electron/comparison-worker.ts:14-41；ComparisonPage.tsx:771-772。

## 2. Comparison purity result

**Comparison Purity：FAIL（完整报告/快照契约）；固定已保存输入的Gameplay Core调用顺序：PASS。**

定义A=V8.8.2、B=V9.0.1、C=V8.8.1，所有登记记录来自只读正式DB，三图parser52/profile4。分别运行两个fresh Node进程；完整hash规范排序包括不可枚举identity，不以计数相等替代结果相等。Core仅排除announcementAudit，不排除uncertain/supplements/raw等业务报告内容。

| 测试 | 操作 | 结果 | 证据 |
| --- | --- | --- | --- |
| 1 | fresh AB→BC→AB | PASS | be3bdc2a28607b90b02637410fff24237e859622ad81fbe272f7abfa35f7b34c |
| 2 | AB→人工证据/补充审计读取/list/AC→AB | PASS | 全部完整hash一致；未执行人工确认写入 |
| 3 | fresh BC vs AB后BC | PASS | eb61853a2dbddfb7a322f0530d46f6fa58b28a97a42d82ae60367b595b326f92 |
| 4 | 新service空缓存 vs 重用service | PASS | 相同manifest与archive身份；未删除任何正式cache |
| 5a | 相同工件正序两次建graph | PASS | V882、V901分别两次hash相同 |
| 5b | 同工件反转领域装载顺序 | FAIL | A0A9 name/alias互换，仅1个entity变化 |
| 扩展 | 移除C→B之间第三张A记录（仅内存repository） | FAIL(full)/PASS(core) | 仅announcementAudit adjacency变化，玩法core不变 |

人工证据读取覆盖skill_source_decisions.py、上一轮补充审计JSON、Accuracy Gate报告；没有执行人工确认写入，因为那会改变canonical输入。未调用独立“补充审计写报告”命令；真实compare已执行Domain Coverage构建，读取审计资料作为副作用检查。cache测试通过新service创建空CommonFact reader完成，不清理磁盘。

已证实第三方状态依赖：完整report包含全库地图日期相邻性；改变内存repository中的第三图只改变announcementAudit，不改变core。已证实构建顺序依赖：A0A9首写name优先，aliases随顺序互换（P2-03）。未发现最近一次compare/cache/UI读状态污染固定工件Core；不可据此保证原图重新解析纯净。两次canonical建图来自同一runtime工件，未全量重复运行source parser，完整原图→snapshot确定性未全部验证。

Known-Good本轮实际重算semanticChanges=726；AB完整hash `be3bdc2a28607b90b02637410fff24237e859622ad81fbe272f7abfa35f7b34c`，Core `2c155fd57be30cd678af012b488de3e937abbfd26b54f7ab034a845604757f55`。BC direct与AB后BC完整hash `eb61853a2dbddfb7a322f0530d46f6fa58b28a97a42d82ae60367b595b326f92`。JSON保留各次hash及graph diff。

## 3. Snapshot identity model

现状：解析cache `_cache_matches`识别mapId/sourceSha/parserVersion/profileSchemaVersion/commonFactBuilderVersion；Comparison仅要求双边parser相同与可读兼容profile。CommonFact reader缓存key为sourceSHA+manifest内容SHA，且每次重验archive，缓存校验本身正确；它不证明manifest对应当前规则集。构造的old parserConfig/manualDecision/domainAdapter字段不参与cache失效。parser52允许只读51，双边仍要求相同，这种可读兼容不等于最新解释等价。

推荐不可变 SnapshotIdentity：sourceSha256、parserVersion+parserBuildSha、parserConfigVersion+configSha、factSchemaVersion、domainAdapterVersion+adapterSha、manualDecisionVersion+decisionSetSha；另带extraction/engine defaults依赖清单SHA及identitySchemaVersion。mapId/路径/时间是定位信息，不作为业务等价依据。domainAdapter可放入派生InterpretationIdentity，让底层提取与语义解释各有cache身份，整体Result identity仍完整涵盖它。

复用：全身份匹配且payload/lineage验真方可复用。缺字段、配置变更或parser实现变更，仅为当前参与A/B的失效侧在受管TEMP生成新snapshot；双边同规则解释后比较。未参与版本不重解析。发布新snapshot需要独立授权，旧工件保留只读证据，不覆写gold。manual overlay独立保存及版本化，不直接改source事实。

对于原始来源存在但parser恢复失败，metadata明确failed/unsupported；不能借原先ready绕过。名称选择也必须稳定（source authority/确定顺序）或canonical把所有候选name作为无序集合，展示preferred name在Presentation层。

## 4. Data completeness matrix

**Data Completeness：MEDIUM；针对未来任意脚本的完整性保证为LOW。** 下表是实现支持范围，不是声称原始游戏行为已100%扒全。YES_FOR_KNOWN仅限定已识别对象/字段；SOURCE_AVAILABLE说明原图包含对象或脚本证据，不代表所有运行时语义已证实。置信度按领域解释能力给出。

| Domain | SOURCE_AVAILABLE | PARSER_SUPPORTED | CANONICAL_SUPPORTED | SEMANTIC_SUPPORTED | CONFIDENCE | KNOWN_GAPS |
| --- | --- | --- | --- | --- | --- | --- |
| Growth Towers | YES | PARTIAL | PARTIAL | PARTIAL | MEDIUM | 形态与技能源有模块；聚合/来源投影重复，未知地图清单不保完备 |
| Hero Towers | YES | PARTIAL | PARTIAL | PARTIAL | MEDIUM | 猛犸函数SHA；普通/隐藏塔枚举与手工直接建造候选受名字/rawcode约束 |
| Classified Towers | YES | PARTIAL | PARTIAL | PARTIAL | MEDIUM | verified catalog/fallback同源校验，但显示名/occurrence身份仍缺全面mechanic粒度 |
| Monsters | YES | PARTIAL | PARTIAL | PARTIAL | MEDIUM | 已识别实体有完整攻击/波次资料；rawcode人工覆盖、全局脚本识别和未知分支有缺口 |
| Waves | YES | PARTIAL | PARTIAL | PARTIAL | MEDIUM | 通知/创建链/定时刷怪可提取；BbV/Ul/VP名称依赖，helper重构会漏 |
| Pets | YES | PARTIAL | PARTIAL | PARTIAL | MEDIUM | 14个PET_SPECS、shop/random/member绑定；新宠物/rawcode/联动别名不保证自动发现 |
| Skills | YES | PARTIAL | PARTIAL | PARTIAL | MEDIUM | 对象/触发/战斗绑定分开；异步/通用函数语义不完整；A06W需确认 |
| Weapons | YES | YES_FOR_KNOWN_FIELDS | PARTIAL | PARTIAL | MEDIUM | SLK/w3u/native继承和slot已支持；raw与mapped缺lineage，发动链未全解释 |
| Summons | YES | PARTIAL | PARTIAL | PARTIAL | LOW | 关联与候选来源有记录；marker窗口/shared分支不能证明所有召唤运行上下文 |
| Relations | YES | PARTIAL | PARTIAL | PARTIAL | MEDIUM | tower_has_skill/skill_binds_ability等稳定边；跨域机制父子及触发限定不足 |
| Cooldowns | YES | YES_FOR_OBJECT_FIELDS | PARTIAL | PARTIAL | MEDIUM | Cool等级字段可见；A9IS三个等级和聚合重复计数；script覆盖部分 |
| Damage | YES | PARTIAL | PARTIAL | PARTIAL | LOW | 对象数值较稳定；固定公式marker、白名单、fallback碎片和方向错误 |
| Attack Interval | YES | YES_FOR_OBJECT_FIELDS | YES_FOR_KNOWN_SLOTS | YES_FOR_SCALAR | HIGH_FOR_KNOWN_SCALAR_ONLY | 间隔越低通常越好；未知发动链/无效攻击栏不能直接套正常攻击公式 |
| Armor | YES | YES_FOR_OBJECT_FIELDS | YES_FOR_KNOWN_FIELDS | PARTIAL | MEDIUM | 原护甲和类型可比；敌我对象/降低护甲语义不能从字段中文字推断 |
| Armor Reduction | TEXT_AND_SCRIPT | PARTIAL | PARTIAL | PARTIAL | LOW | A9IB描述含20；实际减甲目标/路径/命中范围尚未闭环 |
| Probabilities | YES | PARTIAL | PARTIAL | PARTIAL | MEDIUM | GetRandomInt阈值/分母/条件保留一部分；独立事件、池权重和嵌套分支证明不足 |
| Costs | YES | PARTIAL | PARTIAL | PARTIAL | LOW | 金币/对象mana/script扣除存在；A06W人工成本源变化unresolved；missing不等于0 |
| Targets | YES | PARTIAL | PARTIAL | PARTIAL | MEDIUM | 对象filter与JASS谓词有定向解析；条件/触发/动态集合仍可能未知 |
| Form / Level | YES | PARTIAL | PARTIAL | PARTIAL | MEDIUM | rawcode/form和skill_level存在；Primary identity不独立含level/variant/trigger/condition |
| Random Skill Pools | YES | PARTIAL | PARTIAL | PARTIAL | MEDIUM | 池成员、rolls和条件可记录；变量重命名/定位仍污染semantic，部分域显示被过滤 |
| Hidden Script Mechanics | YES_BUT_NOT_ENUMERATED | PARTIAL | PARTIAL | PARTIAL | LOW | KNOWN_HIDDEN_MECHANISMS和窗口不能覆盖任意未来隐藏机制；raw兜底仅已抽出的artifact |
| Formulas / Derived Values | YES | PARTIAL | PARTIAL | UNSAFE_DIRECTION | LOW | 没有通用AST、变量域和单调性证明；完整公式退化未成为独立coverage事件 |

各领域源码定位见JSON coverage.references。V9.0.1当前图实际272816 facts：confirmed265469、inferred1053、conflicting10、unresolved6284、unsupported0；107 runtime artifacts（104 tower modules+monster+pet+system_rule），不是全部原图成员。unsupported=0不能证明完全支持：构造“未解析”“unsupported”文本被当confirmed，且未进入图的机制没有计入分母。原始parser的48 monsterRepository waves与canonical的50 wave entities口径也不同，不应直接等同。

本轮只读取地图包中的W3I/JASS/AbilityStrings/AbilityData/UnitWeapons；没有完整地图解析。未模拟游戏运行，因此Ice Breath触发范围等保持UNKNOWN，不使用公告作真值。

## 5. Parser fragility inventory

主要脆弱点分三类：拒绝解释（whole-function SHA/特定词法形态），误解释（少数marker匹配后补出整段固定公式/rawcode-only人工覆盖），静默漏提取（已知实体池、隐藏机制窗口、硬函数/变量名、未知helper/动态控制流）。缺失闭环时必须fail-closed并提升coverage告警，不能以humanize成功代替parser解释成功。

动态函数发现并非全坏：extract_hero_skill_panels有触发器条件/动作链、build_monster_repository动态条件匹配；BUw有全文fallback；_FORMULA_CONSTANT_ARRAYS在extract_script_rule_fields开头clear/update，当前普通串行解析没有发现跨图残留。此全局上下文仍不适合并发在同一Python进程共享，未来需局部parser context。

| 类别 | 位置 | 条件/范围 | 验证/风险 |
| --- | --- | --- | --- |
| 整函数精确SHA | tools/mammoth_damage_text.py:8-20；tools/data/mammoth-damage-blocks.json | rawcode/AGI标记找函数，整个LF规范化函数SHA须命中；任何函数/局部名及布局变化使解释退出 | 实图old命中2技能/new0；old只改函数名后0 |
| 精确地图SHA/脚本指纹/版本gate | tools/skill_source_decisions.py:3-27,58-97 | 16 reviewed maps；群攻特定指纹；A06W最新确认地图或V8.8.1+且精确指纹；配置按钮tower/skill对 | fail-closed总体安全；A06W新源不能自动继承 |
| 人工rawcode表 | tools/build_monster_repository.py:28-38,1658-1685,1865-1876 | capture4对象、basic attack7对象；无sourceSHA/实现版本参数 | ground攻击链仍被even判wandering100%；真实风险 |
| 固定公式marker表 | tools/verified_tower_damage_text.py:10-145 | 16技能规则；全局substring/regex→固定完整文案；Jv/Ju/HQ名字 | 稀疏marker构造输出全部未证明数字；缺少闭环条件 |
| 硬函数名/局部变量 | tools/analyze_w3x.py:779-791；tools/extract_hero_skill_panels.py:1411,1443-1448；tools/build_pet_repository.py:282-317 | BbV/Ul/VP；BUw/JL/JR；Gq/LX/JQ/Gs等 | BbV改名同体得到{}；BUw有全文fallback，但JL/JR仍绑定名 |
| 静态实体/关联规格 | tools/import_map_version.py:1380-1420；tools/extract_tower_mechanisms.py:34-49,379-407；tools/build_player_tower_modules.py:56-60；tools/build_pet_repository.py:49-104 | direct炼金unit/name/combat绑定；已知隐藏能力；3组SCRIPT_EVIDENCE_LINKS；14宠物及关联名字 | 这些是已审核定位线索，不能当未来全集 |
| 引擎基础defaults | tools/build_player_tower_modules.py:39-42；tools/build_monster_repository.py:171,203,915,971-990；tools/data/native-ability-defaults.json | 已核验native/base/alias默认，SLK/w3a override优先；不等同手工未来地图真值 | 引擎/原生资料需版本和来源SHA纳入输入身份；保持未证明custom-zero unknown |
| 内容完整性SHA（正常防护） | tools/parse_registered_map.py:651-685,724-779；src/modules/comparison/services/common-fact-comparison-service.ts:560-581 | 原图/工件/压缩包/图checksum | 不是解析语义白名单；不能为了鲁棒性删这些校验 |

JSON inventory保留50处静态审阅引用；扫描范围tools/*.py及其data配置与src Comparison。没有把文件校验SHA误当脆弱语义白名单，也不声称已经遍历任意外部MPQ引擎逻辑。

## 6. Exact-hash / whitelist inventory

解析内容的整函数SHA白名单目前在tools/mammoth_damage_text.py:19与data/mammoth-damage-blocks.json；本轮在工具Python源码和data配置中未找到另一个用于输出游戏数值的整文件SHA白名单。精确map SHA、GROUP_ATTACK_SCRIPT_FINGERPRINT、THUNDER_CLAP_SCRIPT_FINGERPRINT属于skill_source_decisions来源审核范围，不能删除保护来让新版本套值。

Mammoth旧函数LF hash `df810c355d6632cb347c8d6745b46114cfeee6bfa7510c0a845611691c438467` 命中A0M8/A0MA；新 `39e257c161aeca788cd061fd96c94c43ed77d54b76945899571bbb2e5ccbaa9f` 不命中；旧函数只改声明名后也不命中。两图IG=(基础敏捷+IF)×150×KL+100、IH=(基础智力+IF)×240×KM+200与IF记录基础力量仍在；完整运行公式包含概率/位置/次数上下文，不能只凭这三行声明全部运行行为不变。

第一次直接对MPQ字节decode时CRLF整函数hash不同；生产Path.read_text执行通用换行转换，因此本轮按LF重验与上轮hash完全一致。报告只把LF hash当解析gate指纹，原始JASS字节SHA另存JSON，不混用。

静态rawcode表、PET_SPECS、native defaults属于不同风险类别。合法manifest/module/archive/source hash是完整性控制，必须保留。规则注册建议：ruleId、ruleVersion、fieldScope、selector、sourceProof、requiredTokens/AST、coverageOnFailure、fixtureRefs，避免含义分散且版本号不变。

## 7. Manual-confirmation model

A06W：source/hash/版本和脚本指纹保护安全，失配时不继承人工0；没有发现A06W missing→0规则。群攻：旧审核mapSHA或同scriptFingerprint可采用当图object参数，但不是跨版本游戏运行验证。配置按钮REVIEWED_CONFIGURATION_SKILLS按tower/skill对+mechanism_role设置不适用，不能证明任意未来同rawcode角色一致。

更危险的是monster MANUAL_CAPTURE_CONFIRMATIONS、MANUAL_BASIC_ATTACK_CONFIRMATIONS没有map/source/implementation约束。读取确认表本身不会改变compare；但生成snapshot时历史结论注入并覆盖当前推导，后者属于真实的潜在跨版本污染。本轮even有效ground链构造已证实覆盖。V9.0.2实际是否改了对应怪物攻击链，本轮未断言。

建议DecisionEvidence独立模型：decisionId/version、sourceSha、engine/data依赖SHA、entity/form/skill/mechanic/field、implementationFamily+fingerprint算法版本、断言内容、proof、reviewer/time、scope、state(valid/stale/pending/rejected)。精确source默认最安全；只有经过语义等价证明且所有相关执行依赖闭环的同family才迁移。整个文件/函数hash太宽导致过度失效；仅单技能某几行指纹太窄又可能漏helper/依赖变化，不能任一单独作为万能真值。

新实现变化：保留历史确认作为旧源证据，新增pending“历史已确认，新源待复核”，不把它重新写入actual value。mapVersion只帮助定位审核，不代替原源证据。

## 8. Missing/unknown semantic model

现状有三条不同口径：Primary hasUnresolvedData识别特定中文文案并把unknown→known设data_supplement；CommonFact status仅confirmed/inferred/conflicting/unresolved/unsupported；GraphBuilder add_fact跳过null/空串/[]/{}，而RAW normalized-artifact叶子用sentinel保留空值。0正确保留，但缺失/空容器在canonical不够表达。status_for没有把所有“未解析”或英文unsupported映为未知；字段value相同忽略status变化。

建议字段为TaggedFact {state, value?, evidence, applicability, coverage, origin}：

| 输入/状态 | 严格含义 | 允许行为 |
| --- | --- | --- |
| 0 | 真实数值，必须有来源或可证明原生default | 不能用空/unknown替代 |
| missing | 没有源事实（经过源存在性检查） | 缺失原因unknown时不得确认添加/删除 |
| unresolved | 有关联源但不足以解释 | needs_review，保留原表达式/证据 |
| unsupported | parser不能解释该类事实 | coverage regression/coverage gap |
| not_applicable | 字段对实体无意义，有机制/类型证据 | 非0、非missing、非unresolved |
| null / undefined | null是显式空；undefined是传输/字段不存在 | 序列化保留状态，不直接游戏变化 |
| [] / "" | 已知空集合/空字符串，或提取失败须分别标状态 | 不可全部省略或全部视missing |
| unknown / not extracted | 旧文案迁移为带reason的unresolved或unsupported | 不可作为confirmed gameplay value |

old source也有20、old snapshot缺20：PARSER_CORRECTION/data_supplement，不是地图新增；old source明确无该事实/new source明确有：GAMEPLAY_ADDITION。两类必须依赖双边source-presence proof；仅snapshot rows无能力判断。old=0/new missing：preserve0，loss of knowledge，不是0→null gameplay removal。

## 9. Raw/Canonical/Semantic/Presentation boundaries

推荐单向边界：RAW（原图成员/对象原值/JASS AST与定位）→CANONICAL（稳定entity/form/skill/level/condition事实、TaggedFact）→SEMANTIC（对玩家有意义且证据闭环的机制事件）→PRESENTATION（中文文本、等级聚合、UI行）。所有派生字段带parentFactIds、derivationRule/version、sourceEvidenceIds；禁止Presentation回写Semantic。

Cool1/Cool2/Cool3分别三个canonical等级事实；“等级1–3由1秒→5秒”只是一条presentation aggregate。A9IS是切换技能；A9IF冷却6.5未变。missile→msplash是该形态的引擎证据；single→splash是映射解释，parent指向同一weapon fact；hID1与hID5各独立一个form-specific机制，不互相合并。

A0WJ公式description/effect/actual/comparison/relation不能用文本相等代替来源等价；按共同mechanicId汇组展示且保留每个原始字段。不同trigger/target/condition/rank必须独立。RAW除了现有normalized runtime leaves，还需要真实原始成员hash及未解释区域coverage；源变而canonical无变化时明确coverage检查结果，不能默认为无玩法变化。

Ice Breath独立记录sourceDescriptionChange.kind=DESCRIPTION_SCOPE_CHANGED与runtimeAssessment=RUNTIME_SEMANTICS_UNKNOWN，支持same numeric20但textual scope移动，禁止输出“新增20%”。

## 10. Formula classification safety

当前方向函数只看numericTokens、numericSkeleton和中文字段preference；没有AST/分母/指数/变量domain。未知表达式变化给neutral；assessment不认识unsupported词可能仍confirmed_change。neutral代表已知但没有统一有利方向，不能用来表示未知道底是什么。

| 公理 | 期望 | 当前 | 通过 |
| --- | --- | --- | --- |
| damageUp 100→120 | buff | buff ['提升 20（20%）'] | True |
| damageDown 120→100 | nerf | nerf ['降低 20（16.7%）'] | True |
| cooldown 5→6 | nerf | nerf ['延长 1（20%）'] | True |
| interval 1.0→1.2 | nerf | nerf ['延长 0.2（20%）'] | True |
| armorReduction 20%→30% | buff | buff ['增加 10 个百分点'] | True |
| division x/2→x/3 | nerf | buff ['提升 1（50%）'] | False |
| unknownFormula unknownExpressionA→unknownExpressionB | needs_review | neutral [] | False |

推荐安全策略：scalar字段使用显式fieldSemantic（damageToEnemy、cooldown、attackInterval、enemyArmorReduction等）及单位；公式解析AST→绑定变量语义/合法域→证明等价或差值符号→direction。x/2→x/3只在x≥0时弱下降、x>0时严格下降；为0时无实伤差。条件分支、随机分布、非单调/域未知均needs_review。数值采样只能帮助诊断，不能代替证明；公式变更可confirmed_source_change而runtime_direction unknown。

armorReduction20→30的buff只在确认为减少敌方护甲的正比例字段时成立；持续时间、概率和范围也不天然总是越大越好。新增测试要用英文stable fieldSemantic，不以显示中文字段名含“护甲”推断。

## 11. Mechanic identity design

MechanicIdentity=(source-stable entityKey, form, skill, mechanicKind, trigger, targetDomain, condition/qualifier, variant)。FactIdentity=(MechanicIdentity, level, engineField/fieldSemantic, unit, branchPath)。PresentationIdentity=(semanticEventId, projectionType, displayRuleVersion)，不能制造新的gameplay identity。

form/level/trigger/condition不能仅由显示文字猜测；rawcode可作为当图定位，但未来rawcode替换必须由独立源码映射证明，否则identity uncertain，不能按中文名称强行续接。选择器/AST路径同时保留作为证据，不作为唯一长期identity。手工确认与来源定位另有证据identity。

现有PlayerFieldIdentity只有entityId/skillId(s)/fieldId/sources，分类塔有entityId/fieldId，monster主要display key/field。新增运输契约测试必须覆盖worker postMessage→preload IPC→renderer；enumerable:false目前丢失，JSON gold/report同样遗漏。改为可序列化版本化payload后，旧读取器需兼容，这项不是单靠direct service测试可验收。

## 12. Semantic count redesign

当前semanticChanges是non-RAW/non-artifact fact changes.length，并不排除technical，也没有机制lineage；rawChangeCount是normalized-derived-artifact叶子，当前UI totalChangeCount是各primary行+supplement，不是玩法机制数。它们不能直接相加或称为唯一游戏改动。

建议并行保留旧指标legacySemanticChanges（gold保持726且不硬编码）与新度量：

| 指标 | 计数单位 | 排除/补充 |
| --- | --- | --- |
| rawChangeCount | 原图引擎字段/脚本证据事件 | provenance可另记；现有runtimeRaw计数须标口径 |
| canonicalFactChangeCount | FactIdentity的typed状态/值变化 | 聚合projection不计新增fact |
| gameplayMechanicChangeCount | 证据闭环MechanicIdentity的语义事件 | 不同form/level/trigger规则明确；含3等级各变化时不能3+aggregate |
| presentationRowCount | 实际UI输出行 | 可1行聚合3事实，不能当3+1 gameplay |
| supplementCount | parser correction/资料补齐事件 | 来源两侧证据闭环；不计buff/nerf |
| uncertainCount | 待复核canonical/机制事件（固定定义） | 不按多个presentation重复累计 |
| provenanceChangeCount | source位置/变量/layout/evidence变动 | 保留原始证据，不进入玩法数 |

new semantic即证据闭环玩家机制事件；source-description-scope-change且runtime unknown单独sourceSemantic/uncertain类，不硬算runtime玩法变化。每个summary应给指标定义/version并可反算到event IDs。不能为了凑726而保留重复或删真变化；新的计数口径若改变，应另行审核映射ledger，旧Known-Good事实内容保持。

## 13. Coverage regression behavior

Mammoth本轮源检查：旧完整输出A0M8/A0MA、新输出{}，源码公式仍可读；humanize把未知array替换玩家系数后更低粒度。当前Primary中文玩家系数被needs_review挡住，不能声称它已经被确认成伤害下降；Common Fact仍将值差异放modified/uncertain并纳入semanticChanges，没有显式coverage-regression事件。confirmed20→unsupported20值相同时甚至没有事件。

应新增ComparisonKnowledgeEvent(type=PARSER_COVERAGE_REGRESSION, oldCoverage=interpreted, newCoverage=unsupported/unresolved, ruleId, sourceRegions, retainedOldEvidence, currentRawEvidence, direction=unknown)。它是解释能力变化，不是作者游戏修改；禁止完整公式和fragment正常计算magnitude。源改变和coverage改变可同时存在，分别记录，不简单取消所有来源变化。

失败fallback清单：humanize_formula未知array玩家系数、未知函数“实际计算规则需要进一步确认”；clean_player_text泛ASCII删除；status_for漏认文本；GraphBuilder省略空值；_activated_attack_form空interval按0无效（引擎缺省是否可证明须保留证据）；native/alias defaults应验证继承关系和引擎版本。不是所有fallback都错误，问题在证据不足时是否被当confirmed canonical。

## 14. Current confirmed bugs

9类RCA逐项独立核验如下，不复述上轮计数冒充本轮实测：

| RCA | 本轮证据 | 结论/限制 |
| --- | --- | --- |
| 01 | 本轮分类器实测FAIL，原图A0WJ /2→/3重新读取确认 | 确认方向错误；不是新版parser混用 |
| 02 | 当前dedupe源码+三投影构造返回3 | 同机制需要lineage；上一轮最新图3行数未重新跑整pair |
| 03 | 原图A9IS Cool1/2/3读取1→5；构造3等级+聚合计4 | 源事实3，聚合非第4个；纠正名字：A9IS为切换成长技能，不是A9IF本体冷却 |
| 04 | 两图weapTp1 hID1/hID5读取missile→msplash；构造raw+semantic计2 | 每form一mechanic，两form保留；引擎字段父子尚缺 |
| 05 | 真实源两函数hash复核，与旧报告一致；基础IG/IH/IF公式仍在 | 旧完整输出2、新0；仅重命名旧函数也0；LF换行规范化与生产read_text一致 |
| 06 | 实际skill_source_decisions版本/hash/指纹条件复核 | A06W fail-closed安全，new unresolved不是0；本轮未重跑新图A06W整个派生模块 |
| 07 | 直接调用现有read_map_info读取原图，旧<E/newDE/版本空 | W3I版本25实际offset12含V901/V902；不采用文件名推版本 |
| 08 | Common Fact构造同公式仅sourceLine变化→semantic1；adapter稍后局部规范化 | 93/24是上一轮隔离报告数，TEMP已退休，本轮不冒充重新计算24条 |
| 09 | 当前buildTowerComparisonReport构造CD12→CD14输出等值confirmed行 | 已独立复现，无需UI或改DB |

本轮新发现还包括P0固定公式marker、P0无源约束monster人工覆盖、P1状态-only丢失、P1worker identity丢失、P2构建name顺序依赖。最新V901/V902 whole comparison没有重新生成；该候选不在正式DB，上轮受管TEMP已经清除。本轮从原地图验证关键源字段及实际函数，并用最小真实服务/合成图证明机制。这样能重新核查架构，不能声称重新逐条核算所有93或24。

分级清单（计问题族，不把Giant三行算三个Bug；明确区分已运行反例、真实源码错误、模型风险）：

| ID | 级别 | 验证性质 | 问题 | 证据位置 |
| --- | --- | --- | --- | --- |
| P0-01 | P0 | confirmed_contract_failure | 稀疏全局 marker 命中后输出未经闭环的整套固定公式 | tools/verified_tower_damage_text.py:10-39,85-145；tools/build_player_tower_modules.py:3045-3059 |
| P0-02 | P0 | confirmed_contract_failure | 怪物人工确认只绑定 rawcode，压过当前地图推导 | tools/build_monster_repository.py:28-38,1658-1685,1841-1891 |
| P0-03 | P0 | structural_risk_with_contract_evidence | 完整度只覆盖已提取工件，地图未提取变化可完全漏报 | tools/build_common_fact_layer.py:313-354,647,1021,1449,1574；tools/analyze_w3x.py:779-791 |
| P1-01 | P1 | confirmed | 公式分母方向判反 | src/modules/comparison/utils/change-magnitude.ts:12-139 |
| P1-02 | P1 | confirmed_contract_failure | 机制投影、等级聚合和引擎映射重复计数 | src/modules/comparison/utils/comparison-change-deduplication.ts:8-49；tools/build_common_fact_layer.py:809-854；src/modules/comparison/services/common-fact-comparison-service.ts:338-403 |
| P1-03 | P1 | confirmed | 解析覆盖退化没有专用事件，值相同时退化完全漏报 | tools/mammoth_damage_text.py:8-20；src/modules/comparison/services/common-fact-comparison-service.ts:71-77,208-235,313-320 |
| P1-04 | P1 | confirmed_contract_failure | 缺失、空容器、未知文案混用，补录与真新增不能由源证据区分 | tools/build_common_fact_layer.py:239-250,510-512；src/modules/comparison/utils/change-assessment.ts:3-14；src/shared/types/common-fact-layer.ts:1-6 |
| P1-05 | P1 | structural_risk_with_contract_evidence | 快照新鲜度身份不完整 | tools/parse_registered_map.py:901-919；src/modules/comparison/services/comparison-service.ts:345-347,438-446；src/modules/maps/utils/parser-compatibility.ts:4-8 |
| P1-06 | P1 | confirmed_contract_failure | 稳定 identity 在真实线程传输契约中丢失 | src/modules/comparison/services/tower-comparison-service.ts:129-135；src/modules/comparison/services/classified-tower-comparison-service.ts:33-39；src/electron/comparison-worker.ts:41 |
| P1-07 | P1 | confirmed_source_reproduction | W3I 元数据起始偏移错误 | tools/import_map_version.py:134-181；tools/parse_registered_map.py:1066-1080,1124 |
| P1-08 | P1 | model_gap | 说明作用范围变化与运行时未知缺少双轴状态 | src/modules/comparison/types/comparison.ts:8-34；src/shared/types/common-fact-layer.ts:1-6 |
| P2-01 | P2 | confirmed_contract_failure_prior_pair_count_not_rerun | 来源漂移及 technical 字段污染 semanticChanges | src/modules/comparison/services/common-fact-comparison-service.ts:338-346,403；src/modules/comparison/services/common-fact-domain-adapter.ts:230-249,613-618 |
| P2-02 | P2 | confirmed_contract_failure | 清洗吞真实业务token，生成相等展示伪行 | src/modules/comparison/services/tower-comparison-service.ts:308-329,522-544；tools/build_player_tower_modules.py:165-217 |
| P2-03 | P2 | confirmed_real_artifact_order_failure | canonical 名称选择依赖领域装载顺序 | tools/build_common_fact_layer.py:450-469 |
| P3-01 | P3 | test_design_gap | 现有 Gate 证明一致性，未证明原图业务真值 | scripts/analysis/comparison-final-accuracy-gate.ts:137-263；docs/comparison-final-accuracy-gate.md |
| P3-02 | P3 | maintainability_risk | 规则分散、显式语义版本与证明范围欠缺 | tools/verified_tower_damage_text.py；tools/skill_source_decisions.py；tools/build_monster_repository.py；tools/build_pet_repository.py |

P0-03是有已运行遗漏反例支持的结构风险，非宣称当前所有版本已有多少漏报；P0-01/P0-02是函数契约反例，不能误写成已经证明最新游戏运行结果错误。详证保存在JSON findings及diagnostics。

## 15. Current structural risks

最危险三项：

1. **已提取工件闭环冒充原图完整闭环**：未识别的JASS/helper/实体事实不进入coverage分母，complete也可能漏真变化。
2. **人工/审核解释混入source事实且适用范围不统一**：A06W有指纹保护，怪物表仅rawcode；固定formula文案又不验证全部数字与条件。
3. **缺少typed knowledge、公式证明和lineage**：missing/parse loss、方向、投影与原始语义数被同一字符串通道处理，内部对称仍可自信错误。

Snapshot freshness、身份运输和canonical首写name将上述风险放大。Known-Good447历史通过不是任意未来地图真值证明；62本轮专项通过也不消除新公理失败。原图SHA匹配只证明绑定对了源，不证明全部值从源正确导出。

## 16. Future-map robustness risks

**Future Unknown Map Robustness：LOW；Comparison Reliability：LOW。** 支持已知scalar/domain不等于任意编译输出可正确解释。

| 作者改动 | 当前风险 | 未来契约 |
| --- | --- | --- |
| 函数/局部变量改名 | mammoth SHA、BbV/BUw/Jv/Ju/Gq等门槛失败；来源noise | AST alpha-normalize保留系统函数/变量类型/数据依赖；不证明时unsupported |
| 函数重排/脚本位置 | SHA和provenance漂移；固定marker偶合 | raw保留、canonical排位置noise，selector可追溯 |
| 拆分/合并/helper | 局部regex和函数窗口缺调用依赖 | 有界调用图和返回值/副作用分析；未闭环coverage gap |
| 换rawcode/名字 | 静态spec/manual/binding失配或误套 | 当前源定位与稳定语义身份分离；映射未知需审核 |
| 改描述位置 | 20%仍在但语境变，不能新增/无变二选一 | source scope与runtime proof双轴 |
| 改SLK/对象表达 | 基础defaults/w3a继承可能误解释missing | 源presence/default继承/engine锁版本 |
| 修改结构/编译输出 | 函数hash或语法pattern不认；可能回退碎片 | coverage diff显性、raw source region兜底、绝不自信解释 |
| 新机制/随机池分支 | 已提取图不一定枚举新对象/条件 | unknown content registry+全源区域coverage，业务不支持明确报告 |

稳健性的目标不是“任何未来地图自动给buff/nerf”；是已证明才给结论，未知和覆盖下降真实可见。避免把误解释比unsupported更完整地呈现。

## 17. Contract test plan

已实际运行：fresh/sequence/cache/source读取纯度诊断、两图各两次canonical建图、V901反转领域建图、direct原图W3I/JASS/SLK/TXT读取、函数重命名、公理调用当前分类器/Common Fact/Tower service、structuredClone传输、rawcode人工覆盖。另执行6组现有Vitest文件 **62/62 PASS**，不是完整447测试重跑。

公理验收矩阵：

| 契约 | 实测 | 下一阶段验收 |
| --- | --- | --- |
| damage100→120 /120→100 | buff/nerf PASS | typed enemy-damage，两方向old/new逆转 |
| cooldown5→6 /interval1→1.2 | nerf PASS | scalar单位与未知状态不可混 |
| 敌方armorReduction20→30 | 中文heuristic buff，条件样例PASS | fieldSemantic+actor/target证明 |
| x/2→x/3 | buff50% FAIL | AST证明后nerf33.3%，域未知needs_review |
| unknownExpressionA→B | neutral但assessment confirmed FAIL | source changed + runtime direction unknown/needs_review |
| missing→20，old source也有20 | Primary supplement；CF added confirmed，无source判别 | PARSER_CORRECTION；原源presence proof |
| missing→20，old source无20 | 和上一例同snapshot输出，无法区分 | 双图源闭环后GAMEPLAY_ADDITION |
| missile→msplash+single→splash | CF semantic2 FAIL | 每form 1mechanic+raw证据 |
| Cool1–3+aggregate | CF semantic4 FAIL | 3 canonical变化，presentation可1行 |
| old0/newmissing | Primary needs_review PASS；CF removed confirmed FAIL | knowledge loss，不判0游戏删除 |
| complete formula→unsupported | 仅modified uncertain，无专用事件FAIL | coverage regression，禁止正常公式比幅度 |
| confirmed20→unsupported20 | 0条事件 FAIL | 值相同也发knowledge/coverage事件 |
| sourceLine变化同公式 | semantic1 FAIL | provenance1 semantic0 |
| CD12→14展示 | 等文本confirmed modified FAIL | 保留数值或源变化链接；no-op展示保护 |
| identity worker transport | structuredClone丢identity FAIL | 后台真实worker→renderer字段完整 |
| 同源不同领域装载顺序 | 一个A0A9 entity name不同 FAIL | canonical字节/结构等价，展示首名不能改身份 |
| 稀疏marker/已知rawcode新执行链 | 输出未经证明公式/人工覆盖 FAIL | 缺proof只能unsupported，stale人工待重新确认 |

这些是诊断式公理检查：FAIL按产品期望对照当前实际输出，不伪装成新的正式测试已PASS。未来落为持久独立fixtures，原始source存在性、引擎defaults、公式变量域、角色/触发/target/form/level同样构造，不能只靠历史导出expected。JSON保留临时诊断源码与结果以复现，正式src/tests未添加改动。

## 18. Migration plan

分阶段、双轨、可回滚：先冻结当前source和Known-Good事实集合；新identity/schema/type/lineage以旁路schemaV2实验输出，legacy仍可读；当前正式DB不批量更新。手工决策从actual source值中分离overlay并保留原报告证据；UNKNOWN/unsupported迁移从原源规则和现有review标记判定，不能对所有旧中文字符串自动确认。

旧parser51/52资料缺全identity标legacy_unverified；只重解释当前参与版本失效侧。规则升级优先受管TEMP，从原源重新提取并对照，列 source change / parser correction / coverage change / manual decision / presentation drift 的迁移ledger。不要用新图结果反填旧图，不因为旧snapshot缺值就声明作者新增。

四层lineage成熟后再新增mechanic计数；保留legacyMetric并将口径变更逐条说明。人工审核后才能采用新gold及发布工件；本轮不触发迁移、不写正式数据库、不改旧Known-Good文件。实验规则任何P0不允许自动发布。

## 19. Regression plan

本轮已重新调用V8.8.2→V9.0.1，legacy semanticChanges=726；完整输出在同固定输入的重复、缓存和干扰读取后相同。此前17/17 adjacent、2/2 cross、forward/reverse不对称0、identity缺失0、447历史测试只引用现存报告，不冒称本轮重新运行所有这些。

下一阶段每次真实补丁前后运行：17个adjacent正反向、至少2cross正反向、Known-Good字段身份/old/new/certainty/classification事件集合逐项差分、legacy726、worker transport、mechanic/projection重复、缺失identity、数据supplement原源验证、representation/provenance-only噪音、公式域与未知状态、coverage退化、DB/sourceSHA。符号逆转不替代真实公式方向公理；列表顺序及序列化契约也单独测试。

V901→V902登记为gold candidate（现阶段未进入正式DB）：A0WJ伤害/2→/3、A9IS Cool1–3、hID1/hID5 weapon、Ghost/Giant间隔、CorrosionRain cooldown等采用原源证据；IceBreath runtime scope及A06W成本仍待复核；Mammoth是解释覆盖下降候选而非已证实玩法下降。新增gold只收已闭环事实，绝不把当前UI整页结果复制为expected。

新mechanic计数不要求等于legacy726；必须建立审核映射，不能为不变总数硬保重复或隐藏真变。受影响真实事实应逐项人工验收，已知良好未受影响事实必须精确保持。

## 20. Recommended fix order

**第一阶段建议：止住自信误判，并补齐可观察性和契约；先不大拆parser。**

1. 将本轮失败公理固定成独立source-backed tests；增加真正worker传输验收与静态规则proof测试。
2. Formula direction fail-closed：无AST/变量语义证明复杂表达式不出buff/nerf；unknown direction与neutral分开。覆盖退化、状态变化、source correction独立knowledge事件。
3. 限定monster人工确认到source/implementation证据；失配只pending，保留旧上下文；固定公式marker未闭环不得输出confirmed完整文案。
4. identity可序列化，补足cache身份；修W3I结构解析与版本字段状态，减少错误身份被ready接受。
5. Canonical规范化与lineage小范围落在A9IS等级、IceDragon形态、Giant投影；旧计数保留，新计数旁路，不按数值骨架合并不同机制。provenance-only与等文本伪行留raw evidence、退出玩法统计。
6. 第二阶段才做更深parser AST/依赖图、全原始区域coverage、规则注册及未知地图鲁棒性；受管TEMP验证后按审批发布。

预计风险MEDIUM到HIGH：第一阶段fail-closed会增加needs_review，人工范围收紧会使旧确认变pending；lineage/计数口径及native默认影响大量历史事实，不可一锅修。优先新增独立事件与旁路指标，保持可读兼容和正式数据不变。仅减少审核数/追平726不是成功标准。

本轮边界：无实验性业务补丁，未修改src/scripts/tools/config/package文件；仅两份本报告+本轮受管TEMP/生命周期记录，未build、未完整测试、未完整解析、未UI操作、未发布、未commit/push。正式DB与两图源SHA前后相同；已有工作区修改及未跟踪资料原样保留。临时脚本/SLK副本/结果在报告保存后仅通过生命周期结束本轮TEMP，未治理或删除历史.packaging。

待用户审核本报告后再实施。

### 完整性记录

| 项 | 结果 |
| --- | --- |
| 正式DB SHA | 4805e77a7aff86e462dfbafff96bffcbbcea8ece626b6530f16218fd0443d08a |
| 受保护tracked代码/配置文件 | 573份，变化0 |
| 源W3X SHA | 两张前后一致，见JSON |
| 本轮Vitest | 62/62 PASS；6个文件 |
| 本轮业务改动 | 0 |
| 本轮隔离TEMP | comparison-system-audit-v2-20261001；已成功退役，removed=true |
| Git | main；原有dirty保留，无commit/push |

最终检查：生命周期仅结束 `comparison-system-audit-v2-20261001`，TEMP已不存在；DB SHA仍一致；本轮新Git条目仅两份报告。原有tracked修改与未跟踪资料保留，未实施任何修复。
