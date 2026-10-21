"""Classify each original candidate without guessing the remaining source semantics."""
import json
from pathlib import Path
import re

ROOT=Path(__file__).resolve().parents[2];OUT=ROOT/'docs/audits/data-stage-2026-10-11'
# One review entry: saved-data scope inventory is independent of the old
# one-map classification command below. It does not parse or copy map artifacts.
import sys,gzip,hashlib,collections

def supported_scope():
    read=lambda p:json.loads(p.read_text(encoding='utf-8-sig'))
    digest=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
    matrix=OUT/'coverage-matrix-after.json';source=read(matrix)
    publication=read(OUT/'compressed-publication.json')
    maps={m['mapId']:m['version'] for m in publication['maps']}
    assert len(maps)==20
    counts={k:collections.Counter() for k in ['extraction','association','value','comparison']}
    total=0;pair_count=0;source_rows=0;inputs={matrix.name:digest(matrix)}
    destination=OUT/'supported-scope-fields.jsonl.gz'
    # gzip contains references/status only, no copied formulas, values or graph.
    with destination.open('wb') as target,gzip.GzipFile(fileobj=target,mode='wb',mtime=0) as compressed:
        def emit(row):
            nonlocal total
            compressed.write((json.dumps(row,ensure_ascii=False,separators=(',',':'))+'\n').encode('utf-8'));total+=1
        for index,f in enumerate(source['fields']):
            assert f['mapId'] in maps and maps[f['mapId']]==f['version']
            status=f['status'];known=status=='BOUNDED_LOCAL_SOURCE_CALCULATION'
            states={'extraction':'PROJECTED_WITH_REFERENCES' if f.get('sourceReferenceCount',0)>0 else 'REFERENCE_MISSING',
                'association':'DECLARED_ABILITY_IDS_REQUIRES_OWNER_PROOF' if f.get('boundAbilityIds') else 'ASSOCIATION_UNKNOWN',
                'value':'NOT_APPLICABLE_RECORDED' if status=='NOT_APPLICABLE' else 'BOUNDED_LOCAL_CALCULATION' if known else 'UNKNOWN' if status=='UNKNOWN' else 'PROJECTED_NOT_SEMANTICALLY_CERTIFIED',
                'comparison':'PAIR_PROOF_REQUIRED'}
            for k,v in states.items():counts[k][v]+=1
            emit({'kind':'projected_field','version':f['version'],'mapSha256':f['mapSha256'],'objectId':f['towerId'],'skillId':f['skillId'],'field':f['field'],'states':states,'recordedStatus':status,'origin':f.get('fieldOrigin'),'reference':{'file':matrix.name,'index':index}})
        paths=sorted([*OUT.glob('comparisons-after-all-pairs-*/*.json'),*OUT.glob('cross-comparisons/*.json')])
        for p in paths:
            report=read(p);r=report.get('sourceReconciliation')
            if not r:continue
            pair_count+=1;inputs[str(p.relative_to(OUT))]=digest(p)
            for index,f in enumerate(r['fields']):
                a,b=f.get('baseline'),f.get('current')
                paired=bool(r['inventoryVerified'] and a and b and a['mapSha256']==r['baselineSha256'] and b['mapSha256']==r['currentSha256'] and a['objectId']==b['objectId'] and a['field']==b['field'])
                emit({'kind':'paired_source_field','pair':p.stem,'objectId':f['objectId'],'objectName':f['objectName'],'skillId':None,'field':f['field'],
                    'states':{'extraction':'BILATERAL_WITNESSES' if paired else 'ONE_SIDED_OR_UNVERIFIED',
                    'association':'SAME_NATIVE_OBJECT_FIELD' if paired else 'NEEDS_REVIEW',
                    'value':'EXPLICIT_ONLY_EFFECTIVE_VALUE_UNKNOWN' if f.get('effectiveOldValueUnknown') or f.get('effectiveNewValueUnknown') else 'BILATERAL_EXPLICIT_VALUES' if paired else 'UNKNOWN',
                    'comparison':f['assessment'].upper()},
                    'alreadyDisplayed':f['alreadyDisplayed'],'reference':{'file':str(p.relative_to(OUT)),'index':index}});source_rows+=1
    assert pair_count==21
    gaps=read(OUT/'result-register.json')['gaps']
    summary={'status':'BOUNDED_FOUR_LAYER_INVENTORY','scope':'20 saved map matrices and 21 accepted reports. Projected fields do not certify complete source extraction, owner binding, effective values or runtime; unknown is not complete. Historical report verdicts are not rerun current verdicts.',
        'mapCount':20,'pairCount':21,'projectedFieldCount':len(source['fields']),'pairedSourceFieldCount':source_rows,'rows':total,'projectedLayerCounts':{k:dict(v) for k,v in counts.items()},'detail':{'file':destination.name,'sha256':digest(destination),'bytes':destination.stat().st_size},'inputHashes':inputs,
        'gapQueue':[{'id':g['id'],'version':g['version'],'objectId':g['towerId'],'skillId':g['skillId'],'field':g['field'],'classification':g['classification'],'applied':g.get('productionApplied',False),'reason':g['reason'],'remainingUnknowns':g.get('remainingUnknowns',[])} for g in gaps],
        'newProvenIssues':[{'kind':'PLAYER_UNMAPPED_COLUMN','proof':'accepted source fields dmgplus1 and DataA1 rendered as literal column names by SourceChangeResults before this change','repair':'Known configuration labels localized; unbound columns retained in audit with unresolved player boundary.'}],
        'remaining':{'wholeMapCoverageComplete':False,'realExtractionMisses':'Only already traced repairs in result-register are proved. No new miss is inferred from UNKNOWN.', 'ownerBindings':'Declared call targets are audit metadata; native context and unit lifecycle remain unproved.', 'notApplicable':'Only original recorded NOT_APPLICABLE states; no inference from absence.'}}
    (OUT/'supported-scope-four-layer.json').write_text(json.dumps(summary,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
    print(json.dumps({'status':summary['status'],'maps':20,'pairs':21,'projectedFields':len(source['fields']),'pairedSourceFields':source_rows,'compressedDetailBytes':destination.stat().st_size}))

# Consolidated explicit review commands. Identity remains opt-in and frozen
# during other work; no batch full-map parse/compare runs are hidden here.
commands={'--declarations':['npx','tsx','--tsconfig','tsconfig.electron.json','scripts/analysis/data-stage-supplement-source-review.ts','--declared-consumer'],
          '--source-verdict':['npx','tsx','--tsconfig','tsconfig.electron.json','scripts/analysis/data-stage-supplement-source-review.ts'],
          '--legacy-readers':['npx','tsx','--tsconfig','tsconfig.electron.json','scripts/analysis/data-stage-legacy-reader-proof.ts']}
for option,command in commands.items():
    if option in sys.argv:
        import subprocess
        raise SystemExit(subprocess.call(command,cwd=ROOT,shell=sys.platform=='win32'))

if '--supported-scope' in sys.argv:
    supported_scope();raise SystemExit(0)

inventory=json.loads((OUT/'initial-gaps.json').read_text(encoding='utf-8'))
s=(ROOT/'app_data/maps/63daf711-7a7d-432e-8934-1bd22793c980/artifacts/raw/war3map.j').read_text(encoding='utf-8')
functions=[]
for match in re.finditer(r'^function (\w+)[^\n]*\n.*?^endfunction',s,re.M|re.S):
    first=s[:match.start()].count('\n')+1
    functions.append({'name':match[1],'firstLine':first,'lastLine':first+match.group().count('\n')})
reasons={
 'A0JC':'雷霆的召唤/攻击/击杀成长链跨 BYl/BYm/BYu/BYv；属性分档和玩家状态须逐写入核对。全局命中旧模板不能证实完整关联。',
 'A0JB':'战霆同属跨召唤单位、攻击事件与累计击杀状态的链，需验证敏捷档位、成长量、两段调用和目标过滤。',
 'A0JE':'怒霆须核对条件实际使用的属性及分档，而不能以智力提示替代分支。调用和成长链尚未完成独立证明。',
 'A0NC':'点金按钮状态与自动攻击计数分支需要联合核对；不能从关闭按钮文字推导激活攻击的全量伤害。',
 'A0O0':'普通/变身地狱火与终极状态、落点调用跨函数；源片段存在，但完整形态关联和状态取值未证明。',
 'A0QI':'持续轰炸、自动轰炸、弹体状态与随机落点涉及多个函数及扩展状态；不能把片段合成为已知总伤害。',
 'A056':'神圣攻击在共享攻击处理器 BIX 内；需要单独定位形态、阶段、攻击类型、魔法状态与调用条件。',
 'A03O':'对象致命一击参数与脚本追加调用属于不同机制，还受派系和等级状态控制；须分别来源复核，不合并概率/倍率。',
 'A0CB':'会心一击包含攻击与施法追加路径、扩展状态和混合条件；未证实的状态含义与每个分支仍待核对。',
 'A0BB':'雷怒是人马雷系的成长/等级组成，是否独立造成伤害须先判定关联角色；不因提示中含伤害数值判为直接缺失。',
 'A0BA':'爆雷与本次雷霆调用的共享状态、触发条件、增幅关系尚待单独证明；不能从名称或文字乘数确认独立伤害。',
 'A0B8':'雷霆涉及另类塔数量、等级、目标状态和多个触发路径；完整调用与计数写入链尚未复核。',
 'A0C1':'治疗守卫引用存在施法追加伤害，但已定位的 BMa 由 BMZ 的 h043 条件约束；h042 投影与该施法主体的关联仍待核对，不能按技能名判为无伤害，也不能据共享函数确认 h042 直接伤害缺失。',
 'A0CH':'死亡凋零包含原生效果与共享施法追加路径；BMa 的主体过滤和 h04S 投影关联、持续参数需分别复核。',
}
for gap in inventory['gaps']:
    points={int(r['source_line']) for r in gap['sourceReferences'] if r.get('source_type')=='script_calculation' and str(r.get('source_line','')).isdigit()}
    gap['referencedFunctions']=[f for f in functions if any(f['firstLine']<=p<=f['lastLine'] for p in points)]
    if gap['skillId'] in {'A0M8','A0MA'}:
        gap.update(classification='REAL_EXTRACTION_COVERAGE_GAP_LOCALLY_REPAIRED_IN_ISOLATION',reason='Exact latest local calculation restored; its parsed expression equals registered V9.0.2. No gameplay change inferred.',proof='independent-review.json',remainingUnknowns=['native target/armor behavior','full shared-state/event behavior'],productionApplied=False)
    elif gap['skillId'] in {'A0KQ','A06W'}:
        gap.update(classification='PARTIAL_SOURCE_CALCULATION_REPAIRED_IN_ISOLATION',reason='Exact local damage-call arguments and source-vs-label/cache distinctions recorded; upstream/native unknowns retained.',proof='independent-review.json',productionApplied=False)
    else:
        gap.update(classification='EVIDENCE_INSUFFICIENT',reason=reasons[gap['skillId']],productionApplied=False)
    gap['oldConfirmedLabelOverstated']=gap['screeningKind']=='confirmed_damage_gap'
inventory.update(scope='18 original overlapping candidates, each classified; isolated repair is not formal publication or gameplay certification',notApplicableConfirmed=0,screeningFalsePositiveConfirmed=0,confidenceOverstatementCount=14)
(OUT/'review-status.json').write_text(json.dumps(inventory,ensure_ascii=False,indent=2),encoding='utf-8')
print(json.dumps({'candidates':18,'isolatedLocallyRepaired':2,'isolatedPartiallyRepaired':2,'remainingSourceInsufficient':14,'notApplicableConfirmed':0,'confidenceOverstatements':14}))
