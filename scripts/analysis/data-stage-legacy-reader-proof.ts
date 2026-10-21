// Prove the specific virtual paths without running old benchmarks/package gates.
import assert from 'node:assert/strict';
import {readFile as nativeRead,writeFile} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {transform} from 'esbuild';
import {readFile as coverageRead} from '../../src/modules/maps/services/coverage-storage.js';
const directory=path.resolve('app_data/maps/63daf711-7a7d-432e-8934-1bd22793c980');
const root=path.join(directory,'artifacts/coverage');
const pointer=JSON.parse(await coverageRead(path.join(root,'manifest.json'),'utf8'));
assert.equal(pointer.sourceSha256,'79e24fd893c8a745b986924be355a05407eb9d57ad1404082787a23bbd66cdbf');
assert(/^[a-zA-Z0-9_.-]+$/u.test(pointer.coverageRunId));
const files=['runs/'+pointer.coverageRunId+'/source_inventory.json','runs/'+pointer.coverageRunId+'/evidence.jsonl','facts/manifest.json'];
const checks=[];let evidence:Record<string,any>[]=[];
for(const logical of files){
  const filename=path.join(root,logical);let nativeError:string|null=null;
  try{await nativeRead(filename);}catch(e){nativeError=(e as NodeJS.ErrnoException).code??'unknown';}
  const bytes=await coverageRead(filename);assert(bytes.length>0);
  if(logical.endsWith('evidence.jsonl'))evidence=bytes.toString('utf8').trim().split('\n').map(JSON.parse);
  else JSON.parse(bytes.toString('utf8'));
  checks.push({logical,nativeExists:existsSync(filename),nativeError,virtualReadValid:true,decodedBytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')});
}
const script=evidence.find(e=>e.evidenceKind==='decoded_bytes'&&String(e.source.sourceName).toLowerCase().endsWith('.j'))!;assert(script);
const scriptPath=path.join(directory,script.rawBytesRef.path),all=await coverageRead(scriptPath),slice=all.subarray(script.rawBytesRef.start,script.rawBytesRef.end);
assert.equal(createHash('sha256').update(slice).digest('hex'),script.rawHash);
checks.push({logical:path.relative(root,scriptPath),nativeExists:existsSync(scriptPath),virtualReadValid:true,decodedBytes:slice.length,sha256:script.rawHash});
for(const filename of ['scripts/analysis/validate-phase3.ts','scripts/analysis/validate-coverage-hardening.ts','scripts/analysis/verify-packaged-add-and-compare.ts'])await transform(await nativeRead(filename,'utf8'),{loader:'ts',target:'esnext',format:'esm'});
assert(checks.some(c=>c.nativeError==='ENOENT'));
await writeFile('docs/audits/data-stage-2026-10-11/legacy-audit-reader-proof.json',JSON.stringify({status:'PASS',scope:'One current formal map; exact source inventory/evidence/fact manifest paths and a decoded script reference. Full historical/package gates intentionally not launched.',sourceSha256:pointer.sourceSha256,checks,threeScriptSyntaxChecks:'PASS',noGraphReparse:true},null,2)+'\n');
console.log(JSON.stringify({status:'PASS',paths:checks.length,nativeMissing:checks.filter(c=>c.nativeError==='ENOENT').length,threeScriptSyntaxChecks:'PASS'}));
