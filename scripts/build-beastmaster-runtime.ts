import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';
import { buildBeastmasterScriptPatch, sha256, rawcodeValue } from '../src/modules/beastmaster-skill-lock/services/jass-patch.js';
const root=process.cwd(),output=path.join(root,'dist/native/beastmaster'),build=path.join(root,'tmp/beastmaster-native-build');
const run=promisify(execFile);
await mkdir(output,{recursive:true});await mkdir(build,{recursive:true});
if(process.argv.includes('--finalize')) {
 const manifest=JSON.parse(await readFile(path.join(output,'build.json'),'utf8'));
 manifest.controllerSha256=sha256(await readFile(path.join(output,'beastmaster-controller.exe')));
 manifest.bridgeSha256=sha256(await readFile(path.join(output,'beastmaster-bridge.dll')));
 await writeFile(path.join(output,'build.json'),JSON.stringify(manifest,null,2)+'\n');
 console.log(JSON.stringify({status:'NATIVE_BUILD_PINNED',...manifest}));process.exit(0);
}
const gameRoot='C:/魔兽争霸3/Warcraft III Frozen Throne';
const specs=[
 {name:'KNOWN_REFERENCE',gameDirectory:gameRoot,gameDllPath:gameRoot+'/Game.dll',rules:'config/beastmaster-runtime-structures.json'},
 {name:'CURRENT_LOCAL_TEST',gameDirectory:gameRoot+'/YY',gameDllPath:'C:/11对战平台/5211game/W3L/Patch/War3/g124e_lo6/Game.dll',rules:'config/beastmaster-current-runtime-structures.json'}];
const runtime:any[]=[];
const internalBoundary=JSON.parse(await readFile('config/beastmaster-internal-jass-boundary.json','utf8'));
for(const spec of specs) {
 const {stdout}=await run('python',['-X','utf8','-c',"import sys,json;sys.path.insert(0,'tools');from beastmaster_runtime_profile import verify;print(json.dumps(verify(*sys.argv[1:])))",spec.gameDirectory,spec.gameDllPath,spec.rules],{maxBuffer:1024*1024,windowsHide:true});
 const profile=JSON.parse(stdout);if(profile.runtimeCompatibility!=='PASS') throw new Error(spec.name+': '+profile.reasons.join('; '));
 // Archive membership is no longer queried by the bridge: none of these APIs is called.
 const signatures=profile.signatures.filter((s:any)=>s.module===0);
 const internal=profile.gameDllSha256===internalBoundary.gameHash ? internalBoundary : null;
 if(internal) {
  const {stdout:diskCheck}=await run('python',['-c',"import pefile,json,sys; p=pefile.PE(sys.argv[1]); x=json.load(open(sys.argv[2],encoding='utf8')); assert all(p.get_data(s['rva'],len(bytes.fromhex(s['bytes']))).hex()==s['bytes'] for s in x['spans']); import struct; c=p.get_data(x['callRva'],5); assert c[0]==232 and x['callRva']+5+struct.unpack_from('<i',c,1)[0]==x['compilerRva']; print('PASS')",spec.gameDllPath,'config/beastmaster-internal-jass-boundary.json'],{windowsHide:true});
  if(diskCheck.trim()!=='PASS') throw new Error('INTERNAL_BOUNDARY_DISK_VERIFICATION_FAILED');
  signatures.push(...internal.spans.map((s:any)=>({...s,module:0})));
 }
 runtime.push({...spec,...profile,signatures,internalJassBoundary:internal,interceptMode:internal?'GAME_INTERNAL_PRECOMPILE':'UNVERIFIED_INTERNAL_BOUNDARY',requiredRuntimeSymbols:signatures.map((s:any)=>s.name)});
}
const mapSpecs=[
 {name:'KNOWN_REFERENCE',mapVersion:'V9.0.1',mapPath:'app_data/maps/34705375-2984-4b48-a679-6a3158532461/source/qcloud_20196412.w3x',payloadFile:'payload.bin',runtimeProfile:'KNOWN_REFERENCE'},
 {name:'CURRENT_LOCAL_TEST',mapVersion:'V9.0.5',mapPath:gameRoot+'/YY/maps/download/qcloud_20197320.w3x',payloadFile:'payload-current.bin',runtimeProfile:'CURRENT_LOCAL_TEST'},
 {name:'CURRENT_PLATFORM_TEST',mapVersion:'V9.0.8',mapPath:gameRoot+'/YY/maps/download/qcloud_20197437.w3x',payloadFile:'payload-platform.bin',runtimeProfile:'CURRENT_LOCAL_TEST'}];
const maps:any[]=[];
const priorMaps=JSON.parse(await readFile('config/beastmaster-verified-profiles.json','utf8')).maps;
if(process.argv.includes('--runtime-only')) {
 const existing=JSON.parse(await readFile('config/beastmaster-verified-profiles.json','utf8'));
 for(const map of existing.maps) {
  if(sha256(await readFile(path.join(output,map.payloadFile)))!==map.replacementFunctionHash) throw new Error('EXISTING_PAYLOAD_IDENTITY_FAILED');
  maps.push(map);
 }
} else
for(const spec of mapSpecs) {
 const prior=priorMaps.find((m:any)=>m.name===spec.name && m.mapVersion===spec.mapVersion && m.mapPath===spec.mapPath);
 if(prior && sha256(await readFile(spec.mapPath))===prior.mapSha256 && sha256(await readFile(path.join(output,spec.payloadFile)))===prior.replacementFunctionHash) { maps.push({...prior,runtimeProfile:spec.runtimeProfile});continue; }
 const folder=path.join(root,'tmp',spec.name==='KNOWN_REFERENCE'?'beastmaster-reference':spec.name==='CURRENT_LOCAL_TEST'?'beastmaster-current':'beastmaster-platform-v9-0-8');
 await run('python',['-X','utf8','tools/beastmaster_map_profile.py',spec.mapPath,folder],{windowsHide:true});
 const source=await readFile(path.join(folder,'source.bin')),evidence=JSON.parse(await readFile(path.join(folder,'evidence.json'),'utf8'));
 const patch=buildBeastmasterScriptPatch(source,evidence);
 await writeFile(path.join(output,spec.payloadFile),patch.replacementFunction);
 const {originalFunction,replacementFunction,...facts}=patch;
 maps.push({...spec,...evidence,...facts,scriptLength:source.length,originalFunctionLength:originalFunction.length,mapCompatibility:'PASS',beastmasterFlow:'PASS',patchGenerated:'PASS'});
}
const verified={schemaVersion:2,compatibilityMode:'VERIFIED_LOCAL_PROFILES',mapIdentityMethod:'PREFLIGHT_MAP_SHA256_AND_RUNTIME_JASS_SHA256_FUNCTION_AND_PAYLOAD',runtime,maps,liveVerification:'READY_FOR_LIVE_TEST'};
await writeFile('config/beastmaster-verified-profiles.json',JSON.stringify(verified,null,2)+'\n');
await writeFile(path.join(output,'profiles.json'),JSON.stringify(verified,null,2)+'\n');
let header='// Generated from structural discovery of the reference and actual local test binaries/maps.\n#pragma once\n';
header+='struct VerifiedSignature { unsigned long module,rva; const unsigned char* bytes; unsigned long length; const int* relocations; unsigned long relocationCount; const char* name; };\n';
header+='struct VerifiedRuntime { const char *name,*warcraftHash,*gameHash,*stormHash; unsigned long imageBase,imageSize,stormImageBase,stormImageSize,loadFileIat,fileReaderReturn,jassReturns[2],mapReturns[2],contextMode,stackOffsets[2],boolReturnType,functions[9]; const VerifiedSignature* signatures; unsigned long signatureCount,compilerCall,compilerEntry; };\n';
header+='struct VerifiedMap { const char *name,*mapHash,*scriptHash,*functionName,*originalFunctionHash,*payloadHash; const wchar_t* payloadFile; unsigned long scriptLength,originalFunctionLength,towers[2],capture,alchemy,poolSize,alchemyIndex,auxiliaryIndex; };\n';
runtime.forEach((p,ri)=>{
 const values:string[]=[];
 p.signatures.forEach((s:any,si:number)=>{
  const name=`r${ri}s${si}`;header+=`static const unsigned char ${name}[]={${[...Buffer.from(s.bytes,'hex')].join(',')}};\nstatic const int ${name}rel[]={${s.relocations.length?s.relocations.join(','):'-1'}};\n`;
  values.push(`{${s.module},${s.rva},${name},sizeof(${name}),${name}rel,${s.relocations.length},"${s.name}"}`);
 });
 header+=`static const VerifiedSignature sigs${ri}[]={${values.join(',')}};\n`;
});
header+='static const VerifiedRuntime RuntimeProfiles[]={\n'+runtime.map((p,i)=>`{"${p.name}","${p.warcraftExeSha256}","${p.gameDllSha256}","${p.stormDllSha256}",${p.imageBase},${p.imageSize},${p.stormImageBase},${p.stormImageSize},${p.loadFileIatRva},${p.fileReaderReturnRva},{${p.jassLoaderReturnRvas}},{${p.mapLoaderReturnRvas}},${p.contextMode==='ESP'?2:1},{${p.stackReturnOffsets.length?p.stackReturnOffsets:'0,0'}},${p.boolReturnType},{${Object.values(p.functions)}},sigs${i},${p.signatures.length},${p.internalJassBoundary?.callRva??0},${p.internalJassBoundary?.compilerRva??0}}`).join(',\n')+'\n};\n';
header+='static const VerifiedMap MapProfiles[]={\n'+maps.map((p)=>`{"${p.name}","${p.mapSha256}","${p.scriptSha256}","${p.functionName}","${p.originalFunctionHash}","${p.replacementFunctionHash}",L"${p.payloadFile}",${p.scriptLength},${p.originalFunctionLength},{${p.beastmasterIds.map(rawcodeValue)}},${rawcodeValue(p.captureAbilityId)},${rawcodeValue(p.alchemySkillId)},${p.poolSize},${p.resultIndex},${p.auxiliaryIndex}}`).join(',\n')+'\n};\n';
await writeFile(path.join(build,'profile.generated.h'),header);
await writeFile(path.join(output,'build.json'),JSON.stringify({schemaVersion:2,profileHash:sha256(JSON.stringify(verified)),profilesSha256:sha256(await readFile(path.join(output,'profiles.json'))),payloads:Object.fromEntries(maps.map((m)=>[m.payloadFile,m.replacementFunctionHash])),nativeStatus:'READY_FOR_LIVE_TEST'},null,2)+'\n');
console.log(JSON.stringify({status:'VERIFIED_PROFILES_BUILT',runtime:runtime.map((r)=>({name:r.name,version:r.warcraftVersion,context:r.contextMode})),maps:maps.map((m)=>({name:m.name,version:m.mapVersion,function:m.functionName,sites:m.sites,index:m.resultIndex,payload:m.replacementFunctionHash}))}));
