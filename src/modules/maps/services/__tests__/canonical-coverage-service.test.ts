import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { readCanonicalFactSnapshot, projectCanonicalAudit } from '../canonical-coverage-service.js';
import {buildDataCoverageComparison} from '@/modules/comparison/services/data-coverage-comparison-service.js';

describe('canonical unknown extension uses A1 evidence without changing known facts', () => {
  let root: string;
  beforeEach(() => {root=mkdtempSync(path.join(tmpdir(),'coverage-a2-'));});
  afterEach(() => {rmSync(root,{recursive:true,force:true});});
  function fixture() {
    const result=execFileSync('python',['-B','-c',[
      'import sys,json;from pathlib import Path;sys.path[:0]=["tools","tests"]',
      'from test_coverage_ledger import mpq_fixture',
      'from coverage_ledger import CoverageLedger,active,file_hash',
      'from build_source_inventory import build_source_inventory',
      'from build_coverage_facts import build_coverage_facts',
      'r=Path(sys.argv[1]);s=r/"sample.w3x";mpq_fixture(s,unknown=True)',
      'l=CoverageLedger(r/"map",s)',
      'with active(l): build_source_inventory(l)',
      'l.finish();d=build_coverage_facts(r/"map");print(json.dumps({"sha":file_hash(s),"facts":len(d["unknownFacts"])}))',
    ].join('\n'),root],{encoding:'utf8'});
    return JSON.parse(result) as {sha: string; facts: number};
  }
  it('joins the original known layer and validated unknown records',async()=>{
    const value=fixture();const known={mapSha256:value.sha,facts:[{id:'known'}]} as any;
    const snapshot=await readCanonicalFactSnapshot(path.join(root,'map'),value.sha,known);
    expect(snapshot.unknownAvailability).toBe('available');expect(snapshot.knownLayer).toBe(known);
    expect(snapshot.unknownLayer?.unknownFacts.length).toBe(value.facts);
    expect(snapshot.unknownLayer?.coverageGaps.length).toBeGreaterThan(0);
  });
  it('keeps a legacy absence explicit rather than returning a false empty collection',async()=>{
    const value=await readCanonicalFactSnapshot(root,'a'.repeat(64));
    expect(value.unknownAvailability).toBe('legacy_missing');expect(value.unknownLayer).toBeNull();
  });
  it('turns every audit display off without changing evidence, fact or gap counts',async()=>{
    const value=fixture();const directory=path.join(root,'map');
    const original=readFileSync(path.join(directory,'artifacts/coverage/facts/manifest.json'));
    const snapshot=await readCanonicalFactSnapshot(directory,value.sha);
    const shown=projectCanonicalAudit(snapshot,{unknowns:true,gaps:true});
    const hidden=projectCanonicalAudit(snapshot,{unknowns:false,gaps:false});
    expect(hidden.unknowns).toEqual([]);expect(hidden.gaps).toEqual([]);expect(hidden.counts).toEqual(shown.counts);
    expect(hidden.counts.facts).toBeGreaterThan(0);
    expect(readFileSync(path.join(directory,'artifacts/coverage/facts/manifest.json'))).toEqual(original);
    expect(projectCanonicalAudit(await readCanonicalFactSnapshot(directory,value.sha),{unknowns:true,gaps:true}).counts).toEqual(shown.counts);
  });
  it('fails closed on changed raw bytes, bad graph or snapshot mismatch',async()=>{
    const value=fixture();const directory=path.join(root,'map');
    expect((await readCanonicalFactSnapshot(directory,'b'.repeat(64))).unknownAvailability).toBe('source_unavailable');
    const source=JSON.parse(readFileSync(path.join(directory,'artifacts/coverage/runs',
      JSON.parse(readFileSync(path.join(directory,'artifacts/coverage/manifest.json'),'utf8')).coverageRunId,'source_inventory.json'),'utf8')).members[0].rawBytesRef.path;
    writeFileSync(path.join(directory,source),'corrupt');
    expect((await readCanonicalFactSnapshot(directory,value.sha)).unknownAvailability).toBe('source_unavailable');
  });
  it('distinguishes a missing original raw source from identity ambiguity',async()=>{
    const value=fixture(),directory=path.join(root,'map');
    const before=await readCanonicalFactSnapshot(directory,value.sha);
    const pointer=JSON.parse(readFileSync(path.join(directory,'artifacts/coverage/facts/manifest.json'),'utf8'));
    const inventory=JSON.parse(readFileSync(path.join(directory,'artifacts/coverage/runs',pointer.coverageRunId,'source_inventory.json'),'utf8'));
    const relative=inventory.members.find((m:any)=>m.sourceKind==='map_root').rawBytesRef.path;
    const target=path.resolve(directory,relative);expect(target.startsWith(directory+path.sep)).toBe(true);rmSync(target);
    const missing=await readCanonicalFactSnapshot(directory,value.sha);
    expect(missing.unknownAvailability).toBe('source_unavailable');expect(missing.issues[0]).toMatch(/^source_missing:/);
    expect(buildDataCoverageComparison(before,missing,value.sha,value.sha).events[0]).toMatchObject({type:'source_unavailable',reasonCode:'source_missing'});
  });
});
