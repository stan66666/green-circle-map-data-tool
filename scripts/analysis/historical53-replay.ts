/** Bounded replay of the archived parser53 entry contract.
 * The 99 archived rule sources are immutable. Missing runtime host imports are
 * copied from the current checkout and recorded separately, never relabelled as
 * archived sources. This is not a full historical-map or runtime certification.
 */
import {createHash} from 'node:crypto';
import {existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {transformSync} from 'esbuild';
import {init,parse} from 'es-module-lexer';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const ownerRoot=path.resolve(process.env.GREEN_CIRCLE_TEST_WORKSPACE_ROOT??root);
const sha=(bytes:Uint8Array)=>createHash('sha256').update(bytes).digest('hex');
type Descriptor={workspacePath:string;databasePath:string;runtime53:string;files:Record<string,string>};
const readJson=<T>(file:string):T=>JSON.parse(readFileSync(file,'utf8')) as T;
const entry=`import {writeFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {MapRepository} from './src/modules/maps/repository/map-repository.js';
import {ComparisonService} from './src/modules/comparison/services/comparison-service.js';
import {currentSnapshotRules} from './src/modules/comparison/services/snapshot-identity.js';
const database=new DatabaseSync(process.argv[2],{readOnly:true});
try {
 const rules=currentSnapshotRules();
 if(rules.parserVersion!=='53')throw new Error('Frozen parser53 rule root required');
 const report=await new ComparisonService({repository:new MapRepository(database),expectedParserVersion:'53',expectedProfileSchemaVersion:4}).compare({baselineMapId:'5af54bd3-b387-4ed6-982d-5cc1d3e5d355',currentMapId:'7961faf2-4336-4922-8a3f-540e8a8e1e68'});
 writeFileSync(process.argv[3],JSON.stringify({scope:'Archived parser53 entry contract with exact two published compact ledgers; not current-parser or full-map runtime certification',rules,report}));
} finally {database.close();}
`;

/** Host bytes belong to a distinct closure, even when only line endings differ. */
export function historical53ClosureIdentity(archivedSources:Record<string,string>,hostSources:Record<string,{sha256:string}>,entrySha256:string,tsconfigSha256:string):string {
 const sorted=(values:Record<string,string>)=>Object.fromEntries(Object.entries(values).sort(([a],[b])=>a.localeCompare(b)));
 return sha(Buffer.from(JSON.stringify({archivedSources:sorted(archivedSources),hostSources:sorted(Object.fromEntries(Object.entries(hostSources).map(([name,record])=>[name,record.sha256]))),entrySha256,tsconfigSha256})));
}
/** Never repair a previously prepared capsule by overwriting its contents. */
export function writePinnedReplayFile(file:string,bytes:Uint8Array):void {
 if(existsSync(file)){if(sha(readFileSync(file))!==sha(bytes))throw new Error(`Replay capsule file changed: ${file}`);return;}
 mkdirSync(path.dirname(file),{recursive:true});writeFileSync(file,bytes,{flag:'wx'});
}

function prepare(descriptorPath:string) {
 const descriptor=readJson<Descriptor>(descriptorPath);
 const workspace=path.resolve(descriptor.workspacePath),archivedRoot=path.resolve(descriptor.runtime53);
 const workspaceId=path.basename(path.dirname(workspace));
 const marker=readJson<{schemaVersion:number;kind:string;workspaceId:string;state:string}>(path.join(path.dirname(workspace),'.lifecycle.json'));
 if(!archivedRoot.startsWith(workspace+path.sep)||workspace!==path.join(ownerRoot,'.packaging/work/managed',workspaceId,'data')
   ||marker.schemaVersion!==1||marker.kind!=='TEMP'||marker.workspaceId!==workspaceId||!['running','ready','failed','succeeded'].includes(marker.state))throw new Error('Owned marked managed historical workspace required');
 const archive=readJson<{files:Record<string,{sha256:string}>}>(path.join(ownerRoot,'docs/audits/data-stage-2026-10-11/space/staged-archive.json'));
 const frozen=new Map(Object.entries(archive.files).filter(([name])=>name.startsWith('rule-sources/')).map(([name,value])=>[name.slice('rule-sources/'.length),value.sha256]));
 if(frozen.size!==99)throw new Error('Complete archived 99-source inventory required');
 const sources=new Map<string,Buffer>();
 for(const [name,expected] of frozen){const bytes=readFileSync(path.join(archivedRoot,name));if(sha(bytes)!==expected)throw new Error(`Archived rule source changed: ${name}`);sources.set(name,bytes);}
 const recovered=readJson<{files:Record<string,{sha256:string}>}>(path.join(workspace,'host53/sources.json'));
 const host:Record<string,{sha256:string;origin:string}>={};
 const queue=['src/modules/comparison/services/comparison-service.ts','src/modules/maps/repository/map-repository.ts'];
 const seen=new Set<string>();
 const resolve=(name:string)=>{
  const candidates=name.endsWith('.js')?[name.slice(0,-3)+'.ts']:path.extname(name)?[name]:[name+'.ts',name+'.json'];
  const found=candidates.find(file=>frozen.has(file)||Boolean(recovered.files[file])||existsSync(path.join(root,file)));
  if(!found)throw new Error(`Missing historical runtime import: ${name}`);
  return found;
 };
 while(queue.length){
  const name=queue.shift()!;if(seen.has(name))continue;seen.add(name);
  if(!frozen.has(name)){
   // Adding runtime code to a rule-identity directory changes its fingerprint.
   if(/^src\/modules\/comparison\/(?:services|utils)\/[^/]+\.ts$/.test(name)||/^src\/shared\/types\/[^/]+\.ts$/.test(name))throw new Error(`Archived identity closure lacks ${name}`);
   const origin=recovered.files[name]?path.join(workspace,'host53',name):path.join(root,name),bytes=readFileSync(origin);
   if(recovered.files[name]&&sha(bytes)!==recovered.files[name].sha256)throw new Error(`Recovered historical host changed: ${name}`);
   sources.set(name,bytes);
   host[name]={sha256:sha(bytes),origin};
  }
  if(!name.endsWith('.ts'))continue;
  // Parse the executable imports after TypeScript-only declarations are erased.
  const source=transformSync(sources.get(name)!.toString('utf8'),{loader:'ts',format:'esm',target:'es2022'}).code;
  for(const imported of parse(source)[0]){
   const specifier=imported.n;
   if(!specifier||(!specifier.startsWith('.')&&!specifier.startsWith('@/')))continue;
   const relative=specifier.startsWith('@/')?'src/'+specifier.slice(2):path.posix.normalize(path.posix.join(path.posix.dirname(name),specifier));
   if(relative.startsWith('../')||path.posix.isAbsolute(relative))throw new Error('Runtime import escaped capsule');
   queue.push(resolve(relative));
  }
 }
 const baseline='config/snapshot-rule-identity.json';
 if(!seen.has(baseline))throw new Error('Snapshot fallback dependency was not inventoried');
 const configText=JSON.stringify({compilerOptions:{target:'ES2022',module:'NodeNext',moduleResolution:'NodeNext',paths:{'@/*':['./src/*']},esModuleInterop:true,resolveJsonModule:true}});
 // Discover and attest the entire closure before selecting a destination.
 // The old unkeyed capsule stays untouched; byte-distinct hosts cannot share it.
 const archivedSources=Object.fromEntries(frozen),entrySha256=sha(Buffer.from(entry)),tsconfigSha256=sha(Buffer.from(configText));
 const closureSha256=historical53ClosureIdentity(archivedSources,host,entrySha256,tsconfigSha256);
 const capsule=path.join(workspace,`runtime53-replay-entry-${closureSha256.slice(0,20)}`);
 const config=path.join(capsule,'historical53-tsconfig.json');
 const entryFile=path.join(capsule,'historical53-entry.ts');
 for(const [name,bytes] of sources)writePinnedReplayFile(path.join(capsule,name),bytes);
 for(const [file,contents] of [[config,configText],[entryFile,entry]])writePinnedReplayFile(file,Buffer.from(contents));
 const receipt={scope:'Exact 99 archived rules plus separately sourced read-only host closure; bounded historical entry contract, not a complete historical project',closureSha256,capsule,archivedSources,hostSources:host,entrySha256,tsconfigSha256};
 // Bytes choose the capsule; source root separately distinguishes provenance.
 const receiptPath=path.join(workspace,`historical53-replay-entry-host-${closureSha256.slice(0,20)}-${sha(Buffer.from(root)).slice(0,12)}.json`);
 if(existsSync(receiptPath)&&JSON.stringify(readJson(receiptPath))!==JSON.stringify(receipt))throw new Error('Replay host receipt changed');
 if(!existsSync(receiptPath))writeFileSync(receiptPath,JSON.stringify(receipt,null,2)+'\n',{flag:'wx'});
 return {descriptor,capsule,config,entryFile,receiptPath};
}

export async function runHistorical53Replay(args=process.argv.slice(2)):Promise<void> {
const [descriptorPath,output]=args;
if(!descriptorPath||!output)throw new Error('Usage: historical53-replay.ts <managed inputs.json> <new output.json>');
if(existsSync(output))throw new Error('Do not overwrite earlier replay evidence');
await init;
const prepared=prepare(path.resolve(descriptorPath));
const result=spawnSync(process.execPath,[path.join(root,'node_modules/tsx/dist/cli.mjs'),'--tsconfig',prepared.config,prepared.entryFile,prepared.descriptor.databasePath,path.resolve(output)],{cwd:prepared.capsule,env:{...process.env,TSX_TSCONFIG_PATH:prepared.config},encoding:'utf8',timeout:180_000,maxBuffer:4*1024*1024});
if(result.status!==0)throw new Error(`Historical replay failed (${result.status}): ${result.stderr||result.error?.message||result.stdout}`);
console.log(JSON.stringify({status:'REPLAYED_NOT_YET_GOLD_VALIDATED',output:path.resolve(output),runtimeReceipt:prepared.receiptPath}));
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))await runHistorical53Replay();
