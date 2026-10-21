import {execFileSync} from 'node:child_process';
import {mkdtempSync,mkdirSync,readFileSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {BackupService} from '../backup-service.js';
import {readCanonicalFactSnapshot} from '@/modules/maps/services/canonical-coverage-service.js';
import {compactCoverage} from '@/modules/maps/services/coverage-compaction.js';
import {readFile as readStored} from '@/modules/maps/services/coverage-storage.js';

it.each(['native','compressed'])('backs up and restores %s A1 bytes, canonical unknown history, gaps and audit events together',async(storage)=>{
  const root=mkdtempSync(path.join(tmpdir(),'phase2-backup-'));
  let database:DatabaseSync|undefined;
  try {
    const mapsDirectory=path.join(root,'maps'),directory=path.join(mapsDirectory,'map-1');mkdirSync(directory,{recursive:true});
    const info=JSON.parse(execFileSync('python',['-B','-c',[
      'import sys,json;from pathlib import Path;sys.path[:0]=["tools","tests"]',
      'from test_coverage_ledger import mpq_fixture',
      'from coverage_ledger import CoverageLedger,active,file_hash',
      'from build_source_inventory import build_source_inventory',
      'from build_coverage_facts import build_coverage_facts',
      'r=Path(sys.argv[1]);s=r/"fixture.w3x";mpq_fixture(s,unknown=True);l=CoverageLedger(r,s)',
      'with active(l):build_source_inventory(l)',
      'l.finish();d=build_coverage_facts(r);print(json.dumps({"sha":file_hash(s)}))',
    ].join('\n'),directory],{encoding:'utf8'}));
    writeFileSync(path.join(directory,'artifacts/manifest.json'),JSON.stringify({mapSha256:info.sha}));
    const index=path.join(directory,'artifacts/coverage/facts/manifest.json');const before=readFileSync(index);
    const events=path.join(directory,'artifacts/coverage/comparisons/sample.json');mkdirSync(path.dirname(events));
    writeFileSync(events,JSON.stringify({type:'source_unavailable',gameplayEffectConfirmed:false}));const eventBytes=readFileSync(events);
    if(storage==='compressed')await compactCoverage(path.join(directory,'artifacts'),info.sha);
    const databasePath=path.join(root,'green-circle.db');database=new DatabaseSync(databasePath);database.exec('CREATE TABLE marker(value TEXT);');
    const service=new BackupService({database,databasePath,mapsDirectory,backupsDirectory:path.join(root,'backups'),now:()=>new Date('2026-10-02T00:00:00Z')});
    const backup=await service.create();await service.verify(backup.id);
    writeFileSync(index,'damaged');writeFileSync(events,'lost');
    const staged=await service.stageRestore(backup.id);database.close();database=undefined;
    await service.applyStagedRestore(staged);
    expect(await readStored(index)).toEqual(before);expect(await readStored(events)).toEqual(eventBytes);
    const snapshot=await readCanonicalFactSnapshot(directory,info.sha);
    expect(snapshot.unknownAvailability).toBe('available');expect(snapshot.unknownLayer!.coverageGaps.length).toBeGreaterThan(0);
  } finally {database?.close();rmSync(root,{recursive:true,force:true});}
});
