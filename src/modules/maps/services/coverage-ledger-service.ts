import { createHash, randomUUID } from 'node:crypto';
import { copyFile, mkdir, rename, writeFile, open, readdir, appendFile } from 'node:fs/promises';
import {readFile,stat,lstat} from './coverage-storage.js';
import path from 'node:path';
import {constants,createReadStream} from 'node:fs';

/** Retain the exact root bytes named by parser evidence across transactional publication. */
export async function retainRootSource(source:string,mapDirectory:string,expectedSha:string){
  if(!/^[a-f0-9]{64}$/u.test(expectedSha))throw new Error('root_source_hash_invalid');
  const sha=async(file:string)=>{if((await lstat(file)).isSymbolicLink())throw new Error('root_source_reparse_point');const hash=createHash('sha256');for await(const chunk of createReadStream(path.toNamespacedPath(file)))hash.update(chunk);return hash.digest('hex');};
  if(await sha(source)!==expectedSha)throw new Error('root_source_hash_mismatch');
  const target=path.join(mapDirectory,'source',expectedSha+'.w3x');
  await mkdir(path.toNamespacedPath(path.dirname(target)),{recursive:true});
  try{await copyFile(path.toNamespacedPath(source),path.toNamespacedPath(target),constants.COPYFILE_EXCL);}catch(error){if((error as NodeJS.ErrnoException).code!=='EEXIST')throw error;}
  if(await sha(target)!==expectedSha)throw new Error('root_source_recovery_hash_mismatch');
  return target;
}

const digest = (data: Buffer | string) => createHash('sha256').update(data).digest('hex');
export async function validateCoverageRun(mapDirectory: string, run: string) {
  const issues: string[] = [];
  const evidence = (await readFile(path.join(run, 'evidence.jsonl'), 'utf8')).split('\n').filter(Boolean).map(line => JSON.parse(line));
  const inventory = JSON.parse(await readFile(path.join(run, 'source_inventory.json'), 'utf8'));
  if (!inventory.members.some((member: {sourceKind:string}) => member.sourceKind === 'map_root')) issues.push('root_source_missing');
  const root = path.resolve(mapDirectory);
  for (const row of evidence) {
    const reference = row.rawBytesRef;
    const file = path.resolve(root, reference.path);
    if (path.isAbsolute(reference.path) || reference.path.split(/[\\/]/).includes('..') || !file.startsWith(root + path.sep)) {
      issues.push('unsafe_reference_path'); continue;
    }
    for (let current=file; current!==root; current=path.dirname(current)) {
      if ((await lstat(current)).isSymbolicLink()) {issues.push('reference_reparse_point');break;}
    }
    const bytes=await readFile(file);
    if (!Number.isInteger(reference.start) || !Number.isInteger(reference.end) || reference.start<0 || reference.end<reference.start || reference.end>bytes.length) {
      issues.push('byte_reference_out_of_bounds');continue;
    }
    if (digest(bytes.subarray(reference.start,reference.end))!==row.rawHash) issues.push('evidence_hash_mismatch');
  }
  const records=(await readFile(path.join(run,'processing_results.jsonl'),'utf8')).split('\n').filter(Boolean).map(line=>JSON.parse(line));
  const terminal=new Set(records.filter(row=>row.status!=='started').map(row=>row.attemptId));
  if (records.some(row=>row.status==='started'&&!terminal.has(row.attemptId))) issues.push('unterminated_attempt');
  return {valid:issues.length===0,issues,memberCount:inventory.members.length,evidenceCount:evidence.length,processingRecordCount:records.length};
}
async function atomic(file: string, value: unknown) {
  await mkdir(path.dirname(file), { recursive: true });
  const temporary = `${file}.${randomUUID()}.tmp`;
  const handle = await open(temporary, 'wx');
  try { await handle.writeFile(`${JSON.stringify(value, null, 2)}\n`, 'utf8'); await handle.sync(); }
  finally { await handle.close(); }
  await rename(temporary, file);
}

async function intakeResult(directory: string, receiptId: string, attemptId: string, status: string, reason: string, diagnostic?: string) {
  const diagnosticIds: string[]=[];
  if (diagnostic) {
    const diagnosticId=randomUUID();diagnosticIds.push(diagnosticId);
    await appendFile(path.join(directory,'diagnostics.jsonl'),JSON.stringify({diagnosticId,attemptId,reasonCode:reason,message:diagnostic})+'\n');
  }
  await appendFile(path.join(directory,'processing_results.jsonl'),JSON.stringify({attemptId,runId:receiptId,stage:'receive',
    processorId:'map_intake',status,reasonCode:reason,reason,diagnosticIds,inputEvidenceIds:[],outputRefs:[],outputCount:null,
    parserIdentity:null,observationScope:'received_root_bytes',recordedAt:new Date().toISOString()})+'\n');
}

/** Independent intake survives registration rollback. Kept outside the map directory. */
export async function receiveMap(mapsRoot: string, mapId: string, source: string, expectedSha: string) {
  const receiptId = randomUUID();
  const directory = path.join(mapsRoot, '.coverage-intake', receiptId);
  await mkdir(directory, { recursive: true });
  const receipt = { schemaVersion: 1, receiptId, mapId, sourceName: path.basename(source),
    sourceKind: 'map_root', snapshotId: null as string | null,
    expectedSha256: expectedSha, status: 'started', recordedAt: new Date().toISOString(),
    rawBytesRef: null as string | null, sourceSha256: null as string | null, diagnostic: null as string | null };
  await atomic(path.join(directory, 'manifest.json'), receipt);
  await writeFile(path.join(directory,'diagnostics.jsonl'),'');
  await writeFile(path.join(directory,'processing_results.jsonl'),'');
  await writeFile(path.join(directory,'evidence.jsonl'),'');
  const attemptId=randomUUID();
  await intakeResult(directory,receiptId,attemptId,'started','source_received');
  const rootMember={memberId:`receipt:${receiptId}`,sourceKind:'map_root',sourceName:receipt.sourceName,
    discoveryStatus:'discovered',readStatus:'not_attempted',hash:{},diagnosticIds:[] as string[]};
  await atomic(path.join(directory,'source_inventory.json'),{schemaVersion:1,snapshotId:null,members:[rootMember]});
  try {
    const bytes = await readFile(source);
    const sourceSha = digest(bytes);
    receipt.sourceSha256 = sourceSha;
    receipt.snapshotId = `map:${sourceSha}`;
    // Content-addressed intake is needed when registration later rolls its map tree back.
    const blobs = path.join(mapsRoot, '.coverage-intake', 'blobs');
    await mkdir(blobs, { recursive: true });
    const blob = path.join(blobs, sourceSha);
    try { await writeFile(blob, bytes, { flag: 'wx' }); }
    catch (error) { if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error; }
    if (digest(await readFile(blob)) !== sourceSha) throw new Error('intake_hash_mismatch');
    receipt.rawBytesRef = path.relative(mapsRoot, blob).replaceAll('\\', '/');
    rootMember.readStatus='read_ok';rootMember.hash={stored:sourceSha};
    const evidenceId=`evidence:${digest(`${sourceSha}:intake`)}`;
    await writeFile(path.join(directory,'evidence.jsonl'),JSON.stringify({evidenceId,snapshotId:receipt.snapshotId,
      source:{memberId:rootMember.memberId,sourceName:receipt.sourceName},evidenceKind:'stored_bytes',
      rawBytesRef:{path:receipt.rawBytesRef,start:0,end:bytes.length},location:{byteStart:0,byteEnd:bytes.length},
      rawHash:sourceSha,parserIdentity:null,parseStatus:'not_attempted',diagnosticIds:[]})+'\n');
    await atomic(path.join(directory,'source_inventory.json'),{schemaVersion:1,snapshotId:receipt.snapshotId,
      members:[{...rootMember,evidenceIds:[evidenceId]}]});
    if (expectedSha && sourceSha !== expectedSha) throw new Error('仓库副本哈希校验失败：intake_expected_hash_mismatch');
    receipt.status = 'received';
    await intakeResult(directory,receiptId,attemptId,'success','root_bytes_saved');
    await atomic(path.join(directory, 'manifest.json'), receipt);
    return { directory, receipt };
  } catch (error) {
    receipt.status = 'read_failed'; receipt.diagnostic = String(error);
    if (rootMember.readStatus === 'not_attempted') {
      rootMember.readStatus='read_failed';
      await atomic(path.join(directory,'source_inventory.json'),{schemaVersion:1,snapshotId:receipt.snapshotId,members:[rootMember]});
    }
    await intakeResult(directory,receiptId,attemptId,'read_failed','intake_failed',String(error));
    await atomic(path.join(directory, 'manifest.json'), receipt);
    throw error;
  }
}

export async function finishReceipt(received: Awaited<ReturnType<typeof receiveMap>>, status: string, error?: unknown) {
  received.receipt.status = status;
  received.receipt.diagnostic = error ? String(error) : null;
  await intakeResult(received.directory,received.receipt.receiptId,randomUUID(),error?'read_failed':'success',status,error?String(error):undefined);
  await atomic(path.join(received.directory, 'manifest.json'), received.receipt);
}

export async function registrationRolledBack(mapsRoot: string, mapId: string) {
  const root = path.join(mapsRoot, '.coverage-intake');
  let entries: string[];
  try { entries = await readdir(root); } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return;
    throw error;
  }
  for (const entry of entries.filter(name => name !== 'blobs')) {
    const file = path.join(root, entry, 'manifest.json');
    const receipt = JSON.parse(await readFile(file, 'utf8'));
    if (receipt.mapId === mapId) {
      await intakeResult(path.dirname(file),receipt.receiptId,randomUUID(),'parse_failed','registration_failed','map registration rolled back');
      await atomic(file, {...receipt, status:'registration_failed', diagnostic:'map registration rolled back'});
    }
  }
}

/** Minimal cross-language A1 run, committed before starting the child process. */
export async function ensureRootReceipt(mapDirectory: string, source: string, expectedSha: string) {
  await retainRootSource(source,mapDirectory,expectedSha);
  const root = path.join(mapDirectory, 'artifacts', 'coverage');
  try {
    const pointer = JSON.parse(await readFile(path.join(root, 'manifest.json'), 'utf8'));
    if (pointer.sourceSha256 === expectedSha && typeof pointer.latestRunId === 'string') {
      const inventory = JSON.parse(await readFile(path.join(root, 'runs', pointer.latestRunId, 'source_inventory.json'), 'utf8'));
      if (inventory.members?.some((member: {sourceKind: string}) => member.sourceKind === 'map_root')) return;
    }
  } catch { /* Absent or damaged receipts get a new run; prior bytes are retained. */ }
  const runId = randomUUID().replaceAll('-', '');
  const run = path.join(root, 'runs', runId);
  await mkdir(run, { recursive: true });
  for (const name of ['blobs', 'text', 'legacy_evidence']) await mkdir(path.join(run, name));
  let snapshotId = `map:${expectedSha}`;
  let memberId = `member:${digest(`${snapshotId}:root`)}`;
  let evidenceId = `evidence:${digest(`${memberId}stored_bytes${expectedSha}`)}`;
  const attemptId = randomUUID();
  const now = new Date().toISOString();
  const member = { snapshotId, memberId, sourceKind: 'map_root', sourceName: path.basename(source),
    archiveLocator: 'root', discoveryStatus: 'discovered', readStatus: 'not_attempted', hash: {}, diagnosticIds: [] as string[], evidenceIds: [] as string[] };
  const manifest = { schemaVersion: 1, builderVersion: 'a1-1', runId, snapshotId, sourceSha256: expectedSha,
    parserIdentity: null, mode: 'receive', status: 'running', startedAt: now, ledgerIntegrity: 'pending' };
  await atomic(path.join(run, 'manifest.json'), manifest);
  await atomic(path.join(run, 'source_inventory.json'), { schemaVersion: 1, snapshotId, members: [member] });
  const result = { attemptId, runId, stage: 'receive', processorId: 'root_receipt', parserIdentity: null,
    status: 'started', reasonCode: 'source_received', reason: 'source_received', inputEvidenceIds: [] as string[],
    diagnosticIds: [] as string[], outputRefs: [], outputCount: null, observationScope: 'root_bytes', recordedAt: now };
  await writeFile(path.join(run, 'processing_results.jsonl'), `${JSON.stringify(result)}\n`);
  await writeFile(path.join(run, 'evidence.jsonl'), '');
  await writeFile(path.join(run, 'diagnostics.jsonl'), '');
  try {
    const bytes = await readFile(source);
    const actualSha=digest(bytes);
    snapshotId=`map:${actualSha}`;memberId=`member:${digest(`${snapshotId}:root`)}`;
    evidenceId=`evidence:${digest(`${memberId}stored_bytes${actualSha}`)}`;
    member.memberId=memberId;member.snapshotId=snapshotId;
    manifest.snapshotId=snapshotId;manifest.sourceSha256=actualSha;
    let stored = source;
    const relative = path.relative(mapDirectory, source);
    if (relative.startsWith('..') || path.isAbsolute(relative) || relative.split(path.sep)[0] !== 'source') {
      stored = path.join(mapDirectory, 'source', `${actualSha}.w3x`);
      await mkdir(path.dirname(stored), { recursive: true });
      await copyFile(source, stored);
    }
    const reference = { path: path.relative(mapDirectory, stored).replaceAll('\\', '/'), start: 0, end: bytes.length };
    const evidence = { evidenceId, snapshotId, source: {memberId, sourceName: member.sourceName},
      evidenceKind: 'stored_bytes', rawBytesRef: reference, location: {byteStart: 0, byteEnd: bytes.length},
      rawHash: actualSha, parserIdentity: null, parseStatus: 'not_attempted', diagnosticIds: [] };
    member.readStatus = 'read_ok'; member.hash = {stored: actualSha}; member.evidenceIds = [evidenceId];
    await writeFile(path.join(run, 'evidence.jsonl'), `${JSON.stringify(evidence)}\n`);
    if (actualSha !== expectedSha) throw new Error('source_hash_mismatch');
    result.status = 'success'; result.inputEvidenceIds = [evidenceId]; result.reasonCode = 'source_saved';
    await writeFile(path.join(run, 'processing_results.jsonl'), `${JSON.stringify({...result, status:'started', inputEvidenceIds: []})}\n${JSON.stringify(result)}\n`);
    manifest.status = 'completed'; manifest.ledgerIntegrity = 'valid';
  } catch (error) {
    if (member.readStatus==='not_attempted') member.readStatus = 'read_failed';
    result.status = 'read_failed'; result.reason = String(error);
    const diagnosticId = randomUUID(); result.diagnosticIds = [diagnosticId]; member.diagnosticIds = [diagnosticId];
    await writeFile(path.join(run, 'diagnostics.jsonl'), `${JSON.stringify({diagnosticId, attemptId, reasonCode:'read_failed', message:String(error)})}\n`);
    await writeFile(path.join(run, 'processing_results.jsonl'), `${JSON.stringify({...result,status:'started'})}\n${JSON.stringify(result)}\n`);
    manifest.status = 'failed'; manifest.ledgerIntegrity = 'valid';
    await atomic(path.join(run, 'source_inventory.json'), {schemaVersion:1, snapshotId, members:[member]});
    await atomic(path.join(run, 'manifest.json'), manifest);
    throw error;
  }
  await atomic(path.join(run, 'source_inventory.json'), {schemaVersion:1, snapshotId, members:[member]});
  const validation=await validateCoverageRun(mapDirectory,run);
  await atomic(path.join(run, 'validation.json'), validation);
  if (!validation.valid) throw new Error(`coverage_ledger_invalid: ${validation.issues.join(',')}`);
  const files = [];
  for (const name of ['source_inventory.json','evidence.jsonl','processing_results.jsonl','diagnostics.jsonl','validation.json']) {
    const file = path.join(run,name); files.push({path:name,size:(await stat(file)).size,sha256:digest(await readFile(file))});
  }
  await atomic(path.join(run, 'manifest.json'), {...manifest,files});
  await atomic(path.join(root, 'manifest.json'), {schemaVersion:1,builderVersion:'a1-1',latestRunId:runId,sourceSha256:expectedSha});
}

export async function beginProcess(mapDirectory: string) {
  const root = path.join(mapDirectory, 'artifacts', 'coverage');
  const pointer = JSON.parse(await readFile(path.join(root, 'manifest.json'), 'utf8'));
  const sourceRun = path.join(root, 'runs', pointer.latestRunId);
  const prior = JSON.parse(await readFile(path.join(sourceRun, 'manifest.json'), 'utf8'));
  const runId = randomUUID().replaceAll('-', '');
  const run = path.join(root, 'runs', runId); await mkdir(run);
  for (const folder of ['blobs', 'text', 'legacy_evidence']) await mkdir(path.join(run, folder));
  // References remain map-relative; no copied domain data, no gameplay facts.
  const inventory = JSON.parse(await readFile(path.join(sourceRun, 'source_inventory.json'), 'utf8'));
  inventory.members = inventory.members.filter((member: {sourceKind:string}) => member.sourceKind === 'map_root');
  const rootId = inventory.members[0].memberId;
  const evidence = (await readFile(path.join(sourceRun, 'evidence.jsonl'), 'utf8')).split('\n').filter(Boolean)
    .map(line => JSON.parse(line)).filter(row => row.source.memberId === rootId);
  await atomic(path.join(run,'source_inventory.json'),inventory);
  await writeFile(path.join(run,'evidence.jsonl'),evidence.map(row => JSON.stringify(row)+'\n').join(''));
  await writeFile(path.join(run,'diagnostics.jsonl'),'');
  const manifest = {...prior,runId,mode:'process',ownerPid:process.pid,status:'running',files:[],ledgerIntegrity:'pending',startedAt:new Date().toISOString()};
  await atomic(path.join(run,'manifest.json'),manifest);
  const result = {attemptId:randomUUID(),runId,stage:'build',processorId:'parser_process',parserIdentity:null,
    status:'started',reasonCode:'process_started',reason:'process_started',diagnosticIds:[] as string[],
    inputEvidenceIds:evidence.map(row => row.evidenceId),outputRefs:[],outputCount:null,observationScope:'process_exit_only',recordedAt:new Date().toISOString()};
  await writeFile(path.join(run,'processing_results.jsonl'),JSON.stringify(result)+'\n');
  return {run,manifest,result,mapDirectory};
}

export async function finishProcess(context: Awaited<ReturnType<typeof beginProcess>>, error?: unknown) {
  const {run,manifest,result,mapDirectory} = context;
  const terminal = {...result,status:error ? 'interrupted' : 'success',reasonCode:error ? 'parser_process_failed' : 'process_completed',reason:error ? String(error) : 'process_completed'};
  if (error) {
    const diagnosticId=randomUUID(); terminal.diagnosticIds=[diagnosticId];
    await writeFile(path.join(run,'diagnostics.jsonl'),JSON.stringify({diagnosticId,attemptId:result.attemptId,reasonCode:terminal.reasonCode,message:String(error)})+'\n');
  }
  const handle=await open(path.join(run,'processing_results.jsonl'),'a');
  try {await handle.writeFile(JSON.stringify(terminal)+'\n');await handle.sync();} finally {await handle.close();}
  const validation=await validateCoverageRun(mapDirectory,run);
  await atomic(path.join(run,'validation.json'),validation);
  const files=[];
  for (const name of ['source_inventory.json','evidence.jsonl','processing_results.jsonl','diagnostics.jsonl','validation.json']) {
    const file=path.join(run,name);files.push({path:name,size:(await stat(file)).size,sha256:digest(await readFile(file))});
  }
  await atomic(path.join(run,'manifest.json'),{...manifest,status:error?'failed':'completed',ledgerIntegrity:validation.valid?'valid':'invalid',files,finishedAt:new Date().toISOString()});
  if (!validation.valid) throw new Error(`coverage_ledger_invalid: ${validation.issues.join(',')}`);
}
