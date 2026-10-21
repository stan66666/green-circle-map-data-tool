import {execFileSync} from 'node:child_process';
import {mkdtempSync,readFileSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {readCanonicalFactSnapshot} from '../canonical-coverage-service.js';
import {readMechanicSnapshot,validateMechanicDocument} from '../mechanic-fact-service.js';
import type {MechanicFactDocument} from '@/shared/types/mechanic-fact.js';

describe('Phase 3 raw evidence and retained Unknown are the authority',()=>{
  let root:string,directory:string,sha:string;
  beforeEach(()=>{
    root=mkdtempSync(path.join(tmpdir(),'mechanic-fixture-'));directory=path.join(root,'map');
    sha=execFileSync('python',['-B','-c',[
      'import sys;from pathlib import Path;sys.path[:0]=["tools","tests"]',
      'from test_coverage_ledger import mpq_fixture',
      'from coverage_ledger import CoverageLedger,active,file_hash',
      'from build_source_inventory import build_source_inventory',
      'from build_coverage_facts import build_coverage_facts',
      'from build_mechanic_facts import build_mechanic_facts',
      'p=Path(sys.argv[1]);s=p/"sample.w3x";mpq_fixture(s,script_bytes=b"function F takes unit u returns nothing\\ncall BlzSetUnitArmor(u,10)\\nendfunction")',
      'ledger=CoverageLedger(p/"map",s)',
      'with active(ledger):build_source_inventory(ledger)',
      'ledger.finish();build_coverage_facts(p/"map");build_mechanic_facts(p/"map");print(file_hash(s))',
    ].join('\n'),root],{encoding:'utf8'}).trim();
  });
  afterEach(()=>{rmSync(root,{recursive:true,force:true});});
  it('reads persistent sidecar without editing canonical Unknown or Gap',async()=>{
    const canonical=await readCanonicalFactSnapshot(directory,sha),before=JSON.stringify(canonical.unknownLayer);
    const result=await readMechanicSnapshot(directory,canonical);expect(result.issues).toEqual([]);expect(result.availability).toBe('available');
    expect(result.document!.mechanics.length).toBeGreaterThan(0);expect(JSON.stringify(canonical.unknownLayer)).toBe(before);
    expect(result.document!.reconciliation.length).toBe(canonical.unknownLayer!.unknownFacts.length);
  });
  it('fails closed on lineage, missing reconciliation, source, or certification forgery',async()=>{
    const canonical=await readCanonicalFactSnapshot(directory,sha),result=await readMechanicSnapshot(directory,canonical);
    const original=result.document!;
    for(const mutate of [
      (d:MechanicFactDocument)=>{d.mechanics[0].sourceEvidenceIds=['missing'];},
      (d:MechanicFactDocument)=>{d.reconciliation.pop();},
      (d:MechanicFactDocument)=>{d.resolutions[0].proof.native='fake';},
      (d:MechanicFactDocument)=>{d.mechanics[0].playerEffectState='confirmed';},
      (d:MechanicFactDocument)=>{d.mechanics[0].dependencyFactIds=['not-a-fact'];},
      (d:MechanicFactDocument)=>{d.mechanics[0].snapshotId='map:wrong';},
    ]){const copy=structuredClone(original);mutate(copy);expect(()=>validateMechanicDocument(copy,canonical,original.unknownGraphSha256)).toThrow();}
  });
  it('rejects traversal and truncated JSON, distinguishes legacy missing',async()=>{
    const canonical=await readCanonicalFactSnapshot(directory,sha),pointer=path.join(directory,'artifacts/coverage/mechanics/manifest.json');
    const original=JSON.parse(readFileSync(pointer,'utf8'));writeFileSync(pointer,JSON.stringify({...original,graphFile:'../escape.json'}));
    expect((await readMechanicSnapshot(directory,canonical)).availability).toBe('source_unavailable');
    writeFileSync(pointer,'{');expect((await readMechanicSnapshot(directory,canonical)).availability).toBe('source_unavailable');
    rmSync(pointer);expect((await readMechanicSnapshot(directory,canonical)).availability).toBe('legacy_missing');
  });
  it('rechecks archive bytes after an earlier successful read',async()=>{
    const canonical=await readCanonicalFactSnapshot(directory,sha);
    expect((await readMechanicSnapshot(directory,canonical)).availability).toBe('available');
    const manifest=JSON.parse(readFileSync(path.join(directory,'artifacts/coverage/mechanics/manifest.json'),'utf8'));
    const file=path.join(directory,'artifacts/coverage/mechanics',manifest.graphFile);
    const bytes=readFileSync(file);bytes[0]^=1;writeFileSync(file,bytes);
    const result=await readMechanicSnapshot(directory,canonical);
    expect(result.availability).toBe('source_unavailable');
    expect(result.issues).toEqual(['mechanic_archive_integrity_failed']);
  });
});
