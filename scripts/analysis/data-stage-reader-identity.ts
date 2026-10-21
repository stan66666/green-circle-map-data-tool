// Small read-only identity inventory; no artifact parsing, rewriting or map copy.
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {DatabaseSync} from 'node:sqlite';
import path from 'node:path';
import {currentSnapshotRules,snapshotExtractionIdentityMatches} from '../../src/modules/comparison/services/snapshot-identity.js';
const root=path.resolve('docs/audits/data-stage-2026-10-11');
const publication=JSON.parse(await readFile(path.join(root,'compressed-publication.json'),'utf8'));
const rules=currentSnapshotRules();
const db=new DatabaseSync('app_data/database/green-circle.db',{readOnly:true});
const rows=[];
try{
  for(const item of publication.maps){
    const registered=db.prepare('SELECT file_hash FROM maps WHERE id=?').get(item.mapId) as {file_hash:string};
    assert(registered);
    const filename=path.join(item.destination,'manifest.json');
    const before=await readFile(filename);
    const manifest=JSON.parse(before.toString('utf8'));
    const eligible=snapshotExtractionIdentityMatches(manifest.snapshotIdentity,registered.file_hash,rules);
    assert(eligible,`${item.version}: extraction identity not eligible`);
    assert((await readFile(filename)).equals(before));
    rows.push({version:item.version,mapId:item.mapId,sourceSha256:registered.file_hash,eligible,oldIdentityRetained:true});
  }
}finally{db.close();}
assert.equal(rows.length,20);
await writeFile(path.join(root,'reader-identity-current.json'),JSON.stringify({status:'PASS',checkedAt:new Date().toISOString(),scope:'Current-source extraction identity eligibility only. Does not certify complete map/gameplay coverage.',rules,rows},null,2)+'\n');
console.log(JSON.stringify({status:'PASS',eligible:rows.length,parserBuildSha256:rules.parserBuildSha256}));
