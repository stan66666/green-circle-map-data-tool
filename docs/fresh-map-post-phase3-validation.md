# Post-Phase-3 Fresh Map Blind Validation

**FRESH MAP VALIDATION = FAIL**

日期：2026-10-03（Asia/Shanghai）。此次执行已结束。外层解析、双向比较、缓存、Worker、回归均完成，但来源处理仍有明确失败记录，并发现玩法分类疑似假阳性，因此不能签发 PASS。

本轮没有修改 Parser／Comparison 源码、历史 Gold 或正式数据，没有登记版本、commit、push 或制作分享包。

## 1. 样本定位与授权范围

最初按附件限定搜索工作区，发现 19 个文件、18 个不同 SHA，全部已登记；其中 maps_inbox 的 V8.7.1 是历史重复副本。随后用户明确指定“魔兽争霸3一个叫YY的文件夹里，看日期”，搜索范围才扩大到 YY/maps。原工作区“缺少新图”的中间记录保留，它不是最终结论。

按日期排出的前两张，均由原图 W3I／WTS 核实内部版本及作者信息（@徐六月）；文件名、版本号和修改时间仅用于定位，没有用于推断玩法。

| 项目 | previous latest | fresh latest |
|---|---|---|
| 文件 | qcloud_20197228.w3x | qcloud_20197259.w3x |
| 位置 | 用户指定 YY/maps/download | 用户指定 YY/maps/download |
| 内部版本 | V9.0.2 | V9.0.3 |
| 内部标题 | 绿色循环圈外传V9.0.2 | 绿色循环圈外传V9.0.3 |
| 修改时间（+08:00） | 2026-10-01 14:04:06 | 2026-10-01 23:01:04 |
| 字节数 | 2,144,798 | 2,144,946 |
| SHA-256 | `5f05d0a0ba3c20e730e9b0a0b5c09a580da0447941a7cb8c602c91d9086a0417` | `a08f17b630867d635ed382401246c9640b7fffa8dc43d107777096cfbcf26182` |

两张 SHA 不同，内部版本不同，不是同字节副本。V9.0.2 恰好对应已有 candidate SHA；V9.0.3 未登记，作为本次 fresh 样本。相邻的 158 MB 其他地图没有作为绿色循环圈样本。没有根据公告或用户预期修正结果。

V9.0.2／V9.0.1 工件由最终 checkpoint CAS 按逐文件 SHA 校验恢复到隔离工作区；V9.0.3 只复制原图到隔离 source 后完整解析一次。V9.0.1 用于既有 candidate 回归，不参与 fresh 配对。没有正式历史批量重解析。

## 2. Snapshot／来源身份

两张隔离快照的完整 Snapshot Identity 均匹配当前规则，sourceSha256 分别为上表 SHA；snapshotId 分别为 `map:<sourceSha256>`。没有把旧工件重新贴成新 Parser 身份。

| 身份项 | 当前值（两张一致） |
|---|---|
| Parser version / config version | 52 / 4 |
| Parser Build SHA | `e2d855971243f77dfb6b8fe1c07f888e2686841c75fdb9eec9f670dbcdcad6d6` |
| Fact Schema SHA | `859ce3e5d51a1ec3fffe0750d8e66402bed686f38c00d85be6f2358729d26368` |
| Adapter SHA | `64e957d5a16d4d49cb03bac509503e66f2b3c18df192d8a93329f621df0fdf74` |
| Mechanic Rule | `mechanic-rule:770ffeaf66c10356f256480a53b07cdd6f0db2d47ca56380ddf94c1315181fd4` |

其余 config、decision、defaults 身份字段及完整 source evidence identity 保存在本地 `current-parser-rules.json`、`selection.json`、账本与来源证明中。

| 原始 JASS 解包字节 SHA | 值 |
|---|---|
| V9.0.2 war3map.j | `45da7e3836e9d07a494dee60aaa753b0be2a70497ae98356e83e9f7c714bdd30` |
| V9.0.3 war3map.j | `644680caccd3fdbbe0190f15f0f16f8e8f84ae6621287a34afd01c34d17f98e9` |

这些是持久解包字节的 SHA，不是清洗后文本 SHA。来源字节范围、文件 SHA、证据关联、处理尝试的终止状态均实测校验；派生文本未替代原字节。

## 3. Comparison 的原样计数

| 通道 | V9.0.2 → V9.0.3 | 审核含义 |
|---|---:|---|
| 程序 gameplaySemanticChanges | 21 | 不是本次人工证实的 21 项玩家效果变化 |
| projection / provenance / knowledge（Phase 1） | 0 / 0 / 1 | knowledge 为未解释原始来源变化；不混入 gameplay |
| Mechanic change | 23 | 双侧静态关系差异，玩家效果与方向仍未知 |
| Mechanic knowledge gain / coverage regression | 862 / 862 | 新解释／旧关系不再匹配，不直接解释为作者新增／删除玩法 |
| Mechanic identity ambiguous / provenance | 471 / 0 | 保留未决身份与技术来源变化 |
| NEWLY_DISCOVERED_GAMEPLAY_CHANGE | 0 | 静态机制没有双侧玩家效果认证；没有修改 Gold |
| 页面塔改动 | 1 | 天神塔“雷霆一击”攻击类型代号变化，疑似假阳性 |

| Unknown 通道 | 数量 |
|---|---:|
| unknown_mechanic_added | 1 |
| unknown_mechanic_change | 4497 |
| coverage_regression | 0 |
| knowledge_gain | 0 |
| source_unavailable | 36 |
| provenance_change | 1641 |
| technical_change | 96 |
| identity_ambiguous | 604 |

Unknown 事件全部保留 `gameplayDirection=unknown`、`gameplayEffectConfirmed=false`。静态 Mechanic 事件也未认证玩家效果，方向全部 unknown；它们不改变 Phase 1 玩法统计。

## 4. 21 项疑似玩法假阳性及来源证明

逐项完整深比较：20 项差异只位于复合证据对象中的 `rawCenter`／`rawFormula`（脚本变量引用）；另 1 项为攻击类型变量 `bl → bb`，中文类型标签相同。其他已经投影的数值、范围、伤害说明、概率和技能池内容没有在这 21 项里形成独立变化证据。此结论只约束这 21 项候选，不证明全地图玩法不变。

例一：`captureRules.beastmaster.scriptDamageByAbility.A0U7` 的中心引用 `Tz → T0`；两张 BQB 原始脚本均有对应 `GetUnitLoc(GetSpellTargetUnit())`／`GetSpellTargetLoc()` 赋值，伤害公式、范围和延迟没有改变。仅此不能认证玩家效果变化，也不能认证整个全局绑定完全等价。

例二：`skill:n00W:A06W`（天神塔／雷霆一击）被标记 `confirmed_change`。原始 JASS 两张同一 A06W 分支（24224 起）均 `GetRandomInt(1,4)`，四支仍赋 `ATTACK_TYPE_MELEE / PIERCE / MAGIC / CHAOS`，赋值变量由 bl 改为 bb。页面却把 `bl；(混乱伤害) → bb；(混乱伤害)` 当作攻击类型变化。没有新的攻击类型数值证明；本项需要修正分类的后续审核，不能按现有标签当真。

每项原始 old/new 值、全部差异位置、来源 SHA／evidenceId／字节引用、原脚本函数与行上下文已保存于 `gameplay-review-proofs.json`；报告和 Gold 都没有删掉这 21 项。没有通过简单删 raw 字段来声称修复，也没有执行全局变量等价或运行模拟。

| factId | 字段／对象 | 盲审状态 |
|---|---|---|
| `fact:0d35048a54e2824b82c580ba` | monster repository / captureRules.beastmaster.scriptDamageByAbility.A0U7 | SUSPECTED_FALSE_POSITIVE；方向 unknown |
| `fact:10f606992a6510e9b46369cb` | monster repository / captureRules.fumo.scriptDamageByAbility.A0ML | SUSPECTED_FALSE_POSITIVE；方向 unknown |
| `fact:17a853328fec31d022091e0e` | monster repository / captureRules.beastmaster.scriptDamageByAbility.A0MW | SUSPECTED_FALSE_POSITIVE；方向 unknown |
| `fact:1909e4a15c95a6848e0d9f21` | monster repository / captureRules.beastmaster.randomSkillPool | SUSPECTED_FALSE_POSITIVE；方向 unknown |
| `fact:19aa565bee184c870c703783` | monster repository / captureRules.beastmaster.scriptDamageByAbility.A0MK | SUSPECTED_FALSE_POSITIVE；方向 unknown |
| `fact:4433e29f8f16e9ab622d4f0b` | 雷霆一击 / skill.comparison.attack_type | SUSPECTED_FALSE_POSITIVE；方向 unknown |
| `fact:477ecf9ffaf8552107636728` | monster repository / captureRules.fumo.randomSkillPool | SUSPECTED_FALSE_POSITIVE；方向 unknown |
| `fact:4c769a8fbeaebc547d3f0a43` | 船长 -> 雷霆一击 / ability.monster.scriptDamageEffects | SUSPECTED_FALSE_POSITIVE；方向 unknown |
| `fact:82ccc6471d9060097e766953` | monster repository / captureRules.fumo.scriptDamageByAbility.A0U7 | SUSPECTED_FALSE_POSITIVE；方向 unknown |
| `fact:8af261d41fa78aee1f41259f` | 船长 -> 雷霆一击 / ability.monster.scriptDamageEffects | SUSPECTED_FALSE_POSITIVE；方向 unknown |
| `fact:a0fd7a3f9963b7ea3ed58c09` | monster repository / captureRules.fumo.scriptDamageByAbility.A0MM | SUSPECTED_FALSE_POSITIVE；方向 unknown |
| `fact:a235bd78f6341e5497fc211e` | monster repository / captureRules.fumo.additionalRandomSkillRolls | SUSPECTED_FALSE_POSITIVE；方向 unknown |
| `fact:aab55f7928393212271dc022` | monster repository / captureRules.beastmaster.scriptDamageByAbility.A0JN | SUSPECTED_FALSE_POSITIVE；方向 unknown |
| `fact:b96c9d9e45e9c2d76a7efcfb` | monster repository / captureRules.beastmaster.scriptDamageByAbility.A0MM | SUSPECTED_FALSE_POSITIVE；方向 unknown |
| `fact:ca266d76a69527abb9f941d5` | monster repository / captureRules.beastmaster.scriptDamageByAbility.A0ML | SUSPECTED_FALSE_POSITIVE；方向 unknown |
| `fact:d4b2d6711be9a9464b83c134` | monster repository / captureRules.fumo.scriptDamageByAbility.A0R7 | SUSPECTED_FALSE_POSITIVE；方向 unknown |
| `fact:d88614b50055e451525ba263` | monster repository / captureRules.fumo.scriptDamageByAbility.A0MW | SUSPECTED_FALSE_POSITIVE；方向 unknown |
| `fact:d909696cc539256668b0c4ad` | monster repository / captureRules.beastmaster.additionalRandomSkillRolls | SUSPECTED_FALSE_POSITIVE；方向 unknown |
| `fact:e0dda2a02776f6163a4f96b4` | monster repository / captureRules.fumo.scriptDamageByAbility.A0JN | SUSPECTED_FALSE_POSITIVE；方向 unknown |
| `fact:f249297c79ee7a63bd9a9c1b` | monster repository / captureRules.fumo.scriptDamageByAbility.A0MK | SUSPECTED_FALSE_POSITIVE；方向 unknown |
| `fact:fd60a0a2de73d7d40b492c26` | monster repository / captureRules.beastmaster.scriptDamageByAbility.A0R7 | SUSPECTED_FALSE_POSITIVE；方向 unknown |

**本次人工没有认证新的 confirmed gameplay change；这不等于“地图没有玩法更新”。** 23 项 Mechanic 差异和 4,497 项 unknown_mechanic_change 仍需结合全局绑定／触发可达性审核，不在本轮强行补证。

## 5. Source／Parser／Coverage 风险

| 项目 | V9.0.2 | V9.0.3 |
|---|---:|---:|
| 来源成员（含根来源与区域） | 1,719 | 1,719 |
| read_ok | 1,683 | 1,683 |
| read_failed 成员 | 36 | 36 |
| processing parse_failed 记录 | 61 | 61 |
| processing read_failed 记录 | 36 | 37 |
| unknown facts / gaps | 6,646 / 6,646 | 6,644 / 6,644 |
| 完全解决 Unknown | 0 | 0 |
| partial_mechanic reconciliation | 439 | 439 |

36 个失败成员的 MPQ block 声明全部为 `compressed_size=0, file_size=0`，读取器报“分区表不完整”；既有图也相同。可能涉及零长度占位成员的处理边界，不能凭此认定原地图损坏，也不能在本轮擅自改成合法空／成功。另有 25 条 extract_member 失败来自相同成员重读，所以 61 条 parse_failed 不是 61 个独立丢失成员。新图额外 1 条 read_failed 是首次查找不存在的业务 manifest（cache_json），不是新损坏成员。

这是 `tools/analyze_w3x.py:202` / `:237` 所在读取边界的可复现诊断。账本合法、Raw Evidence 可恢复与可校验，均不代表全部成员成功解析。外层 completed / manifest ready 没有覆盖这些内层失败。按本次“Parser 无异常／来源无错误”的门禁，不能 PASS。

Canonical Unknown 数量没有爆炸，也没有把少 2 条 Unknown 或少 3 个静态函数直接解释为作者删除。Common Fact 没有新增 PARSER_COVERAGE_REGRESSION；Mechanic 的 862 条 coverage_regression 是旧解释关系未能继续匹配的独立通道，保留原关系／未知，不转成删除。Unknown 通道 604 条 identity_ambiguous 以及 Mechanic 身份歧义均保留候选，不是自动合并或身份塌缩证明。

## 6. Phase 3 静态机制与未知留存

| 静态结构 | previous | fresh |
|---|---:|---:|
| functions | 3790 | 3787 |
| callEdges | 116471 | 116510 |
| triggerRelations | 2636 | 2635 |
| triggerNodes | 854 | 853 |
| globals | 2181 | 2181 |
| unknownFacts | 50175 | 50217 |
| Mechanic facts | 1,541 | 1,541 |
| player effect partial / unknown | 221 / 1,320 | 221 / 1,320 |

| 领域候选（可能交叉） | previous | fresh |
|---|---:|---:|
| statuses | 83 | 83 |
| economyRules | 11 | 11 |
| items | 36 | 36 |
| globalRules | 814 | 814 |
| spawnRandomRules | 1406 | 1406 |

Function／Call／Trigger 图、Status、Economy、Item、Global Rule、Spawn／Random／Summon 已由现有静态层生成及校验；各领域不是运行效果认证。全部原 Unknown 在 reconciliation 账本中有处置记录，partial 不删除原 Unknown，resolved_to_mechanic 没有被虚增。两图完整 reconciliation / resolution 与 23 项 old/new Mechanic 证据均保存在本地。没有 JASS VM、完整 JASS 执行或游戏模拟。

## 7. 双向、缓存、Worker 与回归

| 验证 | 实测结果 |
|---|---|
| 玩法／projection 正反向值与新增删除逆关系 | PASS，symmetry differences=0；重复事件与缺身份=0 |
| Mechanic old/new、knowledge↔regression 逆关系 | PASS |
| Unknown identity dispositions 正反向 | PASS，反转后的 fact 身份配对与 tier 一致 |
| 同一服务重复 Comparison | PASS，完整报告一致 |
| 真实打包 Worker 首次传输 | PASS，完整报告一致 |
| Parser 业务 cache 命中 | PASS，cacheHit=true，没有业务重解析 |
| 缓存后新进程 Comparison／新 Worker | PASS，完整持久 JSON 逐值相同，差异=0 |
| npm run build | PASS |
| TypeScript | PASS，101 suites / 527 tests |
| Python | PASS，16 suites / 184 tests，无失败、错误或跳过 |
| Known-Good | PASS，726 |
| V9.0.1 → V9.0.2 历史 candidate | PASS，75 / 9 / 2 / 5 |

回归包含 Phase 1、Snapshot Identity、Worker、Unknown Hardening、Mechanic Comparison、coverage regression、knowledge gain、formula fail-closed、A1 账本／A2／A3 与存储生命周期。全套测试通过不能覆盖本次真实新图中暴露的复合字段与零长度成员问题。

缓存后完整 JSON 的统一 canonical SHA 为 `3c6bdbaf4f6cb28ceb34d301bf7a565871ed395d7a9d510f80478e849de4b6bd`（排序 key、UTF-8、不改变数组顺序）。第一次缓存观察器错误地把落盘 JSON 与含 undefined 属性的内存对象比较，产生假 FAIL；完整已落盘三份报告深比较为 0 差异，统一 JSON 表示后确认 PASS。原失败 receipt 保留，未重复 Parser 或 Worker。另一次观察脚本对合法未知成员 null 名称调用 lower，已仅修正观察脚本并重读证据，原日志也保留。

缓存会新增 run／更新 processing receipt，所以将包含 processing.json 的所有 sidecar 字节一并要求“不变”的粗检查为 false；它不是语义一致性判据。本次未知与 Mechanic 图 SHA 有校验，最终以完整报告、稳定身份和值一致来验证缓存，不抹去记录。

## 8. 时间与存储

| 操作 | 秒 |
|---|---:|
| 新图首次完整 Parser | 267.287 |
| 同图 cache 调用 | 9.783 |
| 首次 forward Comparison | 11.938 |
| reverse Comparison | 8.654 |
| 同服务重复 Comparison | 8.660 |
| 首次 Worker | 11.814 |
| cache 后新进程 Comparison | 11.402 |
| cache 后新 Worker | 11.646 |

新图隔离 source + artifacts 逻辑大小：534,713,097 B（509.94 MiB）。新图 Unknown 图 16,815,398 B，Mechanic 图 243,049,995 B。Node 比较／回归整个会话峰值 RSS 4,540,383,232 B（4.23 GiB），不能当成只比较新图的独立内存值；本轮未测 Python 解析峰值内存。

## 9. 正式数据保护

44 / 44 个既有受保护文件前后 SHA 不变，且与 Hardening 留存基线一致：9 个正式／备份 DB 文件、35 个历史 W3X／既有 candidate。新图原文件另行前后 SHA 校验不变。

正式 DB SHA：`4805e77a7aff86e462dfbafff96bffcbbcea8ece626b6530f16218fd0443d08a`。已有 candidate SHA 和新图 SHA 见样本表。正式登记仍为 18 个版本，V9.0.2／V9.0.3 均未登记。隔离 manifest 中的 registeredMapVersion 仅是传入版本标签，没有 DB 写入。

HEAD 仍为 `06e1b34f5f3baf473ecc3beeaf9285f375078b33`；staged 为空。本轮未修改正式源码或已存在的 dirty 文件；启动前的 version-data-integrity 两份本地审计和 review-latest-five-ui.mjs dirty 状态保持。新增公开文件仅本报告，运行脚本／大型工件仅在忽略的隔离／审计／CAS 路径。

## 10. 工件与门禁

本地 snapshot／milestone：`fresh-map-blind-validation-20261003`。由托管生命周期保存证据并清理本任务临时工作区；归档状态 succeeded 仅表示证据保存成功，不表示本次 Fresh Map Gate PASS。归档回执与最终摘要放 `.packaging/audits/fresh-map-blind-validation-20261003/`，大型工件保留于 CAS，不进入 Git。

可复核工件：selection／YY 来源清单、current-parser-rules、首次与缓存 run、source_inventory、evidence／processing_results／diagnostics、Common Fact、Unknown／Gap、Mechanic／Static Graph／Resolution、两图 reconciliation、forward／reverse／repeat／Worker／post-cache 完整报告、逐项 gameplay／Mechanic 来源证明、SHA 前后清单、全部测试及观察脚本失败日志。

| Gate 条件 | 结果 |
|---|---|
| 最新图定位与两侧原图身份 | PASS |
| 原字节留存／证据完整性 | PASS（不等于所有成员已理解） |
| Parser／来源无异常 | FAIL：36 个零长度声明成员仍被读取器判失败，内层失败未消失 |
| 双向与身份一致性 | PASS |
| 未把技术差异当 confirmed gameplay | REVIEW REQUIRED：21 项疑似假阳性，含页面可见 1 项 |
| Unknown fail-closed／回归保留／Mechanic 完整性 | PASS，已保留 862 条解释下降与歧义，未认证运行效果 |
| Cache／Worker 一致性 | PASS（完整统一 JSON） |
| 正式数据／历史 Gold | PASS |
| build／regression | PASS |

## 11. 十六项结论

1. 最新图：qcloud_20197259.w3x，内部 V9.0.3。
2. 紧邻基线：qcloud_20197228.w3x，内部 V9.0.2。
3. SHA 不同。
4. 内部版本不同。
5. 程序宣称 21 项玩法变化；本次均列疑似假阳性，未形成新的玩家效果认证，不能推断全图无更新。
6. 有 23 项静态 Mechanic change，方向未知。
7. 已证实有 provenance／technical 差异；不能证明全部差异仅为重打包或技术变化。
8. 有 Unknown change：4,497 项正文差异、1 项新增未知、604 项身份歧义；均未认证玩法。
9. Common Fact／Unknown 通道没有新增 coverage_regression；Mechanic 有 862 条解释关系下降，未声称删除。
10. 有内层来源／读取解析失败；外层解析完整结束不抵消它们。
11. 有 identity ambiguity，候选保留且正反向一致。
12. 有 21 项疑似玩法假阳性。
13. 正反向语义逆关系、Mechanic 和 Unknown 身份配对一致。
14. 首次完整解析 267.287 秒。
15. 业务 cache 9.783 秒；缓存后新进程 Comparison 11.402 秒，完整结果一致。
16. 正式数据 44 / 44 SHA 不变，新图原文件 SHA 也不变。

**最终：FRESH MAP VALIDATION = FAIL。** 另列玩法分类 REVIEW REQUIRED，不降低来源／Parser 门禁。后续需要审核复合脚本证据的玩法投影、攻击类型变量别名、零长度 MPQ 成员读取边界，以及静态关系更名后的匹配／解释下降。此次仅验证、保存证据并停止，没有自行实施修复或进入正式打包。
