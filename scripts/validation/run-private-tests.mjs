// Only compiles source into an owned temporary fixture and executes --self-test.
// Never invokes the delivery builder, generates payloads, probes or starts a game.
import { copyFile, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const sha = (value) => createHash('sha256').update(value).digest('hex');
const profiles = JSON.parse(await readFile(path.join(root, 'config/beastmaster-verified-profiles.json'), 'utf8'));
const runtime = profiles.runtime;
const maps = profiles.maps;
const rawcode = (value) => Buffer.from(value, 'ascii').readUInt32BE();
function generatedHeader() {
  let header = '#pragma once\n';
  header += 'struct VerifiedSignature { unsigned long module,rva; const unsigned char* bytes; unsigned long length; const int* relocations; unsigned long relocationCount; const char* name; };\n';
  header += 'struct VerifiedRuntime { const char *name,*warcraftHash,*gameHash,*stormHash; unsigned long imageBase,imageSize,stormImageBase,stormImageSize,loadFileIat,fileReaderReturn,jassReturns[2],mapReturns[2],contextMode,stackOffsets[2],boolReturnType,functions[9]; const VerifiedSignature* signatures; unsigned long signatureCount,compilerCall,compilerEntry; };\n';
  header += 'struct VerifiedMap { const char *name,*mapHash,*scriptHash,*functionName,*originalFunctionHash,*payloadHash; const wchar_t* payloadFile; unsigned long scriptLength,originalFunctionLength,towers[2],capture,alchemy,poolSize,alchemyIndex,auxiliaryIndex; };\n';
  runtime.forEach((profile, ri) => {
    const values = [];
    profile.signatures.forEach((signature, si) => {
      const name = `r${ri}s${si}`;
      header += `static const unsigned char ${name}[]={${[...Buffer.from(signature.bytes, 'hex')]}};\nstatic const int ${name}rel[]={${signature.relocations.length ? signature.relocations : '-1'}};\n`;
      values.push(`{${signature.module},${signature.rva},${name},sizeof(${name}),${name}rel,${signature.relocations.length},"${signature.name}"}`);
    });
    header += `static const VerifiedSignature sigs${ri}[]={${values}};\n`;
  });
  header += 'static const VerifiedRuntime RuntimeProfiles[]={\n' + runtime.map((p, i) => `{"${p.name}","${p.warcraftExeSha256}","${p.gameDllSha256}","${p.stormDllSha256}",${p.imageBase},${p.imageSize},${p.stormImageBase},${p.stormImageSize},${p.loadFileIatRva},${p.fileReaderReturnRva},{${p.jassLoaderReturnRvas}},{${p.mapLoaderReturnRvas}},${p.contextMode === 'ESP' ? 2 : 1},{${p.stackReturnOffsets.length ? p.stackReturnOffsets : '0,0'}},${p.boolReturnType},{${Object.values(p.functions)}},sigs${i},${p.signatures.length},${p.internalJassBoundary?.callRva ?? 0},${p.internalJassBoundary?.compilerRva ?? 0}}`).join(',\n') + '\n};\n';
  header += 'static const VerifiedMap MapProfiles[]={\n' + maps.map((p) => `{"${p.name}","${p.mapSha256}","${p.scriptSha256}","${p.functionName}","${p.originalFunctionHash}","${p.replacementFunctionHash}",L"${p.payloadFile}",${p.scriptLength},${p.originalFunctionLength},{${p.beastmasterIds.map(rawcode)}},${rawcode(p.captureAbilityId)},${rawcode(p.alchemySkillId)},${p.poolSize},${p.resultIndex},${p.auxiliaryIndex}}`).join(',\n') + '\n};\n';
  return header;
}
if (process.platform !== 'win32') throw new Error('Private native self-test requires Windows x86 MSVC; it is not skipped.');
const vcvars = process.env.GREEN_CIRCLE_MSVC_VCVARS ?? 'C:\\Program Files (x86)\\Microsoft Visual Studio\\2022\\BuildTools\\VC\\Auxiliary\\Build\\vcvarsall.bat';
await readFile(vcvars);
const directory = await mkdtemp(path.join(os.tmpdir(), 'green-circle-private-selftest-'));
console.log(`PRIVATE isolated native self-test fixture: ${directory}`);
console.log('Legacy exact-input JASS/runtime/controller lifecycle tests are a separate test:private:environment command; they are not part of this result.');
try {
  const sources = {};
  for (const name of ['bridge.cpp', 'controller.cpp', 'common.h']) {
    const source = path.join(root, 'native/beastmaster', name);
    sources[`native/beastmaster/${name}`] = sha(await readFile(source));
    await copyFile(source, path.join(directory, name));
  }
  const header = generatedHeader();
  await writeFile(path.join(directory, 'profile.generated.h'), header);
  const compile = ['@echo off', `call "${vcvars}" x86 >nul`, 'if errorlevel 1 exit /b 1',
    'cl /nologo /std:c++20 /W4 /WX /MT /EHsc /Od /Oy- /DUNICODE /D_UNICODE /I"." /LD "bridge.cpp" /Fe:"beastmaster-bridge.dll" /link advapi32.lib',
    'if errorlevel 1 exit /b 1',
    'cl /nologo /std:c++20 /W4 /WX /MT /EHsc /Od /Oy- /DUNICODE /D_UNICODE /I"." "controller.cpp" /Fe:"beastmaster-controller.exe" /link advapi32.lib',
    'exit /b %errorlevel%', ''].join('\r\n');
  await writeFile(path.join(directory, 'compile.cmd'), compile);
  const built = spawnSync(process.env.ComSpec ?? 'cmd.exe', ['/d', '/c', 'compile.cmd'], { cwd: directory, stdio: 'inherit', windowsHide: true });
  if (built.error) throw built.error;
  if (built.status !== 0) throw new Error(`Private isolated native compile failed: ${built.status}`);
  const files = {};
  for (const name of ['beastmaster-controller.exe', 'beastmaster-bridge.dll']) files[name] = sha(await readFile(path.join(directory, name)));
  await writeFile(path.join(directory, 'fixture.json'), JSON.stringify({ mode: 'ISOLATED_NATIVE_SELF_TEST_ONLY', profileHash: sha(JSON.stringify(profiles)), sources, generatedHeaderSha256: sha(header), files }, null, 2));
  const result = spawnSync(process.execPath, ['node_modules/vitest/vitest.mjs', 'run', '--config', 'vitest.private.config.ts', ...process.argv.slice(2)], {
    cwd: root, stdio: 'inherit', windowsHide: true,
    env: { ...process.env, GREEN_CIRCLE_PRIVATE_NATIVE_FIXTURE: directory },
  });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
} finally {
  // The sole recursive target comes directly from this invocation's mkdtemp.
  await rm(directory, { recursive: true, force: true });
  console.log('Private self-test fixture removed; delivery outputs were untouched.');
}
