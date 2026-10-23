import {mkdtemp,writeFile,mkdir,readFile,rm,readdir,rename} from 'node:fs/promises';
import {execFile} from 'node:child_process';
import {createHash} from 'node:crypto';
import {promisify} from 'node:util';
import os from 'node:os';
vi.mock('../coverage-ledger-service.js', () => ({ensureRootReceipt: vi.fn(), beginProcess: vi.fn(async () => ({})), finishProcess: vi.fn()}));
import type { MapArtifactManifest } from '@/modules/comparison/types/map-artifact.js';
import { PythonMapArtifactRunner } from '../map-artifact-runner.js';
import path from 'node:path';

const manifest: MapArtifactManifest = {
  schemaVersion: 1,
  profileSchemaVersion: 2,
  parserVersion: 'parser-1',
  mapId: 'map-1',
  mapSha256: 'a'.repeat(64),
  sourceFile: 'map.w3x',
  parsedAt: '2026-07-15T01:00:00.000Z',
  status: 'ready',
  counts: { heroTowers: 34, growthTowers: 17, skills: 100 },
  completeness: { towerInventory: true, skillText: true, skillValues: true },
};

describe('固定 Python 地图解析入口', () => {
  it.each(['temporary-lock','permanent-lock','staged-move-failure'])('publication %s preserves accepted data and handles the owned candidate',async(mode)=>{
    const root=await mkdtemp(path.join(os.tmpdir(),'gc-parser-publication-'));
    try {
      const out=path.join(root,'map');await mkdir(path.join(out,'artifacts'),{recursive:true});
      await writeFile(path.join(out,'artifacts','manifest.json'),'OLD_ACCEPTED');
      let blocked=0;
      const move:typeof rename=async(from,to)=>{
        const source=String(from);
        if((mode==='temporary-lock'&&blocked++<2)||(mode==='permanent-lock'&&!source.includes('.parse-task-'))||(mode==='staged-move-failure'&&source.includes('.parse-task-')))throw Object.assign(new Error('directory locked'),{code:'EPERM'});
        return rename(from,to);
      };
      const runner=new PythonMapArtifactRunner({pythonExecutable:'python',publicationRename:move,runProcess:async(_command,args)=>{
        const target=args[args.indexOf('--output-directory')+1]!;await mkdir(path.join(target,'artifacts'),{recursive:true});
        await writeFile(path.join(target,'artifacts','manifest.json'),'NEW_ACCEPTED');
        return {stdout:JSON.stringify({manifest}),stderr:''};
      }});
      const pending=runner.run({mapId:'map-1',mapVersion:'V1',mapPath:path.join(root,'source.w3x'),outputDirectory:out,expectedSha256:'a'.repeat(64),parserVersion:'parser-1',profileSchemaVersion:2,force:true});
      if(mode==='temporary-lock') {
        await expect(pending).resolves.toEqual(manifest);
        expect(await readFile(path.join(out,'artifacts','manifest.json'),'utf8')).toBe('NEW_ACCEPTED');
      } else {
        await expect(pending).rejects.toThrow('directory locked');
        expect(await readFile(path.join(out,'artifacts','manifest.json'),'utf8')).toBe('OLD_ACCEPTED');
        const candidates=(await readdir(out)).filter(n=>n.startsWith('.parse-task-'));expect(candidates).toHaveLength(1);
        expect(await readFile(path.join(out,candidates[0]!,'artifacts','manifest.json'),'utf8')).toBe('NEW_ACCEPTED');
        expect(JSON.parse(await readFile(path.join(out,candidates[0]!,'publication-failure.json'),'utf8')).scope).toContain('not applied');
      }
    } finally {await rm(root,{recursive:true,force:true});}
  },10000);
  it('使用固定脚本和参数数组执行且不启用 shell', async () => {
    const runProcess = vi.fn(async (_command: string, _args: string[], _options: unknown) => ({
      stdout: JSON.stringify({ cache_hit: false, manifest }),
      stderr: '',
    }));
    const runner = new PythonMapArtifactRunner({
      pythonExecutable: 'python',
      scriptPath: 'C:\\app\\tools\\parse_registered_map.py',
      runProcess,
      transactionalPublication:false,
    });

    const result = await runner.run({
      mapId: 'map-1',
      mapVersion: 'V8.8.2',
      mapPath: 'C:\\maps\\new map.w3x',
      outputDirectory: 'C:\\data\\map-1',
      expectedSha256: 'a'.repeat(64),
      parserVersion: 'parser-1',
      profileSchemaVersion: 2,
      force: true,
    });

    expect(result).toEqual(manifest);
    expect(runProcess).toHaveBeenCalledWith(
      'python',
      [
        'C:\\app\\tools\\parse_registered_map.py',
        '--map-path',
        path.toNamespacedPath('C:\\maps\\new map.w3x'),
        '--output-directory',
        path.toNamespacedPath('C:\\data\\map-1'),
        '--expected-sha256',
        'a'.repeat(64),
        '--map-id',
        'map-1',
        '--map-version',
        'V8.8.2',
        '--parser-version',
        'parser-1',
        '--profile-schema-version',
        '2',
        '--force',
      ],
      expect.objectContaining({ shell: false, windowsHide: true }),
    );
    const frozenRunner = new PythonMapArtifactRunner({ pythonExecutable: 'C:\\app\\parser.exe', runProcess,transactionalPublication:false });
    const deepOutput = 'C:\\data' + '\\nested'.repeat(50);
    const frozenInput = { mapId: 'map-1', mapVersion: 'V8.8.2', mapPath: 'C:\\maps\\new map.w3x',
      outputDirectory: deepOutput, expectedSha256: 'a'.repeat(64), parserVersion: 'parser-1', profileSchemaVersion: 2, force: true };
    await frozenRunner.run(frozenInput);
    expect(runProcess.mock.lastCall?.[1]).toEqual(expect.arrayContaining([
      '--map-path', path.toNamespacedPath(frozenInput.mapPath), '--output-directory', path.toNamespacedPath(deepOutput),
    ]));
    const coverageProcess = vi.fn(async (_command: string, _args: string[], _options: unknown) => ({ stdout: JSON.stringify({ coverage_only: true }), stderr: '' }));
    await new PythonMapArtifactRunner({ pythonExecutable: 'C:\\app\\parser.exe', runProcess: coverageProcess }).ensureCoverage(frozenInput);
    expect(coverageProcess.mock.lastCall?.[1]).toEqual(expect.arrayContaining(['--output-directory', path.toNamespacedPath(deepOutput)]));
  });

  it.each(['frozen', 'script'] as const)('passes a deep runtime recipe to a real CLI reader in %s mode', async (mode) => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'gc-parser-recipe-cli-'));
    try {
      const recipeBytes = Buffer.from('recipe CLI boundary: 地图资料完整', 'utf8');
      const recipeSha256 = createHash('sha256').update(recipeBytes).digest('hex');
      const recipeName = `${'a'.repeat(64)}.recipe.json.gz`;
      let releaseRoot = path.join(root, '解压 分享包');
      while (path.join(releaseRoot, 'resources', 'runtime-contracts', recipeName).length < 275) {
        releaseRoot = path.join(releaseRoot, 'nested-release-path');
      }
      const recipePath = path.join(releaseRoot, 'resources', 'runtime-contracts', recipeName);
      await mkdir(path.dirname(recipePath), {recursive: true});
      await writeFile(recipePath, recipeBytes);
      expect(recipePath.length).toBeGreaterThan(260);
      const exec = promisify(execFile);
      // The child consumes the actual argv path and bytes. Windows consumers
      // without a longPathAware manifest require this explicit namespace.
      const reader = `
        const assert = require('node:assert/strict');
        const fs = require('node:fs');
        const crypto = require('node:crypto');
        const args = process.argv.slice(1);
        assert.equal(args.filter(value => value === '--runtime-recipe').length, 1);
        assert.equal(args.filter(value => value === '--runtime-recipe-sha256').length, 1);
        const recipe = args[args.indexOf('--runtime-recipe') + 1];
        const expected = args[args.indexOf('--runtime-recipe-sha256') + 1];
        assert.ok(recipe && expected, 'recipe and pinned SHA must reach the child');
        if (process.platform === 'win32') {
          assert.ok(recipe.startsWith(String.fromCharCode(92, 92, 63, 92)), 'deep recipe path must have the Windows namespace');
        }
        assert.equal(crypto.createHash('sha256').update(fs.readFileSync(recipe)).digest('hex'), expected);
        console.log(${JSON.stringify(JSON.stringify({manifest}))});
      `;
      const runtimeRecipe = vi.fn(async () => ({path: recipePath, sha256: recipeSha256}));
      const runner = new PythonMapArtifactRunner({
        pythonExecutable: process.execPath,
        scriptPath: mode === 'script' ? path.join(root, 'parse_registered_map.py') : undefined,
        transactionalPublication: false,
        runtimeRecipe,
        runProcess: async (command, args, options) => {
          expect(options).toMatchObject({shell: false, windowsHide: true});
          const output = await exec(command, ['-e', reader, '--', ...args], options);
          return {stdout: String(output.stdout), stderr: String(output.stderr)};
        },
      });
      await expect(runner.run({
        mapId: 'map-1', mapVersion: 'V8.8.2', mapPath: path.join(root, 'source.w3x'),
        outputDirectory: path.join(root, 'map-output'), expectedSha256: 'a'.repeat(64),
        parserVersion: 'parser-1', profileSchemaVersion: 2, force: false,
      })).resolves.toEqual(manifest);
      expect(runtimeRecipe).toHaveBeenCalledTimes(1);
      expect(runtimeRecipe).toHaveBeenCalledWith('a'.repeat(64));
    } finally {
      await rm(root, {recursive: true, force: true});
    }
  });

  it('拒绝没有合法清单的进程输出', async () => {
    const runner = new PythonMapArtifactRunner({
      pythonExecutable: 'python',
      scriptPath: 'C:\\app\\tools\\parse_registered_map.py',
      transactionalPublication:false,
      runProcess: async () => ({ stdout: 'not-json', stderr: 'internal path' }),
    });

    await expect(
      runner.run({
        mapId: 'map-1',
        mapVersion: 'V8.8.2',
        mapPath: 'C:\\maps\\map.w3x',
        outputDirectory: 'C:\\data\\map-1',
        expectedSha256: 'a'.repeat(64),
        parserVersion: 'parser-1',
        profileSchemaVersion: 2,
        force: false,
      }),
    ).rejects.toThrow('地图解析进程没有返回有效结果');
  });
  it('keeps prior artifacts and snapshots intact when a real owned subprocess is cancelled',async()=>{
    const root=await mkdtemp(path.join(os.tmpdir(),'gc-parser-cancel-'));
    try{
      const out=path.join(root,'map');await mkdir(path.join(out,'artifacts'),{recursive:true});await mkdir(path.join(out,'fact-snapshots'),{recursive:true});
      await writeFile(path.join(out,'artifacts','manifest.json'),'PREVIOUS_ACCEPTED');await writeFile(path.join(out,'fact-snapshots','active.json'),'PREVIOUS_SNAPSHOT');
      const script=path.join(root,'slow.cjs');await writeFile(script,"setInterval(()=>{},1000);console.log('started');");
      const runner=new PythonMapArtifactRunner({pythonExecutable:process.execPath,scriptPath:script});
      const input={mapId:'cancel-map',mapVersion:'V1',mapPath:path.join(root,'source.w3x'),outputDirectory:out,expectedSha256:'a'.repeat(64),parserVersion:'parser-1',profileSchemaVersion:2,force:true};
      const task=runner.run(input);const rejected=expect(task).rejects.toMatchObject({code:'MAP_PARSE_CANCELLED'});
      for(let i=0;i<100&&runner.getTaskStatus(input.mapId).state!=='running';i++)await new Promise(r=>setTimeout(r,10));
      expect(runner.cancel(input.mapId)).toBe(true);await rejected;
      expect(await readFile(path.join(out,'artifacts','manifest.json'),'utf8')).toBe('PREVIOUS_ACCEPTED');
      expect(await readFile(path.join(out,'fact-snapshots','active.json'),'utf8')).toBe('PREVIOUS_SNAPSHOT');
      expect((await readdir(out)).filter(n=>n.startsWith('.parse-task-'))).toEqual([]);
      expect(runner.getTaskStatus(input.mapId).state).toBe('cancelled');
      await writeFile(script,`const fs=require('node:fs'),path=require('node:path');const a=process.argv.slice(2);const out=a[a.indexOf('--output-directory')+1];fs.mkdirSync(path.join(out,'artifacts'),{recursive:true});fs.writeFileSync(path.join(out,'artifacts','manifest.json'),'NEW_ACCEPTED');console.log(${JSON.stringify(JSON.stringify({manifest}))});`);
      await expect(runner.run(input)).resolves.toEqual(manifest);
      expect(await readFile(path.join(out,'artifacts','manifest.json'),'utf8')).toBe('NEW_ACCEPTED');
      expect(await readFile(path.join(out,'fact-snapshots','active.json'),'utf8')).toBe('PREVIOUS_SNAPSHOT');
      const previous=(await readdir(out)).find(n=>n.startsWith('.parse-previous-'))!;
      expect(await readFile(path.join(out,previous,'manifest.json'),'utf8')).toBe('PREVIOUS_ACCEPTED');
    }finally{await rm(root,{recursive:true,force:true});}
  },15000);

});
