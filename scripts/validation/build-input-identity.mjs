// Read-only counterfactual byte mutations through the production fingerprint.
// No source file or build receipt is rewritten by this check.
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import path from 'node:path';
const root=process.cwd(),script=await readFile('scripts/ensure-desktop-build.mjs','utf8');
const body=script.slice(script.indexOf('const hash='),script.indexOf('async function outputs()'));
const AsyncFunction=Object.getPrototypeOf(async function(){}).constructor;
async function fingerprint(target){
 let reads=0;
 const reader=async(...args)=>{const bytes=await readFile(...args);if(target&&path.resolve(args[0])===path.resolve(target)){reads++;return Buffer.concat([bytes,Buffer.from('\n')]);}return bytes;};
 return {value:await new AsyncFunction('root','createHash','readFile','readdir','path',body+'\nreturn inputs();')(root,createHash,reader,readdir,path),reads};
}
const baseline=await fingerprint(),receipt=JSON.parse(await readFile('.packaging/build/current-desktop-build.json','utf8'));
assert.equal(baseline.value,receipt.inputFingerprint,'current source must first match its reviewed build');
const cases=[];
for(const file of ['index.html','tools/data/native-ability-defaults.json','tools/random_integer_expression.py','src/shared/source-field-context.ts']){
 const changed=await fingerprint(file);assert.equal(changed.reads,1,file);assert.notEqual(changed.value,baseline.value,file);cases.push({file,mutationReadCount:changed.reads,fingerprintWouldChange:true});
}
console.log(JSON.stringify({status:'PASS',baselineMatchesReceipt:true,cases}));
