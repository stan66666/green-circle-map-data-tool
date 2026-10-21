import { readFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { applyBeastmasterScriptPatch, buildBeastmasterScriptPatch, sha256 } from '../src/modules/beastmaster-skill-lock/services/jass-patch.js';
const directory = 'tmp/beastmaster-lock-deps';
const executable = `${directory}/pjass.exe`;
if (sha256(await readFile(executable)) !== 'e6384d68fbaf4950d68e174945377dbd8b3b7c310c59122651d5a95ec0fb37d6') throw new Error('PJASS_HASH_MISMATCH');
for (const [file, hash] of [['common', '9cb04da1c75dd30025d96fec12b4302c2f6a1f1a8c864b66d6cf52c65ecde924'], ['Blizzard', 'd290865bd673f8394f4e6fb7b4d6720412fed3a447877523cec9e54e65b8e62c']]) {
  if (sha256(await readFile(`${directory}/${file}.txt`)) !== hash) throw new Error('GAME_LIBRARY_MISMATCH');
}
for (const profile of ['reference','current']) {
 const source=await readFile(`tmp/beastmaster-${profile}/source.bin`);
 const evidence=JSON.parse(await readFile(`tmp/beastmaster-${profile}/evidence.json`,'utf8'));
 const patch=buildBeastmasterScriptPatch(source,evidence);
 for(const [name,input] of [['original',source],['runtime-memory',applyBeastmasterScriptPatch(source,patch)]] as const) {
  const result=spawnSync(executable,[`${directory}/common.txt`,`${directory}/Blizzard.txt`,'-'],{input,windowsHide:true,encoding:'utf8',timeout:30000,maxBuffer:2_000_000});
  console.log(`${profile}/${name}: ${result.stdout}`);
  if(result.status!==0) throw new Error(`PJASS_FAILED_${profile}_${name}: ${result.error ?? result.stderr}`);
 }
}
