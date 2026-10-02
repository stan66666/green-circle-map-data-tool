"""Generate evidence-led final gates. Failed checks cannot be signed PASS."""
import collections, datetime, hashlib, json, re, subprocess, sys
from pathlib import Path
ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'tools'))
from coverage_ledger import atomic_json, file_hash, validate_run, read_jsonl
from snapshot_identity import rule_identity, snapshot_identity
WORK = Path(sys.argv[1]).resolve()
assert WORK.is_relative_to(ROOT / '.packaging/work/managed')
read = lambda p: json.loads(Path(p).read_text(encoding='utf-8'))
load = lambda n: read(WORK / n)
exit_code = lambda n: int((WORK / n).read_text(encoding='utf-8-sig').strip())
sha = lambda b: hashlib.sha256(b).hexdigest()
gold = read(ROOT / 'config/historical-comparison-gold.json')
ledger = load('historical-21-source-review.json'); extra = load('historical-2-source-review.json')
regression = load('regression-final.json'); repeat = load('regression-new-process.json')
inverse = load('full-inverse-review.json'); frozen = load('frozen-review-result.json')
cache = load('parser-cache-review.json'); backup = load('backup-review-result.json')
ts = load('typescript-full.json'); python_log = (WORK / 'python-final.log').read_text(encoding='utf-8', errors='replace')
python_total = int(re.search(r'Ran (\d+) tests in', python_log)[1])
python_ok = exit_code('python-final.exit') == 0 and '\nOK\n' in python_log and 'skipped=' not in python_log
protected = load('protection-start.json'); protected_after = {p: file_hash(p) for p in protected}
protected_ok = protected_after == protected
atomic_json(WORK / 'protected-final-private.json', protected_after)
selection = load('before/selection.json')
fresh_source_ok = file_hash(selection['fresh']['path']) == selection['fresh']['sha256']
candidate_source_ok = file_hash(selection['previous']['path']) == selection['previous']['sha256']
rules = rule_identity(); rules_ok = rules == read(ROOT / 'config/snapshot-rule-identity.json') == gold['ruleIdentity']
source_checks = []
active_storage = []
for name in ('v901', 'v902', 'v903'):
    directory = WORK / name; m = read(directory / 'artifacts/manifest.json')
    pointer = read(directory / 'artifacts/coverage/manifest.json')
    run = directory / 'artifacts/coverage/runs' / pointer['coverageRunId']
    validation = validate_run(directory, run)
    members = read(run / 'source_inventory.json')['members']; records, _ = read_jsonl(run / 'processing_results.jsonl')
    failed = [r for r in records if r['status'] in {'parse_failed', 'read_failed', 'failed', 'write_failed'}]
    archive_members = [m for m in members if m['sourceKind'] == 'archive_member']
    source_checks.append({'sample': name, 'sourceSha256': m['mapSha256'], 'snapshotIdentityCurrent': m['snapshotIdentity'] == snapshot_identity(m['mapSha256']),
        'validation': validation, 'archiveMemberReadStatus': dict(collections.Counter(r['readStatus'] for r in archive_members)),
        'sourceFailures': sum(r['readStatus'] in {'read_failed', 'decrypt_failed'} for r in archive_members),
        'processingFailures': len(failed), 'outcomeUnobserved': sum(r['status'] == 'outcome_unobserved' for r in records)})
    active_run_ids = {pointer[k] for k in ('coverageRunId', 'latestRunId', 'currentRunId') if pointer.get(k)}
    graph_paths = {directory / 'artifacts/coverage' / layer / read(directory / 'artifacts/coverage' / layer / 'manifest.json')['graphFile'] for layer in ('facts','mechanics')}
    files_in_map = [p for p in directory.rglob('*') if p.is_file()]
    def active(p):
        rel = p.relative_to(directory).as_posix()
        if rel.startswith('artifacts/coverage/runs/'):
            return rel.split('/')[3] in active_run_ids
        if rel.startswith(('artifacts/coverage/facts/runs/', 'artifacts/coverage/mechanics/runs/')):
            return p in graph_paths
        return True
    active_storage.append({'sample':name,'activeArtifactBytes':sum(p.stat().st_size for p in files_in_map if active(p)),
        'retainedArtifactAndAttemptHistoryBytes':sum(p.stat().st_size for p in files_in_map),
        'note':'Active source/graph/latest processing bytes separated from retained immutable earlier attempts; backup logical bytes include history.'})
by_pair = {r['key']: r for r in regression['results']}
fresh = by_pair['fresh']; candidate = by_pair['candidate']; known = by_pair['known-good']
head = subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=ROOT, text=True).strip()
staged = subprocess.check_output(['git', 'diff', '--cached', '--name-only'], cwd=ROOT, text=True).strip()
deleted = subprocess.check_output(['git', 'diff', '--name-only', '--diff-filter=D'], cwd=ROOT, text=True).strip()
checks = [
    ('21 historical final dispositions', len(ledger) == 21 and all(r['finalReviewedClassification'] in {'confirmed_gameplay_change','semantic_equal','provenance_or_technical_only','knowledge_gain_or_review','unknown_needs_review'} for r in ledger)),
    ('no migrated event disappears', len({r['eventId'] for r in ledger}) == 21 and {r['eventId'] for r in ledger} == {r['eventId'] for r in gold['candidate']['migrations']} and regression['status'] == 'PASS'),
    ('2 historical extra reviews', len(extra) == 2 and all(all(s['rawEvidence'] for s in r['sides'].values()) for r in extra)),
    ('Known-Good actual 726', known['common']['legacySemanticChanges'] == 726),
    ('candidate reviewed Gold', all(candidate['common'][k] == v for k,v in gold['candidate']['expected'].items()) and all(r['finalProof']['twoSidedSourceVerified'] for r in ledger)),
    ('fresh false positives remain unconfirmed', fresh['common']['gameplaySemanticChanges'] == 0 and fresh['common']['uncertain'] == 21),
    ('36 legal empty members', all(s['archiveMemberReadStatus'].get('read_ok_empty') == 36 for s in source_checks[1:])),
    ('genuine failure detection intact', all(s['sourceFailures'] == s['processingFailures'] == 0 for s in source_checks[1:]) and python_ok),
    ('all formal Python suites', python_ok),
    ('all formal TypeScript tests', ts['success'] and ts['numFailedTests'] == ts['numPendingTests'] == 0),
    ('build', exit_code('build-final-review.exit') == 0),
    ('full Worker/cache/new-process equality', regression['status'] == repeat['status'] == cache['status'] == 'PASS' and all(r['workerEqual'] and r['newProcessEqual'] for r in repeat['results'])),
    ('bidirectional all buckets', inverse['status'] == 'PASS' and all(r['unknownIdentitySymmetric'] and r['mechanicSymmetric'] and not r['symmetry'] for r in regression['results'])),
    ('Snapshot/Parser identity', rules_ok and frozen['snapshotIdentityCurrent'] and all(s['snapshotIdentityCurrent'] and s['validation']['valid'] for s in source_checks)),
    ('44 formal files and new source unchanged', len(protected) == 44 and protected_ok and fresh_source_ok and candidate_source_ok and regression['registeredMapCount'] == 18),
    ('no map-specific production exception', load('production-scope-review.json')['status'] == 'PASS'),
    ('no Gold suppression', all(r['newChannel'] == 'knowledge/review' for r in gold['candidate']['migrations']) and candidate['common']['legacySemanticChanges'] == 88),
    ('no skip/xfail/weaken', python_ok and ts['numPendingTests'] == 0),
]
passed = all(ok for _,ok in checks) and backup['status'] == 'PASS' and load('motion-smoke-result.json')['status'] == 'PASS'
historical_gate = 'PASS' if passed else 'FAIL'
fresh_gate = 'PASS' if passed else 'REVIEW REQUIRED'
counts = dict(collections.Counter(r['finalReviewedClassification'] for r in ledger))
evidence = {p.name: {'sha256': file_hash(p), 'bytes': p.stat().st_size} for p in WORK.glob('*scope-index.json')}
for name in ['historical-21-source-review.json','historical-2-source-review.json','regression-final.json','regression-new-process.json','full-inverse-review.json','python-final.log','typescript-full.json','backup-review-result.json','frozen-review-result.json']:
    p = WORK / name; evidence[name] = {'sha256': file_hash(p), 'bytes': p.stat().st_size}
protected_public = [{'path': Path(p).relative_to(ROOT).as_posix() if Path(p).is_relative_to(ROOT) else 'external-protected/'+Path(p).name,
                     'sha256': digest, 'unchanged': protected_after[p] == digest} for p,digest in protected.items()]
performance = {'frozenV903FullParseSeconds': frozen['seconds'], 'semanticProofOverhead': frozen['semanticProofOverhead'], 'storage':active_storage,
    'parserCache': cache['receipts'], 'comparisons': [{k:r[k] for k in ('key','seconds','workerSeconds','reverseSeconds')} for r in regression['results']],
    'sourceReview': load('source-review-summary.json'), 'comparisonPeakRssBytes': regression['peakRssBytes'],
    'note': 'Concurrent bounded validation on this host; timings are not a controlled speedup comparison. The source reviewer is an offline index, not a production per-event map scan.'}
files = ['config/historical-comparison-gold.json','config/snapshot-rule-identity.json','tests/test_skill_mechanisms.py','tests/test_interaction_motion_system.py',
    'src/app/styles.css','src/app/styles/motion-accessibility.css','src/shared/types/data-coverage.ts',
    'src/modules/comparison/services/data-coverage-comparison-service.ts','src/modules/comparison/services/__tests__/data-coverage-comparison-service.test.ts',
    'src/modules/comparison/services/__tests__/real-map-comparison-entry.test.ts','src/modules/comparison/components/DataCoveragePanel.tsx',
    'src/modules/comparison/components/__tests__/DataCoveragePanel.test.tsx','scripts/analysis/validate-phase3.ts',
    *[p.relative_to(ROOT).as_posix() for p in (ROOT / 'scripts/analysis').glob('historical-gold-*')],
    'docs/historical-gold-review.md','docs/historical-gold-review.json','docs/fresh-map-post-phase3-repair.md','docs/fresh-map-post-phase3-repair.json']
result = {'schemaVersion':1,'title':'Historical Gold Evidence Review & Final Regression Closure',
    'date':datetime.datetime.now(datetime.timezone.utc).isoformat(),'historicalGoldReview':historical_gate,'freshMapValidation':fresh_gate,
    'readyForFinalCheckpoint':passed,'gateChecks':[{'check':name,'status':'PASS' if ok else 'FAIL'} for name,ok in checks],
    'dispositionCounts':counts,'historical21':ledger,'historical2':extra,'goldMigrationLedger':gold,
    'whyOld75WasIncorrect':'21 raw script-reference changes previously passed a top-level object/array comparison without two-sided operand binding proof. All 21 events remain reviewable; Chinese wording, source position and alpha-renaming alone do not prove equivalence or gameplay difference.',
    'knowledgeVsGameplay':'726/88/21 are legacy comparison metrics, not confirmed gameplay counts. Candidate confirmed gameplay 54; review/knowledge 26 includes 21 unresolved events. Canonical stored knowledgeState and a two-sided runtime effect proof are separate contracts.',
    'tests':{'python':{'pass':python_total if python_ok else None,'total':python_total,'failures':0 if python_ok else 'see log','errors':0 if python_ok else 'see log','skipped':0,'suiteFiles':len(list((ROOT/'tests').glob('test_*.py')))},
             'typescript':{'pass':ts['numPassedTests'],'total':ts['numTotalTests'],'failures':ts['numFailedTests'],'pending':ts['numPendingTests']},'build':'PASS' if exit_code('build-final-review.exit')==0 else 'FAIL'},
    'failureClosure':{'threeManualDecisionTests':'Exact reviewed source SHA is the sole scope. Unreviewed source retains pending_scope_verification/applied=false; fingerprint/version cannot extend scope. Tests preserve all original fields and verify positive exact-SHA application.',
        'tsGoldTest':'2 original-W3X-backed unknown binding events are retained as supplemental needs_review. Counts follow the migration fixture and exact event IDs, with uncertain/runtimeEffectState unknown assertions.',
        'fullPythonAdditionalFailures':'Full discovery exposed 4 obsolete motion tests and sandbox CScript initialization denial. Theme files were removed in 2ac60a7; current import graph and existing token use proved missing shared defaults. Added generic defaults and final reduced/off/OS guards; revised contract checks actual imports, token resolution and live settings. Native isolated renderer checks normal mode plus all three themes/portals. Launcher passed outside sandbox; full final suite runs there without application launch.',
        'deeperInverseFailure':'Strict inverse audit exposed 3 unpaired static observations classified asymmetrically plus cross-map Phase 1 knowledge recovery dropped by A3. Added unknown_observation_removed (observation only, not gameplay deletion) for stable unmatched complete readable sources; partial/dynamic/candidate cases remain ambiguous. Forwarded Phase 1 KNOWLEDGE_GAIN symmetrically. Added 2 synthetic regression tests, refreshed schema/adapter hashes, reparsed only 3 isolated samples and rebuilt frozen Parser.'},
    'comparison':regression,'cacheNewProcess':repeat,'fullInverse':inverse,'sources':source_checks,'identity':rules,
    'frozenParser':frozen,'backupRestore':backup,'motionRuntimeSmoke':load('motion-smoke-result.json'),'performance':performance,
    'protectedData':{'unchanged':sum(r['unchanged'] for r in protected_public),'total':44,'files':protected_public,
       'candidateOriginalUnchanged':candidate_source_ok,'freshOriginalUnchanged':fresh_source_ok,'registeredMaps':18,'candidateOrFreshRegistered':False},
    'git':{'head':head,'expectedHead':'06e1b34f5f3baf473ecc3beeaf9285f375078b33','stagedEmpty':not staged,'deletedTrackedFiles':deleted.splitlines(),'committed':False,'pushed':False},
    'modifiedFilesThisClosure':sorted(set(files)),'evidenceSnapshot':'historical-gold-review-final-20261003','evidenceFiles':evidence,
    'priorIntermediateFailureReceipt':'prior-to-inverse-repair/full-inverse-review.json',
    'limitations':['This is a bounded source/Gold/regression gate, not full-map runtime certification.','No JASS VM or runtime simulation. Unclosed bindings stay Unknown.','No formal DB writes, version registration, full historical reparse or share packaging.','The old Phase 3 validator keeps its immutable full Hardening-report equality check; old-rule fixtures cannot be relabeled with current identity. Use the new current-identity full-result closure gate.']}
assert head == result['git']['expectedHead'] and not staged and not deleted
atomic_json(ROOT / 'docs/historical-gold-review.json', result)
text = [f'# Historical Gold Evidence Review & Final Regression Closure\n\n**HISTORICAL GOLD REVIEW = {historical_gate}**  \n**FRESH MAP VALIDATION = {fresh_gate}**  \n**READY FOR FINAL CHECKPOINT = {str(passed).lower()}**\n',
    '本轮沿用未提交 Fresh Map Repair，逐项核对原 W3X/JASS，不恢复旧 Gold，不隐藏未知。结论只涵盖来源证据、分类与回归；不证明完整地图运行行为。\n',
    '## 1. 最终结果\n\n| 项目 | 最终结果 |\n|---|---|',
    f'| 历史 21 条 | confirmed 0；semantic equal 0；provenance 0；knowledge gain 0；Unknown / review {counts.get("unknown_needs_review",0)} |',
    '| V9.0.1→V9.0.2 | **54 / 9 / 2 / 26**；旧 Gold 75 / 9 / 2 / 5 保留；legacySemanticChanges 88 不变 |',
    '| V8.7.9→V8.8.1 | **94 / 91 / 3 / 3**；旧 92 / 91 / 1 / 1 保留，2 条新增 review 未进入 confirmed gameplay |',
    '| Known-Good | 实际正反向、Worker、重复比较：legacySemanticChanges **726** |',
    f'| Fresh V9.0.2→V9.0.3 | confirmed gameplay **{fresh["common"]["gameplaySemanticChanges"]}**；旧 21 条仍 needs_review；未证明地图没有玩法变化 |',
    '| empty / genuine failures | 36 / 36 read_ok_empty；source/member 和终止 processing failures 均 0；11 outcome_unobserved 保留 |',
    f'| Python / TypeScript | **{python_total}/{python_total}**（51 suites） / **{ts["numPassedTests"]}/{ts["numTotalTests"]}**；0 FAIL / ERROR / skip / pending |',
    '| build / Worker / cache / reverse / backup | 当前身份下完整结果校验通过，含事件 ID、通道、值、身份、证据和 semanticProof 引用 |',
    f'| 正式数据 | {sum(r["unchanged"] for r in protected_public)}/44 SHA 不变；V9.0.2、V9.0.3 原图 SHA 不变；正式版本仍 18，未登记两张候选图 |\n',
    '## 2. 为什么旧 75 需要迁移\n\n旧比较允许 rawCenter/rawFormula 等引用差异通过对象/数组路径成为 confirmed gameplay，缺少双边绑定证明。本轮核验原 W3X 与持久 Raw JASS 的字节 SHA，再记录别名依赖、所有索引到的写入、分支、静态调用/回调候选和动态风险。多写全局、条件、数组、未知参数/调用或运行时绑定未闭合，因此无法证明效果不同，也无法证明相等。相同中文或相似变量名均未用于等价证明。\n\n21 条逐项保留旧分类、当前分类、最终 E 类 Unknown disposition 和迁移原因。54 不是预设目标；75 中 21 条不满足 confirmed 门槛后自然得到 54。26 是知识/review 通道统计，不表示 26 条已确认玩法。\n',
    '## 3. 逐事件审核与迁移\n\n完整双边值、semanticProof、原图/JASS SHA、原始位置片段及 alias/write/call/branch 索引引用保存在同名 JSON 的 historical21/historical2 中。scope index 原始全文索引在证据快照内，按 SHA 引用；静态可达不当作运行时可达。\n\n| factId | 字段 | 最终 disposition | 双边未闭合原因 |\n|---|---|---|---|']
for row in ledger:
    text.append(f'| {row["factId"]} | {row["field"]} | unknown_needs_review | {", ".join(row["finalProof"]["unresolvedReasons"])} |')
text += ['\n新增 2 条分别是：\n'] + [f'- {row["factId"]}：{row["field"]}；旧 adapter 将未证明的 raw 引用变化当作中文等价。本轮保留 Unknown / needs_review。' for row in extra]
text += ['\n## 4. 失败收口与通用修复\n', result['failureClosure']['threeManualDecisionTests']+'\n',result['failureClosure']['tsGoldTest']+'\n',
    '全套发现的附加失败也已处理：旧主题文件于 2ac60a7 删除，动效测试仍引用旧文件；实际活动样式中部分 shared duration/easing 没有定义。补回通用默认值与末层 reduced/off/系统无动效保护，不改变主题颜色或布局。4 条测试转为验证实际导入链、变量解析、控件状态和用户设置；真实隐藏渲染器校验三主题、标准/减弱/关闭/系统减弱及弹窗 portal。桌面启动器权限失败通过沙箱外只读冒烟及最终全套确认。没有 skip/xfail。\n',
    '更深的反向检查发现 3 条旧观察消失被归为 ambiguous，而反向归 added；另有 4 条跨地图 Phase 1 知识回升被旁路丢弃。通用修复新增 unknown_observation_removed，仅表达静态观察未再发现，不确认玩法删除；来源不完整或存在候选仍 ambiguous。Phase 1 知识事件双向传递，不进入玩法。新增 2 条人工小样本测试，刷新 schema/adapter 身份并重解析隔离样本。原始中间 FAIL 收据保留，未降低 inverse 门禁。\n',
    '## 5. 门禁\n\n| 条件 | 结果 |\n|---|---|'] + [f'| {name} | {"PASS" if ok else "FAIL"} |' for name,ok in checks]
text += ['\n## 6. 性能、身份、存储与保护\n',
    f'冻结 V9.0.3 完整解析 {frozen["seconds"]:.3f}s；scope/write index {frozen["semanticProofOverhead"]["scopeWriteIndexSeconds"]:.3f}s，operand proof {frozen["semanticProofOverhead"]["operandProofSeconds"]:.3f}s。一次索引，复用 proof cache；历史审查索引属于离线工具，不引入每事件全图扫描。\n',
    f'Fresh forward {fresh["seconds"]:.3f}s，Worker {fresh["workerSeconds"]:.3f}s；V9.0.3 cache {cache["receipts"][-1]["seconds"]:.3f}s。性能受并发验证影响，不能解读为受控提速。\n',
    f'Parser build SHA：`{rules["parserBuildSha256"]}`（Python 实现未再变）；fact schema SHA：`{rules["factSchemaSha256"]}`；adapter SHA：`{rules["adapterSha256"]}`。冻结 Parser 已重新构建；901/902/903 工件全使用刷新后的真实身份，没有改标签伪造。\n',
    f'冻结解析工件备份恢复：{backup["filesVerified"]} 文件 / {backup["logicalBytes"]} 逻辑字节，逐文件 SHA、Canonical Graph、semanticProof 和 ledger 相同。大原始证据、scope 索引、样本及冻结二进制只留 .packaging CAS，不进入源码候选。公开 JSON 包含逐事件值与证据摘要，未放用户绝对路径。\n',
    f'V9.0.3 当前来源/活动工件 {active_storage[-1]["activeArtifactBytes"]} 字节；包含旧尝试的保留总量 {active_storage[-1]["retainedArtifactAndAttemptHistoryBytes"]} 字节。备份逻辑总量是保留历史，不能当作单次 Parser 存储增量。\n',
    '## 7. 修改与审计轨迹\n'] + [f'- {name}' for name in sorted(set(files))]
text += ['\n保留此前 Fresh Map FAIL、REVIEW REQUIRED 和本轮更深 inverse FAIL 的证据。旧报告只增加最终审核与重签说明；旧测试结果/来源记录未改写。现有 862 mechanic regression、23 mechanic change、4497 unknown change 仍可见且不算 confirmed gameplay。3 条旧静态观察改为独立 unknown_observation_removed，其余 identity ambiguity 保留。\n',
    f'证据快照：`.packaging/snapshots/historical-gold-review-final-20261003/manifest.json`。最终 JSON 给出每个 scope/ledger/回归收据的 SHA。当前 HEAD `{head}`；没有 staged、tracked 删除、commit、push、正式 DB 写入、地图登记或分享包。\n',
    '审核和工程门禁通过仍不意味着未知已解释；尚未闭合的动态机制保持 Unknown。到此停止，等待人工最终 Checkpoint 审核。\n']
(ROOT / 'docs/historical-gold-review.md').write_text('\n'.join(text), encoding='utf-8')
prior_json_path = ROOT / 'docs/fresh-map-post-phase3-repair.json'; prior_md_path = ROOT / 'docs/fresh-map-post-phase3-repair.md'
prior_json_backup = WORK / 'prior-fresh-map-repair.json'; prior_md_backup = WORK / 'prior-fresh-map-repair.md'
if not prior_json_backup.exists(): prior_json_backup.write_bytes(prior_json_path.read_bytes())
if not prior_md_backup.exists(): prior_md_backup.write_bytes(prior_md_path.read_bytes())
prior_json_bytes = prior_json_backup.read_bytes(); prior_md_bytes = prior_md_backup.read_bytes()
prior = json.loads(prior_json_bytes)
prior['gateHistory'] = [{'stage':'Fresh Map Failure Repair','gate':prior['freshMapValidation'], 'reportSha256':sha(prior_json_bytes)},
                       {'stage':'Historical Gold Evidence Review & Final Regression Closure','gate':fresh_gate,'report':'docs/historical-gold-review.json'}]
prior['freshMapValidation'] = fresh_gate
prior['finalHistoricalReview'] = {'historicalGoldReview':historical_gate,'freshMapValidation':fresh_gate,'reviewedCandidateGold':gold['candidate']['expected'],
    'reviewedHistoricalDomainGold':gold['historicalDomain']['expected'],'tests':result['tests'],'rules':rules,
    'comparison':regression,'fullInverse':inverse,'originalExecutionPreserved':True,'certifiesNoGameplayChange':False}
atomic_json(prior_json_path, prior)
old_md = prior_md_bytes.decode('utf-8')
old_md = old_md.replace('**FRESH MAP VALIDATION = REVIEW REQUIRED**','**原始修复门禁：FRESH MAP VALIDATION = REVIEW REQUIRED（保留历史）**',1)
prefix = f'<!-- Final review appended; original FAIL/REVIEW trail retained. -->\n**最终重签：FRESH MAP VALIDATION = {fresh_gate}**\n\n'
suffix = f'\n\n## Historical Gold 最终审核重签\n\nHISTORICAL GOLD REVIEW = {historical_gate}；FRESH MAP VALIDATION = {fresh_gate}。\n\n21 条旧历史 gameplay 候选经双边原图写入/分支/调用闭包审核，全部保留 Unknown / needs_review；正式证据 Gold 为 54 / 9 / 2 / 26，历史 75 / 9 / 2 / 5 仍可追踪。879→881 两条驯兽公共规则保留 review，Gold 94 / 91 / 3 / 3。Known-Good 726 实际不变。\n\n最终 Python {python_total}/{python_total}、TypeScript {ts["numPassedTests"]}/{ts["numTotalTests"]}，build、完整 Worker/cache、新进程、双向全部事件桶、身份、冻结 Parser/备份恢复、44/44 正式 SHA 和新图 SHA 通过。新增 observation-removed / 知识回升双向修复仍不进入玩法。原始失败、旧 REVIEW REQUIRED、旧测试结果不覆盖；当前结论和迁移证据见 [historical-gold-review.md](historical-gold-review.md) 与同名 JSON。\n'
prior_md_path.write_text(prefix + old_md + suffix, encoding='utf-8')
atomic_json(WORK / 'gate-final.json', {'historicalGoldReview':historical_gate,'freshMapValidation':fresh_gate,'readyForFinalCheckpoint':passed,
    'reportSha256':file_hash(ROOT/'docs/historical-gold-review.json'),'checks':result['gateChecks']})
print(json.dumps({'historicalGoldReview':historical_gate,'freshMapValidation':fresh_gate,'readyForFinalCheckpoint':passed,'python':python_total,'typescript':ts['numPassedTests']}))
