import { createHash, randomUUID } from 'node:crypto';
import { lstat, mkdir, open, rename, realpath, readFile } from 'node:fs/promises';
import path from 'node:path';
import type { CanonicalFactSnapshot, DataCoverageComparisonReport, DataCoverageEvent, DataCoverageEventType, UnknownFact } from '@/shared/types/data-coverage.js';
import type { ComparisonKnowledgeEvent } from '../types/comparison.js';
import { validateCoverageDocument } from '@/modules/maps/services/canonical-coverage-service.js';
import {matchUnknownIdentities,equivalence,compactIdentityFeatures} from './unknown-identity-matcher.js';
import type {IdentityDisposition,CoverageReasonCode,EquivalenceProof} from '@/shared/types/data-coverage.js';

const classes = {
  unknown_mechanic_added:'unknown_change', unknown_observation_removed:'unknown_change', unknown_mechanic_change:'unknown_change',
  coverage_regression:'coverage_change', knowledge_gain:'knowledge_change', source_unavailable:'coverage_change',
  provenance_change:'provenance_change', technical_change:'technical_change',
  identity_ambiguous:'unknown_change',
} as const;
const titles = {
  unknown_mechanic_added:'发现新的未知来源或脚本对象', unknown_observation_removed:'历史未知观察在当前来源中未再发现；机制去留待核实', unknown_mechanic_change:'发现尚未解释的内容变化',
  coverage_regression:'采集或解释能力下降', knowledge_gain:'获得更多来源认识', source_unavailable:'暂时无法继续核对',
  provenance_change:'来源定位变化', technical_change:'已证明等价的技术变化',
  identity_ambiguous:'来源仍在，跨版本身份需要核实',
};
function canonical(value: unknown): unknown {
  return Array.isArray(value) ? value.map(canonical) : value && typeof value==='object'
    ? Object.fromEntries(Object.entries(value).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>[k,canonical(v)])) : value;
}
const stable=(value: unknown)=>JSON.stringify(canonical(value));
const hash=(value: unknown)=>createHash('sha256').update(stable(value)).digest('hex');
const rank={confirmed:3,partial:2,unknown:1,unsupported:0,coverage_regression:0};

/** Independent audit channel. Never feeds Phase 1 gameplay reducers/classifiers. */
export function buildDataCoverageComparison(
  baseline: CanonicalFactSnapshot,
  current: CanonicalFactSnapshot,
  baselineSha: string,
  currentSha: string,
  knownEvents: ComparisonKnowledgeEvent[] = [],
): DataCoverageComparisonReport {
  const report: DataCoverageComparisonReport={schemaVersion:1,baselineSnapshot:`map:${baselineSha}`,currentSnapshot:`map:${currentSha}`,
    availability:'available',events:[],summary:{total:0,byType:Object.fromEntries(Object.keys(classes).map(k=>[k,0])) as DataCoverageComparisonReport['summary']['byType'],gameplayChanges:0},
    comparisonGaps:[],issues:[...baseline.issues,...current.issues]};
  const seenEvents=new Set<string>();
  function event(type: DataCoverageEventType, id: string, old: UnknownFact | null, now: UnknownFact | null, reason: string, candidates: string[]=[], knowledgeScope?: DataCoverageEvent['knowledgeScope'],detail?:{reasonCode?:CoverageReasonCode;proof?:EquivalenceProof;match?:IdentityDisposition;context?:UnknownFact[]}) {
    const eventId='coverage-event:'+hash([baselineSha,currentSha,type,id]);
    if (seenEvents.has(eventId)) return;seenEvents.add(eventId);
    // Keep every candidate, but store repeated large relations once. This is a
    // normalized reference, not a limit or a confidence/matching change.
    const candidateSetId=candidates.length>32?'candidates:'+hash(candidates):undefined;
    if (candidateSetId) (report.candidateSets??={})[candidateSetId]=candidates;
    const row: DataCoverageEvent={eventId,type,changeClass:classes[type],gameplayDirection:'unknown',gameplayEffectConfirmed:false,
      factId:id,baselineFactId:old?.unknownFactId ?? null,currentFactId:now?.unknownFactId ?? null,candidateRelation:candidateSetId?[]:candidates,
      ...(candidateSetId?{candidateSetId}:{}),
      sourceEvidenceIds:[...new Set([...(old?.sourceEvidenceIds ?? []),...(now?.sourceEvidenceIds ?? [])])].sort(),
      relatedGapIds:[...new Set([...(old?.relatedGapIds ?? []),...(now?.relatedGapIds ?? [])])].sort(),reason,title:titles[type],...(knowledgeScope?{knowledgeScope}:{})};
    if(detail?.reasonCode)row.reasonCode=detail.reasonCode;
    if(detail?.context?.length){
      row.baselineContextFactIds=detail.context.map(f=>f.unknownFactId).sort();
      row.sourceEvidenceIds=[...new Set([...row.sourceEvidenceIds,...detail.context.flatMap(f=>f.sourceEvidenceIds)])].sort();
      row.relatedGapIds=[...new Set([...row.relatedGapIds,...detail.context.flatMap(f=>f.relatedGapIds)])].sort();
    }
    if(detail?.proof)row.equivalenceProof=detail.proof;
    if(detail?.match){
      // Exact/direct lineage is already losslessly represented by factId,
      // baselineFactId/currentFactId and the identity disposition. Alias lineage
      // is explicit because it cannot be recovered from equal stable IDs.
      if(old&&now&&old.unknownFactId!==now.unknownFactId)row.lineage={matchedIdentity:detail.match.matchedIdentity,oldFactIds:[old.unknownFactId],newFactIds:[now.unknownFactId],matchTier:detail.match.tier};
      row.activePoolId=detail.match.activePoolId;row.deferredPoolId=detail.match.deferredPoolId;
    }
    row.attentionPriority=detail?.reasonCode==='integrity_failure'?'critical':type==='coverage_regression'||type==='unknown_mechanic_added'||detail?.reasonCode==='source_read_failed'?'high':type==='provenance_change'||type==='technical_change'?'informational':now?.factType==='unknown_binding'&&type==='unknown_mechanic_change'?'high':'medium';
    report.events.push(row);report.summary.byType[type]++;
    if (type==='coverage_regression') report.comparisonGaps.push({gapId:'gap:'+hash([eventId,'regression']),category:'parse_regression',
      description:reason,evidenceIds:row.sourceEvidenceIds,affectedScope:id,firstSeenSnapshot:report.currentSnapshot,
      baselineSnapshot:report.baselineSnapshot,status:'open',resolutionHistory:[]});
  }
  const a=baseline.unknownLayer,b=current.unknownLayer;
  if (!a || !b || a.sourceSha256!==baselineSha || b.sourceSha256!==currentSha) {
    report.availability='source_unavailable';
    const legacy=baseline.unknownAvailability==='legacy_missing'||current.unknownAvailability==='legacy_missing';
    event('source_unavailable','coverage:unknown-ledger',null,null,'未知事实或历史来源证据不可用；不能据此判定不存在、增加或删除',[],undefined,{reasonCode:legacy?'legacy_missing':report.issues.some(i=>i.startsWith('source_missing'))?'source_missing':report.issues.some(i=>i.startsWith('source_read_failed'))?'source_read_failed':report.issues.some(i=>/integrity|hash|unsafe|escape/u.test(i))?'integrity_failure':'coverage_artifact_missing'});
  } else {
    try {
      validateCoverageDocument(a,baselineSha);validateCoverageDocument(b,currentSha);
      for (const snapshot of [baseline,current]) {
        const layer=snapshot.unknownLayer!;
        const known=new Set(snapshot.knownLayer?.facts.filter(f=>f.status==='confirmed').map(f=>f.id));
        for (const fact of layer.unknownFacts.filter(f=>f.coverageStatus==='confirmed')) {
          if (!fact.resolution || fact.resolution.sourceSha256!==layer.sourceSha256
            || !fact.resolution.knownFactIds.length || fact.resolution.knownFactIds.some(id=>!known.has(id))) throw new Error('knowledge_resolution_unverifiable');
        }
      }
    } catch (error) {
      report.availability='source_unavailable';report.issues.push(error instanceof Error?error.message:String(error));
      event('source_unavailable','coverage:canonical-integrity',null,null,'未知事实或知识证明不可核验，未判定机制变化',[],undefined,{reasonCode:'integrity_failure'});
      report.summary.total=report.events.length;return report;
    }
    const sameSource=baselineSha===currentSha;
    // Parser implementation/schema evolution is allowed in this separate knowledge
    // audit. Semantic configuration/decisions must still agree. The Phase 1
    // comparator retains its stricter, unchanged full identity contract.
    const policy=['configSha256','defaultsSha256','decisionSetSha256','manualDecisionVersion','domainAdapterVersion','adapterSha256'] as const;
    const sameRules=Boolean(a.parserIdentity&&b.parserIdentity&&policy.every(k=>
      typeof a.parserIdentity?.[k]==='string' && a.parserIdentity[k]===b.parserIdentity?.[k]));
    if (!sameRules) {
      report.availability='source_unavailable';
      event('source_unavailable','coverage:rule-policy',null,null,'规则身份不同或缺失；不能将不同解释口径判成地图机制变化',[],undefined,{reasonCode:'coverage_artifact_missing'});
    } else {
      if (a.sourceStatus==='partial'||b.sourceStatus==='partial') report.availability='partial';
      const audit=matchUnknownIdentities(baseline,current);report.identityAudit=audit;
      const old=new Map(a.unknownFacts.map(f=>[f.unknownFactId,f]));
      const now=new Map(b.unknownFacts.map(f=>[f.unknownFactId,f]));
      const unreadIds=new Map([[a,new Set(a.coverageGaps.filter(g=>g.category==='unread').map(g=>g.gapId))],[b,new Set(b.coverageGaps.filter(g=>g.category==='unread').map(g=>g.gapId))]]);
      const unread=(doc:typeof a,f:UnknownFact)=>f.identity.sourceKey!=='processing'&&f.relatedGapIds.some(id=>unreadIds.get(doc)!.has(id));
      const baselineSources=new Map<unknown,UnknownFact[]>();
      for(const f of a.unknownFacts){const list=baselineSources.get(f.identity.sourceKey)??[];list.push(f);baselineSources.set(f.identity.sourceKey,list);}
      const incompleteSources=new Set(a.unknownFacts.filter(f=>unread(a,f)||f.coverageStatus==='unsupported').map(f=>f.identity.sourceKey));
      const currentIncompleteSources=new Set(b.unknownFacts.filter(f=>unread(b,f)||f.coverageStatus==='unsupported').map(f=>f.identity.sourceKey));
      const decodedEqual=(before:UnknownFact,fact:UnknownFact)=>{
        const hashes=new Set(before.sourceEvidenceIds.map(e=>baseline.decodedEvidenceHashes?.[e]).filter(Boolean));
        return fact.sourceEvidenceIds.some(e=>current.decodedEvidenceHashes?.[e]&&hashes.has(current.decodedEvidenceHashes[e]));
      };
      const aliases=new Map(audit.dispositions.filter(d=>d.tier==='relationship').map(d=>[old.get(d.oldFactId!)?.identity.functionId,now.get(d.newFactId!)?.identity.functionId]));
      for(const match of audit.dispositions) {
        const before=match.oldFactId?old.get(match.oldFactId)!:null;
        const fact=match.newFactId?now.get(match.newFactId)!:null;
        const id=match.matchedIdentity;
        const detail={match};
        if(fact&&unread(b,fact)) {
          if(!before||before.semanticHash!==fact.semanticHash||!unread(a,before)||stable(before.location)!==stable(fact.location))event('source_unavailable',id,before,fact,'来源成员读取或解密失败；变化的来源定位已保留，不能判定技术等价或删除',[],undefined,{...detail,reasonCode:'source_read_failed'});
          continue;
        }
        if(!before||!fact) {
          const f=fact??before!;
          const hasHypotheses=Boolean(match.activePoolId||match.deferredPoolId);
          if(before&&(before.coverageStatus==='confirmed'||before.coverageStatus==='partial'))event('coverage_regression',id,before,fact,'旧解释无法继续核对；未判定删除',[],undefined,detail);
          else if(f.identityStatus!=='stable'||hasHypotheses)event('identity_ambiguous',id,before,fact,'来源证据仍保留，跨版本对应关系无法证明；候选及延迟假设可追踪',[],undefined,{...detail,reasonCode:(match.ambiguityReason??'candidate_unresolved') as CoverageReasonCode});
          else if(before) {
            if(sameSource||b.sourceStatus==='partial'||currentIncompleteSources.has(f.identity.sourceKey))
              event('identity_ambiguous',id,before,fact,'当前来源未完整读取或同图观察不一致，不能确认历史观察的去留',[],undefined,{...detail,reasonCode:'candidate_unresolved'});
            else event('unknown_observation_removed',id,before,fact,'完整可读来源中未再发现该静态观察，且没有未决后继；不声称玩法机制已删除',[],undefined,detail);
          }
          else if(!sameSource&&(a.sourceStatus==='partial'||incompleteSources.has(f.identity.sourceKey)))event('identity_ambiguous',id,before,fact,'基线来源未能完整读取或解释；当前观察不能证明是新增机制',[],undefined,{...detail,reasonCode:'candidate_unresolved',context:baselineSources.get(f.identity.sourceKey)??baselineSources.get('map:root')});
          else if(sameSource)event('knowledge_gain',id,before,fact,'同一地图增加来源观察；不是地图新增玩法',[],'discovery',detail);
          else event('unknown_mechanic_added',id,before,fact,'可读来源中存在新的静态对象，且没有未决前身；运行效果仍待核实',[],undefined,detail);
          continue;
        }
        if(match.tier==='ambiguous'||before.identityStatus!=='stable'||fact.identityStatus!=='stable') {
          if(before.contentHash!==fact.contentHash||stable(before.location)!==stable(fact.location))event('identity_ambiguous',id,before,fact,'未分类储存区域身份仍有歧义，未声称来源消失',[],undefined,{...detail,reasonCode:'source_identity_ambiguous'});
          continue;
        }
        if(rank[fact.coverageStatus]<rank[before.coverageStatus]&&(before.coverageStatus==='confirmed'||before.coverageStatus==='partial')) {
          event('coverage_regression',id,before,fact,'原有解释下降；伤害方向和删除均未确认',[],undefined,detail);continue;
        }
        if(rank[fact.coverageStatus]>rank[before.coverageStatus]&&sameSource) {
          event('knowledge_gain',id,before,fact,'同一地图获得更多解释；不是地图更新',[],'interpretation',detail);continue;
        }
        const x=audit.features[before.unknownFactId],y=audit.features['current:'+fact.unknownFactId];
        if(match.proof) {event('provenance_change',id,before,fact,'函数更名已有一对一正文与静态 owner 关系证明，原事实与别名均保留',[],undefined,{...detail,proof:match.proof,reasonCode:'function_renamed_candidate'});continue;}
        if(before.semanticHash!==fact.semanticHash) {
          if(sameSource)event('identity_ambiguous',id,before,fact,'同一原图的解释输出不一致，未判断地图变化',[],undefined,{...detail,reasonCode:'candidate_unresolved'});
          else if(x.verified&&y.verified&&!x.dynamicRisk&&!y.dynamicRisk&&x.localHash&&x.localHash===y.localHash) {
            event('technical_change',id,before,fact,'局部作用域变量更名；有序运算、条件、参数和字面量保持相同',[],undefined,{...detail,proof:equivalence(before,fact,'local_alpha_rename',{localScopeOnly:true,orderedTokensEqual:true,literalsExact:true,noDynamicLookup:true})});
          } else if(aliases.size&&x.verified&&y.verified&&!x.dynamicRisk&&!y.dynamicRisk&&x.references.length&&stable(x.references.map(r=>({...r,target:aliases.get(r.target)??r.target})))===stable(y.references)) {
            event('technical_change',id,before,fact,'仅静态调用目标的已证明函数别名更新，完整有序 caller site 仍相同',[],undefined,{...detail,proof:equivalence(before,fact,'static_reference_rename',{provenTargetAliases:true,wholeCallerSitesEqual:true,literalsExact:true,noDynamicLookup:true})});
          } else event('unknown_mechanic_change',id,before,fact,'静态正文发生变化或等价约束不满足，运行效果仍未知',[],undefined,detail);
        } else if(before.contentHash!==fact.contentHash) {
          const lexical=x.verified&&y.verified&&!x.dynamicRisk&&!y.dynamicRisk&&x.lexicalHash===y.lexicalHash;
          const storage=!x.functionId&&!y.functionId&&before.sourcePresence==='present'&&fact.sourcePresence==='present'&&decodedEqual(before,fact);
          if(lexical||storage)event('technical_change',id,before,fact,storage?'可读解码内容一致，仅储存表示改变':'仅空白/注释变化，有序语法 token 完全相同',[],undefined,{...detail,reasonCode:storage?'member_repacked':undefined,proof:equivalence(before,fact,storage?'decoded_member_repack':'lexical_formatting',{sameStableIdentity:true,semanticContentExact:true,variantContextEqual:true,noSourceReadFailure:true,noSemanticRewrite:true})});
          else event('unknown_mechanic_change',id,before,fact,'原始表示改变，但动态/不支持结构阻止等价证明，继续保留未知',[],undefined,detail);
        } else if(stable(before.location)!==stable(fact.location)) {
          if(x.functionId?(!x.verified||!y.verified||x.dynamicRisk||y.dynamicRisk):!decodedEqual(before,fact)) {event('unknown_mechanic_change',id,before,fact,'来源位置发生变化，但动态或无法校验的解码内容阻止等价证明',[],undefined,detail);continue;}
          event('provenance_change',id,before,fact,'原始内容保持相同，仅来源位置或声明顺序改变',[],undefined,{...detail,proof:equivalence(before,fact,'exact_content_relocation',{rawRegionContentEqual:true,stableVariantIdentity:true,coordinatesNotIdentity:true,noSemanticRewrite:true})});
        }
      }
      compactIdentityFeatures(audit,baseline,current);
    }
  }
  for (const known of knownEvents) {
    if (known.type==='PARSER_COVERAGE_REGRESSION') event('coverage_regression',known.factId,null,null,'现有 Phase 1 已记录公式/事实解释下降；保持方向未知');
    else if (known.type==='KNOWLEDGE_GAIN') event('knowledge_gain',known.factId,null,null,'现有 Phase 1 已记录事实解释回升；不声称地图玩法变化',[],'interpretation');
  }
  report.events.sort((x,y)=>x.eventId.localeCompare(y.eventId));report.summary.total=report.events.length;
  return report;
}

export function selectDataCoverageEvents(report: DataCoverageComparisonReport, options: {enabled?: boolean; includeTechnical?: boolean; includeKnowledge?: boolean} = {}) {
  if (options.enabled===false) return [];
  return report.events.filter(event=>
    (event.changeClass!=='technical_change'&&event.changeClass!=='provenance_change'||options.includeTechnical)
    &&(event.changeClass!=='knowledge_change'||options.includeKnowledge));
}

/** Optional immutable audit persistence; collection and statistics ignore visibility. */
export async function persistDataCoverageComparison(directory: string, report: DataCoverageComparisonReport) {
  let cursor=await realpath(directory);
  for (const part of ['artifacts','coverage','comparisons']) {
    cursor=path.join(cursor,part);
    try {const info=await lstat(cursor);if (info.isSymbolicLink()||!info.isDirectory()) throw new Error('unsafe_audit_directory');}
    catch (error) {if ((error as NodeJS.ErrnoException).code!=='ENOENT') throw error;await mkdir(cursor);}
  }
  const serialized=JSON.stringify(report,null,2)+'\n';const name=hash(report)+'.json';
  const destination=path.join(cursor,name);
  try {
    const existing=await lstat(destination);
    if (existing.isSymbolicLink()||!existing.isFile()||await readFile(destination,'utf8')!==serialized) throw new Error('audit_archive_collision');
    return destination;
  } catch(error) {if ((error as NodeJS.ErrnoException).code!=='ENOENT') throw error;}
  const temporary=path.join(cursor,randomUUID()+'.tmp');const file=await open(temporary,'wx');
  try {await file.writeFile(serialized,'utf8');await file.sync();} finally {await file.close();}
  await rename(temporary,destination);return destination;
}
