import path from 'node:path';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { launchPackagedApp } from './packaged-app-driver.mjs';
import { reviewedPairHashes, readCurrentComparisonInputs, verifyCurrentComparisonPair } from './comparison-semantic-repair-gate.mjs';

const [rootArg, outArg, baselineArg, currentArg] = process.argv.slice(2);
assert(rootArg && outArg && baselineArg && currentArg, 'requires packaged root, evidence directory and two real maps');
const root=path.resolve(rootArg), out=path.resolve(outArg);
const sources=[path.resolve(baselineArg),path.resolve(currentArg)];
const hash=async p=>createHash('sha256').update(await readFile(p)).digest('hex');
const sourceHashes=await Promise.all(sources.map(hash));
const isReviewedPair=JSON.stringify(sourceHashes)===JSON.stringify(reviewedPairHashes);
assert.notEqual(sourceHashes[0],sourceHashes[1],'two distinct maps');
await mkdir(out,{recursive:true});
const appData=process.env.GC_QA_APPDATA ? path.resolve(process.env.GC_QA_APPDATA) : path.join(out,`appdata-${Date.now()}`);
assert(!process.env.GC_QA_APPDATA || appData.startsWith(path.resolve('docs/audits/data-stage-2026-10-11')+path.sep),'resumed QA data must stay inside this audit');
const result={status:'FAIL',checks:[],errors:[],sourceHashes,parserStatuses:[],comparisons:[]};
let app;
try {
  app=await launchPackagedApp(root,out,appData,process.env.GC_QA_EXE ? { executableName: process.env.GC_QA_EXE } : {});
  const page=app.page;
  page.setDefaultTimeout(60000);
  page.on('pageerror',e=>result.errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')console.error('RENDERER',m.text());});
  console.log(JSON.stringify({event:'isolated-window',url:page.url()}));
  await page.waitForFunction(()=>Boolean(window.desktopApi),undefined,{timeout:60000});
  const existing=await page.evaluate(()=>window.desktopApi.maps.list());
  assert(existing.every(m=>sourceHashes.includes(m.fileHash)),'only the two expected source identities may be reused');
  assert(process.env.GC_QA_APPDATA || existing.length===0,'fresh QA runtime must be empty');
  const maps=[];
  for(const [index,source] of sources.entries()) {
    let map=existing.find(m=>m.fileHash===sourceHashes[index]);
    if(map) {
      console.log(JSON.stringify({event:'reuse-confirmed-import',mapId:map.id,sha256:map.fileHash}));
      const prior=await page.evaluate(()=>window.desktopApi.mapArtifacts.listStatuses());
      assert(prior.ok,JSON.stringify(prior));
      if(!['ready','needs_review'].includes(prior.data.find(s=>s.mapId===map.id)?.status)) {
        const retried=await page.evaluate(id=>window.desktopApi.mapArtifacts.parse(id),map.id);
        assert(retried.ok,JSON.stringify(retried));
      }
    } else {
    await app.evaluate(({dialog},file)=>{globalThis.__pickerOriginal=dialog.showOpenDialog;dialog.showOpenDialog=async()=>({canceled:false,filePaths:[file]});},source);
    const prepared=await page.evaluate(()=>window.desktopApi.maps.chooseAndPrepare());
    await app.evaluate(({dialog})=>{dialog.showOpenDialog=globalThis.__pickerOriginal;});
    assert(prepared && ['new-map','needs-choice'].includes(prepared.status),JSON.stringify(prepared));
    map=await page.evaluate(input=>window.desktopApi.maps.confirm(input),{pendingId:prepared.pendingId,mode:prepared.status==='needs-choice'?'new-version':'new-map',version:path.basename(source,'.w3x')});
    }
    maps.push(map);
    const end=Date.now()+20*60*1000;
    let parsed;
    while(Date.now()<end) {
      const statuses=await page.evaluate(()=>window.desktopApi.mapArtifacts.listStatuses());
      assert(statuses.ok,JSON.stringify(statuses));
      parsed=statuses.data.find(s=>s.mapId===map.id);
      assert(parsed?.status!=='failed',JSON.stringify(parsed));
      if(['ready','needs_review'].includes(parsed?.status)) break;
      await new Promise(r=>setTimeout(r,1000));
    }
    assert(['ready','needs_review'].includes(parsed?.status),'parse timed out');
    result.parserStatuses.push(parsed);
    console.log(JSON.stringify({event:'real-map-parsed',version:map.version,status:parsed.status,counts:parsed.counts}));
  }
  result.checks.push('two distinct real maps imported and automatically parsed by shipped standalone parser through real IPC');
  const options=await page.evaluate(()=>window.desktopApi.comparison.listMaps());
  assert(options.ok,JSON.stringify(options));
  assert.equal(options.data.length,2);
  assert(options.data.every(m=>['ready','needs_review'].includes(m.status)));
  // Direct IPC imports precede store subscriptions; reload the actual persisted map list.
  await page.reload();
  await page.waitForFunction(()=>Boolean(window.desktopApi));
  // Exercise the visible Start Comparison button and the shipped worker.
  await page.locator('[data-route="comparison"]').click();
  await page.getByRole('button',{name:'开始对比',exact:true}).click();
  await page.locator('.comparison-overview').first().waitFor({timeout:240000});
  assert(!(await page.locator('body').innerText()).includes('解析数据不完整'));
  await page.screenshot({path:path.join(out,'real-comparison.png')});
  if (isReviewedPair) {
    for (const [name,file] of [['冰龙塔','real-ice-dragon.png'],['巨人','real-giant.png']]) {
      const module=page.locator('.tower-comparison-module').filter({has:page.getByRole('heading',{name,exact:true})});
      await module.scrollIntoViewIfNeeded();
      await module.screenshot({path:path.join(out,file)});
    }
  }
  result.checks.push('visible Start Comparison button rendered a real comparison report');
  const inputProof=isReviewedPair?await readCurrentComparisonInputs(root,maps):null;
  if(inputProof) await writeFile(path.join(out,'comparison-input-boundaries.json'),JSON.stringify(inputProof,null,2));
  const reports=[];
  for(const [baseline,current] of [[maps[0],maps[1]],[maps[1],maps[0]]]) {
    const response=await page.evaluate(input=>window.desktopApi.comparison.compare(input),{baselineMapId:baseline.id,currentMapId:current.id});
    assert(response.ok,JSON.stringify(response));
    const report=response.data;
    // The reviewed current pair deliberately has reconstructed/native effective
    // namespaces. Its identity comes from complete shipped input manifests;
    // absence of common knownCoverage must not become an optional assertion.
    if(!isReviewedPair) {
      assert.equal(report.commonFactComparison.knownCoverage.baselineSnapshotIdentity,'verified');
      assert.equal(report.commonFactComparison.knownCoverage.currentSnapshotIdentity,'verified');
      assert.equal(report.commonFactComparison.knownCoverage.originalMapCoverageComplete,false);
    }
    await writeFile(path.join(out,`comparison-${result.comparisons.length}.json`),JSON.stringify(report));
    reports.push(report);
    result.comparisons.push({baseline:baseline.version,current:current.version,baselineMapId:baseline.id,currentMapId:current.id,summary:report.summary,resultIdentity:report.resultIdentity,identity:isReviewedPair?inputProof.maps.map(m=>({mapId:m.id,mapSha256:m.fileHash,inputManifestSha256:m.manifestSha256,snapshotIdentity:m.manifest.snapshotIdentity})):report.commonFactComparison.knownCoverage});
  }
  if (isReviewedPair) {
    const semanticGate=verifyCurrentComparisonPair(reports[0],reports[1],inputProof);
    const auditInput=path.join(out,'native-source-audit-input.json'), auditOutput=path.join(out,'native-source-audit.json');
    await writeFile(auditInput,JSON.stringify({maps:maps.map(m=>({id:m.id,fileHash:m.fileHash,dataDirectory:m.dataDirectory}))},null,2));
    const auditScript=fileURLToPath(new URL('./comparison-native-source-audit.mjs',import.meta.url));
    await promisify(execFile)(process.execPath,['--max-old-space-size=6144','--import','tsx',auditScript,auditInput,auditOutput],{
      cwd:fileURLToPath(new URL('../..',import.meta.url)),env:{...process.env,TSX_TSCONFIG_PATH:fileURLToPath(new URL('../../tsconfig.electron.json',import.meta.url))},timeout:240000,maxBuffer:1024*1024,
    });
    const nativeAudit=JSON.parse(await readFile(auditOutput,'utf8'));
    assert.equal(nativeAudit.status,'VERIFIED'); assert.equal(nativeAudit.runtimeCertified,false);
    assert.equal(nativeAudit.fullMapCoverageComplete,false);
    assert.deepEqual(nativeAudit.inputs.map(m=>({mapId:m.id,mapSha256:m.fileHash,manifestSha256:m.inputManifestSha256,snapshotIdentity:m.snapshotIdentity})),
      inputProof.maps.map(m=>({mapId:m.id,mapSha256:m.fileHash,manifestSha256:m.manifestSha256,snapshotIdentity:m.manifest.snapshotIdentity})),
      'independent native audit uses the same exact current inputs as the public result gate');
    semanticGate.nativeSourceAudit={file:'native-source-audit.json',sha256:await hash(auditOutput),scope:nativeAudit.scope};
    await writeFile(path.join(out,'comparison-semantic-gate.json'),JSON.stringify(semanticGate,null,2));
    result.checks.push('current exact-pair source gate: eleven candidates retained, five bounded source proofs and six pending runtime relations; independent native fact audit verified');
  }
  result.checks.push('forward and reverse comparisons passed complete current input identity; incompatible effective namespaces remain partial and full-map coverage remains unclaimed');
  const manifestFile=path.join(maps[1].dataDirectory,'artifacts/manifest.json');
  const originalManifest=await readFile(manifestFile,'utf8');
  try {
    const stale=JSON.parse(originalManifest); stale.snapshotIdentity.parserBuildSha256='0'.repeat(64);
    await writeFile(manifestFile,JSON.stringify(stale));
    const staleOptions=await page.evaluate(()=>window.desktopApi.comparison.listMaps());
    assert.equal(staleOptions.data.find(m=>m.mapId===maps[1].id).status,'not_parsed');
    const refused=await page.evaluate(input=>window.desktopApi.comparison.compare(input),{baselineMapId:maps[0].id,currentMapId:maps[1].id});
    assert.equal(refused.ok,false); assert.equal(refused.error.code,'COMPARISON_DATA_NOT_READY');
  } finally { await writeFile(manifestFile,originalManifest); }
  result.checks.push('stale identity hidden from ready selection and rejected by real worker');
  await app.close(); app=null;
  app=await launchPackagedApp(root,path.join(out,'restart'),appData,process.env.GC_QA_EXE ? { executableName: process.env.GC_QA_EXE } : {});
  await app.page.waitForFunction(()=>Boolean(window.desktopApi));
  assert.deepEqual((await app.page.evaluate(()=>window.desktopApi.maps.list())).map(m=>m.id).sort(),maps.map(m=>m.id).sort());
  if(isReviewedPair) {
    const restarted=[];
    for(const [baseline,current] of [[maps[0],maps[1]],[maps[1],maps[0]]]) {
      const response=await app.page.evaluate(input=>window.desktopApi.comparison.compare(input),{baselineMapId:baseline.id,currentMapId:current.id});
      assert(response.ok,JSON.stringify(response)); restarted.push(response.data);
    }
    assert.deepEqual(restarted.map(r=>r.resultIdentity),reports.map(r=>r.resultIdentity),'restart preserves the same source-bound result identities');
    const restartedProof=await readCurrentComparisonInputs(root,maps);
    const restartGate=verifyCurrentComparisonPair(restarted[0],restarted[1],restartedProof);
    await writeFile(path.join(out,'comparison-restart-gate.json'),JSON.stringify(restartGate,null,2));
    result.checks.push('restart preserves forward/reverse result identities and the current exact-pair source contract');
  }
  result.checks.push('restart preserves exactly the two user imports');
  assert.equal(result.errors.length,0);
  result.status='PASS';
} catch(error) {result.errors.push(error.stack??String(error));}
finally {if(app)await app.close().catch(()=>{});}
assert.deepEqual(await Promise.all(sources.map(hash)),sourceHashes,'source maps unchanged');
await writeFile(path.join(out,'import-compare.json'),JSON.stringify(result,null,2));
console.log(JSON.stringify(result));
if(result.status!=='PASS')process.exitCode=1;
