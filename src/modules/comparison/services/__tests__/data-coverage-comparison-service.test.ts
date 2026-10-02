import {createHash} from 'node:crypto';
import {candidateIds} from '../unknown-identity-matcher.js';
import { execFileSync } from 'node:child_process';
import { mkdtempSync,readFileSync,rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { CanonicalFactSnapshot, DataCoverageFactDocument } from '@/shared/types/data-coverage.js';
import { buildDataCoverageComparison,selectDataCoverageEvents,persistDataCoverageComparison } from '../data-coverage-comparison-service.js';
import { readCanonicalFactSnapshot } from '@/modules/maps/services/canonical-coverage-service.js';

const a='a'.repeat(64),b='b'.repeat(64);
function source(text:string,sha=a):CanonicalFactSnapshot {
  const json=execFileSync('python',['-B','-c',[
    'import sys,json;sys.path.insert(0,"tools")',
    'from build_coverage_facts import UnknownBuilder,builder_identity',
    'from snapshot_identity import snapshot_identity',
    's=sys.argv[2];x=UnknownBuilder("map:"+s,s,snapshot_identity(s));x.script("script:j",sys.argv[1],"evidence:raw")',
    'print(json.dumps({"schemaVersion":1,"builderVersion":"a2-1","builderIdentity":builder_identity(),"canonicalExtension":"unknown_observations","snapshotId":"map:"+s,"sourceSha256":s,"parserIdentity":snapshot_identity(s),"coverageRunId":"run","sourceStatus":"available","unknownFacts":list(x.facts.values()),"coverageGaps":list(x.gaps.values()),"evidenceIds":["evidence:raw"],"observationScope":"static_source_observations_not_gameplay","generatedAt":"fixture"}))',
  ].join('\n'),text,sha],{encoding:'utf8'});
  return {knownLayer:null,unknownLayer:JSON.parse(json) as DataCoverageFactDocument,unknownAvailability:'available',issues:[],identityEvidence:{'evidence:raw':{text,encoding:'utf-8',rawHash:createHash('sha256').update(text).digest('hex')}}};
}
const functionText=(n:number)=>`function F takes nothing returns nothing\ncall Do(${n})\nendfunction`;
describe('A3 unknown changes never become gameplay direction',()=>{
  it('reports a newly observed trigger without asserting new gameplay',()=>{
    const old=source(functionText(1));const now=source(functionText(1)+'\nfunction Hidden takes nothing returns nothing\ncall TriggerAddAction(t,function Action)\nendfunction',b);
    const report=buildDataCoverageComparison(old,now,a,b);
    expect(report.events.some(e=>e.type==='unknown_mechanic_added')).toBe(true);
    expect(report.events.every(e=>e.gameplayDirection==='unknown'&&!e.gameplayEffectConfirmed)).toBe(true);
    expect(report.summary.gameplayChanges).toBe(0);
  });
  it('inverts an unmatched stable observation without claiming gameplay deletion',()=>{
    const old=source(functionText(1));
    const now=source(functionText(1)+'\nfunction Hidden takes nothing returns nothing\ncall TriggerAddAction(t,function Action)\nendfunction',b);
    const forward=buildDataCoverageComparison(old,now,a,b);
    const reverse=buildDataCoverageComparison(now,old,b,a);
    const additions=forward.events.filter(e=>e.type==='unknown_mechanic_added');
    const removals=reverse.events.filter(e=>e.type==='unknown_observation_removed');
    expect(additions.length).toBeGreaterThan(0);
    expect(removals.map(e=>e.baselineFactId).sort()).toEqual(additions.map(e=>e.currentFactId).sort());
    expect(removals.every(e=>e.currentFactId===null&&!e.gameplayEffectConfirmed&&e.gameplayDirection==='unknown')).toBe(true);
    const partial=structuredClone(old);partial.unknownLayer!.sourceStatus='partial';
    const incomplete=buildDataCoverageComparison(now,partial,b,a);
    expect(incomplete.summary.byType.unknown_observation_removed).toBe(0);
    expect(incomplete.events.filter(e=>removals.some(r=>r.baselineFactId===e.baselineFactId)).every(e=>e.type==='identity_ambiguous')).toBe(true);
  });
  it('transports Phase 1 knowledge inverses on different source maps without gameplay',()=>{
    const old=source(functionText(1)),now=source(functionText(1),b);
    const forward=buildDataCoverageComparison(old,now,a,b,[{factId:'fact:formula',type:'PARSER_COVERAGE_REGRESSION',baselineState:'known',currentState:'unknown',gameplayDirection:'unknown'}]);
    const reverse=buildDataCoverageComparison(now,old,b,a,[{factId:'fact:formula',type:'KNOWLEDGE_GAIN',baselineState:'unknown',currentState:'known',gameplayDirection:'unknown'}]);
    expect(forward.events.filter(e=>e.factId==='fact:formula')).toHaveLength(1);
    expect(reverse.events.filter(e=>e.factId==='fact:formula')).toHaveLength(1);
    expect(reverse.events.find(e=>e.factId==='fact:formula')).toMatchObject({type:'knowledge_gain',knowledgeScope:'interpretation',gameplayEffectConfirmed:false,gameplayDirection:'unknown'});
  });
  it('matches a function across changed values and locations',()=>{
    const report=buildDataCoverageComparison(source(functionText(1)),source('// moved\n'+functionText(2),b),a,b);
    expect(report.summary.byType.unknown_mechanic_change).toBe(1);expect(report.summary.byType.unknown_mechanic_added).toBe(0);
  });
  it('retains the Phase 1 failed formula as coverage regression and a historical gap',()=>{
    const report=buildDataCoverageComparison(source(functionText(1)),source(functionText(1),b),a,b,
      [{factId:'fact:formula',type:'PARSER_COVERAGE_REGRESSION',baselineState:'known',currentState:'unknown',gameplayDirection:'unknown'}]);
    expect(report.summary.byType.coverage_regression).toBe(1);expect(report.comparisonGaps[0].category).toBe('parse_regression');
    expect(report.events.find(e=>e.factId==='fact:formula')?.gameplayDirection).toBe('unknown');
  });
  it('reports same-map parser knowledge gain instead of a map change',()=>{
    const old=source(functionText(1));const now=structuredClone(old);
    now.unknownLayer!.parserIdentity!.parserBuildSha256='f'.repeat(64);
    now.unknownLayer!.unknownFacts[0].coverageStatus='confirmed';now.unknownLayer!.unknownFacts[0].knowledgeState='known';
    now.knownLayer={mapSha256:a,facts:[{id:'fact:known',status:'confirmed'}]} as any;
    now.unknownLayer!.unknownFacts[0].resolution={type:'knowledge_gain',snapshotId:`map:${a}`,sourceSha256:a,
      knownFactIds:['fact:known'],evidenceIds:['evidence:raw'],reason:'Explicit canonical evidence binding',recordedAt:'fixture'};
    const report=buildDataCoverageComparison(old,now,a,a);
    expect(report.summary.byType.knowledge_gain).toBe(1);expect(report.summary.byType.unknown_mechanic_change).toBe(0);
    expect(report.summary.byType.unknown_mechanic_added).toBe(0);
  });
  it('requires a proof for local rename and keeps numbers and reflective names exact',()=>{
    const old='function F takes integer x returns integer\nreturn x+10\nendfunction';
    const now='function F takes integer y returns integer\nreturn y+10\nendfunction';
    const report=buildDataCoverageComparison(source(old),source(now,b),a,b);
    expect(report.summary.byType.technical_change).toBe(1);expect(selectDataCoverageEvents(report)).toEqual([]);
    const changed=buildDataCoverageComparison(source(old),source(now.replace('10','20'),b),a,b);
    expect(changed.summary.byType.unknown_mechanic_change).toBe(1);
    const reflective=buildDataCoverageComparison(source('function F takes nothing returns nothing\ncall ExecuteFunc("Foo")\nendfunction'),
      source('function F takes nothing returns nothing\ncall ExecuteFunc("Bar")\nendfunction',b),a,b);
    expect(reflective.summary.byType.unknown_mechanic_change).toBeGreaterThan(0);
  });
  it('preserves candidates for ambiguous function renaming and does not force additions/deletions',()=>{
    const report=buildDataCoverageComparison(source(functionText(1)),source(functionText(1).replace('function F','function Q'),b),a,b);
    expect(report.summary.byType.unknown_mechanic_added).toBe(0);
    expect(report.events.every(e=>e.type==='identity_ambiguous'&&e.deferredPoolId)).toBe(true);
  });
  it('does not infer absence from missing evidence, changed policy or an old artifact',()=>{
    const old=source(functionText(1));const missing:CanonicalFactSnapshot={knownLayer:null,unknownLayer:null,unknownAvailability:'legacy_missing',issues:['legacy_missing']};
    expect(buildDataCoverageComparison(old,missing,a,b).events[0].type).toBe('source_unavailable');
    const now=source(functionText(2),b);now.unknownLayer!.parserIdentity!.configSha256='c'.repeat(64);
    expect(buildDataCoverageComparison(old,now,a,b).summary.byType.unknown_mechanic_change).toBe(0);
    expect(buildDataCoverageComparison(old,now,a,b).availability).toBe('source_unavailable');
  });
  it('keeps totals/audit events unchanged when every display is disabled and persists them',async()=>{
    const report=buildDataCoverageComparison(source(functionText(1)),source(functionText(2),b),a,b);
    const saved=JSON.stringify(report);expect(selectDataCoverageEvents(report,{enabled:false})).toEqual([]);expect(JSON.stringify(report)).toBe(saved);
    const root=mkdtempSync(path.join(tmpdir(),'coverage-events-'));
    try {const file=await persistDataCoverageComparison(root,report);expect(JSON.parse(readFileSync(file,'utf8'))).toEqual(report);expect(await persistDataCoverageComparison(root,report)).toBe(file);}
    finally {rmSync(root,{recursive:true,force:true});}
  });
  it('recognizes comments and relocation as technical or provenance rather than gameplay',()=>{
    const old=source(functionText(1));const comment=source(functionText(1).replace('call Do','// note\ncall Do'),b);
    expect(buildDataCoverageComparison(old,comment,a,b).summary.byType.technical_change).toBe(1);
    const moved=source('\n\n'+functionText(1),b);
    expect(buildDataCoverageComparison(old,moved,a,b).summary.byType.provenance_change).toBe(1);
  });
  it('runs new trigger discovery end to end through real MPQ, A1 bytes and canonical validation',async()=>{
    const root=mkdtempSync(path.join(tmpdir(),'coverage-end-to-end-'));
    try {
      const snapshots:CanonicalFactSnapshot[]=[];const shas:string[]=[];
      for (const [name,text] of [['old',functionText(1)],['new',functionText(1)+'\nfunction Hidden takes nothing returns nothing\ncall TriggerAddAction(t,function Action)\nendfunction']]) {
        const directory=path.join(root,name);
        const out=execFileSync('python',['-B','-c',[
          'import sys,json;from pathlib import Path;sys.path[:0]=["tools","tests"]',
          'from test_coverage_ledger import mpq_fixture',
          'from coverage_ledger import CoverageLedger,active,file_hash',
          'from build_source_inventory import build_source_inventory',
          'from build_coverage_facts import build_coverage_facts',
          'from snapshot_identity import snapshot_identity',
          'r=Path(sys.argv[1]);r.mkdir();s=r/"map.w3x";mpq_fixture(s,script_bytes=sys.argv[2].encode());h=file_hash(s)',
          'l=CoverageLedger(r,s,parser_identity=snapshot_identity(h))',
          'with active(l): build_source_inventory(l)',
          'l.finish();d=build_coverage_facts(r);print(json.dumps({"sha":h,"facts":len(d["unknownFacts"]),"gaps":len(d["coverageGaps"])}))',
        ].join('\n'),directory,text],{encoding:'utf8'});
        const result=JSON.parse(out);shas.push(result.sha);
        const canonical=await readCanonicalFactSnapshot(directory,result.sha);snapshots.push(canonical);
        expect(canonical.unknownAvailability).toBe('available');expect(result.gaps).toBeGreaterThan(0);
        expect(canonical.unknownLayer?.unknownFacts.every(f=>f.sourceEvidenceIds.length>0)).toBe(true);
      }
      const report=buildDataCoverageComparison(snapshots[0],snapshots[1],shas[0],shas[1]);
      expect(report.events.some(e=>e.type==='unknown_mechanic_added'&&e.currentFactId)).toBe(true);
      expect(report.summary.gameplayChanges).toBe(0);
    } finally {rmSync(root,{recursive:true,force:true});}
  });
  it('rejects an unproved claim of confirmed knowledge',()=>{
    const old=source(functionText(1));const now=structuredClone(old);
    now.unknownLayer!.unknownFacts[0].coverageStatus='confirmed';
    const report=buildDataCoverageComparison(old,now,a,a);
    expect(report.availability).toBe('source_unavailable');expect(report.summary.byType.knowledge_gain).toBe(0);
  });
  it('proves physical MPQ compression repack through decoded A1 bytes',async()=>{
    const root=mkdtempSync(path.join(tmpdir(),'coverage-repack-'));
    try {
      const result=JSON.parse(execFileSync('python',['-B','-c',[
        'import sys,json,struct,zlib;from pathlib import Path;sys.path[:0]=["tools","tests"]',
        'from test_coverage_ledger import mpq_fixture,encrypt_table',
        'import analyze_w3x as a',
        'from coverage_ledger import CoverageLedger,active,file_hash',
        'from build_source_inventory import build_source_inventory',
        'from build_coverage_facts import build_coverage_facts',
        'from snapshot_identity import snapshot_identity',
        'r=Path(sys.argv[1]);payload=b"uninterpreted mechanism\\x00"*100;out=[]',
        'for name in ["old","new"]:',
        ' d=r/name;d.mkdir();s=d/"map.w3x";mpq_fixture(s,unknown=True,listfile=True,script_bytes=payload)',
        ' if name=="new":',
        '  raw=s.read_bytes();start=32+8*16+2*16;compressed=b"\\x02"+zlib.compress(payload);tail=raw[start+len(payload):]',
        '  blocks=struct.pack("<IIII",start,len(compressed),len(payload),a.MPQ_FILE_EXISTS|a.MPQ_FILE_SINGLE_UNIT|a.MPQ_FILE_COMPRESS)+struct.pack("<IIII",start+len(compressed),len(tail),len(tail),a.MPQ_FILE_EXISTS|a.MPQ_FILE_SINGLE_UNIT)',
        '  header=bytearray(raw[:32]);struct.pack_into("<I",header,8,start+len(compressed)+len(tail));s.write_bytes(header+raw[32:160]+encrypt_table(blocks,a.mpq_hash("(block table)",3))+compressed+tail)',
        ' h=file_hash(s);l=CoverageLedger(d,s,parser_identity=snapshot_identity(h))',
        ' with active(l):build_source_inventory(l)',
        ' l.finish();build_coverage_facts(d);out.append(h)',
        'print(json.dumps(out))',
      ].join('\n'),root],{encoding:'utf8'}));
      const old=await readCanonicalFactSnapshot(path.join(root,'old'),result[0]);
      const now=await readCanonicalFactSnapshot(path.join(root,'new'),result[1]);
      expect(old.unknownAvailability).toBe('available');expect(now.unknownAvailability).toBe('available');
      const report=buildDataCoverageComparison(old,now,result[0],result[1]);
      expect(report.events.some(e=>e.reasonCode==='member_repacked'&&e.equivalenceProof?.proofType==='decoded_member_repack')).toBe(true);
      expect(report.summary.byType.source_unavailable).toBe(0);
    } finally {rmSync(root,{recursive:true,force:true});}
  });
  it('retains all large ambiguous candidate lists through normalized references',()=>{
    const functions=(prefix:string)=>Array.from({length:40},(_,i)=>`function ${prefix}${i} takes nothing returns nothing\ncall Do(${i})\nendfunction`).join('\n');
    const report=buildDataCoverageComparison(source(functions('Old')),source(functions('New'),b),a,b);
    expect(report.events).toHaveLength(80);expect(report.identityAudit).toBeDefined();
    for (const event of report.events) {
      expect(event.type).toBe('identity_ambiguous');expect(event.candidateRelation).toEqual([]);
      const disposition=report.identityAudit!.dispositions.find(d=>d.matchedIdentity===event.factId)!;
      expect(candidateIds(report.identityAudit!,disposition)).toHaveLength(40);
    }
    expect(JSON.parse(JSON.stringify(report)).identityAudit).toEqual(report.identityAudit);
  });
});
