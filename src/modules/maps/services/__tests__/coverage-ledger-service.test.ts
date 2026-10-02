import { createHash } from 'node:crypto';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { receiveMap, finishReceipt, registrationRolledBack, ensureRootReceipt, beginProcess, finishProcess } from '../coverage-ledger-service.js';
import { PythonMapArtifactRunner } from '../map-artifact-runner.js';
import { BackupService } from '@/modules/backup/services/backup-service.js';

describe('A1 cross-language receipt and process boundary', () => {
  let root: string;
  beforeEach(() => {root=mkdtempSync(path.join(tmpdir(),'coverage-a1-'));});
  afterEach(() => {rmSync(root,{recursive:true,force:true});});
  function fixture() {
    const source=path.join(root,'map.w3x');const bytes=Buffer.from('raw\x00\r\n中文');writeFileSync(source,bytes);
    return {source,bytes,hash:createHash('sha256').update(bytes).digest('hex'),directory:path.join(root,'maps','map-1')};
  }
  it('keeps intake bytes and failure after registration rollback',async()=>{
    const value=fixture();const receipt=await receiveMap(path.join(root,'maps'),'map-1',value.source,value.hash);
    await finishReceipt(receipt,'stored');await registrationRolledBack(path.join(root,'maps'),'map-1');
    const result=JSON.parse(readFileSync(path.join(receipt.directory,'manifest.json'),'utf8'));
    expect(result.status).toBe('registration_failed');
    expect(readFileSync(path.join(root,'maps',result.rawBytesRef))).toEqual(value.bytes);
  });
  it('records missing source and rejected hash rather than empty success',async()=>{
    const value=fixture();await expect(receiveMap(path.join(root,'maps'),'map-1',value.source,'0'.repeat(64))).rejects.toThrow('仓库副本哈希');
    const directory=readdirSync(path.join(root,'maps','.coverage-intake')).find(v=>v!=='blobs')!;
    const receipt=JSON.parse(readFileSync(path.join(root,'maps','.coverage-intake',directory,'manifest.json'),'utf8'));
    expect(receipt.status).toBe('read_failed');expect(receipt.rawBytesRef).toBeTruthy();
  });
  it('validates TS receipt with the Python reader and records process failure',async()=>{
    const value=fixture();await ensureRootReceipt(value.directory,value.source,value.hash);
    const context=await beginProcess(value.directory);await finishProcess(context,new Error('spawn ENOENT'));
    const result=execFileSync('python',['-B','-c',
      'import sys;from pathlib import Path;sys.path.insert(0,"tools");from coverage_ledger import validate_run;import json;print(json.dumps(validate_run(sys.argv[1],sys.argv[2])))',
      value.directory,context.run],{cwd:process.cwd(),encoding:'utf8'});
    expect(JSON.parse(result).valid).toBe(true);
    expect(readFileSync(path.join(context.run,'processing_results.jsonl'),'utf8')).toContain('interrupted');
  });
  it('creates root evidence before a parser that cannot start',async()=>{
    const value=fixture();const runProcess=vi.fn(async()=>{throw new Error('cannot start parser');});
    const runner=new PythonMapArtifactRunner({pythonExecutable:'missing',runProcess});
    await expect(runner.run({mapId:'map-1',mapVersion:'V1',mapPath:value.source,outputDirectory:value.directory,
      expectedSha256:value.hash,parserVersion:'52',profileSchemaVersion:4,force:false})).rejects.toThrow('cannot start');
    expect(existsSync(path.join(value.directory,'artifacts','coverage','manifest.json'))).toBe(true);
    const manifests=readdirSync(path.join(value.directory,'artifacts','coverage','runs')).map(id=>
      JSON.parse(readFileSync(path.join(value.directory,'artifacts','coverage','runs',id,'manifest.json'),'utf8')));
    expect(manifests.some(m=>m.mode==='process'&&m.status==='failed')).toBe(true);
  });
  it('backs up and restores actual receipt, bytes and failed process ledger',async()=>{
    const value=fixture();await ensureRootReceipt(value.directory,value.source,value.hash);
    const context=await beginProcess(value.directory);await finishProcess(context,new Error('injected failure'));
    const databasePath=path.join(root,'test.db');const database=new DatabaseSync(databasePath);
    database.exec('CREATE TABLE sample(id INTEGER); INSERT INTO sample VALUES(1)');
    const service=new BackupService({database,databasePath,mapsDirectory:path.join(root,'maps'),backupsDirectory:path.join(root,'backups')});
    const backup=await service.create();await service.verify(backup.id);
    const staged=await service.stageRestore(backup.id);database.close();await service.applyStagedRestore(staged);
    expect(readFileSync(path.join(context.run,'processing_results.jsonl'),'utf8')).toContain('interrupted');
    const inventory=JSON.parse(readFileSync(path.join(context.run,'source_inventory.json'),'utf8'));
    expect(inventory.members[0].sourceKind).toBe('map_root');
  });
});
