import {createHash} from 'node:crypto';
import {readFile,writeFile,readdir,mkdir,lstat} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const receipt=path.join(root,'.packaging/build/current-desktop-build.json');
const hash=b=>createHash('sha256').update(b).digest('hex');
async function tree(directory){
  const files={};
  for(const row of (await readdir(directory,{withFileTypes:true})).sort((a,b)=>a.name.localeCompare(b.name,'en'))){
    const file=path.join(directory,row.name);if(row.isSymbolicLink())throw new Error('Build input/output contains a symbolic link');
    if(row.isDirectory())for(const [name,value]of Object.entries(await tree(file)))files[row.name+'/'+name]=value;
    else if(row.isFile())files[row.name]=hash(await readFile(file));
  }
  return files;
}
async function inputs(){
  const tools={};for(const name of (await readdir(path.join(root,'tools'))).filter(name=>name.endsWith('.py')).sort())tools[name]=hash(await readFile(path.join(root,'tools',name)));
  const files={src:await tree(path.join(root,'src')),config:await tree(path.join(root,'config')),tools,toolData:await tree(path.join(root,'tools/data'))};
  for(const name of ['index.html','package.json','package-lock.json','vite.config.ts','vite.main.config.ts','vite.preload.config.ts','tsconfig.app.json','tsconfig.electron.json','scripts/ensure-desktop-build.mjs','scripts/prepare-renderer-output.mjs','scripts/verify-renderer-output.mjs','scripts/verify-electron-output.mjs','scripts/verify-public-boundary.mjs'])files[name]=hash(await readFile(path.join(root,name)));
  return hash(JSON.stringify(files));
}
async function outputs(){
  for(const file of ['dist/electron/main.js','dist/electron/preload.cjs','dist/electron/comparison-worker.js','dist/electron/content-fingerprint-worker.js','dist/electron/runtime-contract-worker.js','dist/electron/tower-profile-worker.js','dist/electron/artifact-maintenance-worker.js','dist/renderer/index.html'])if(!(await lstat(path.join(root,file))).isFile())throw new Error('Missing desktop output');
  return {electron:await tree(path.join(root,'dist/electron')),renderer:await tree(path.join(root,'dist/renderer'))};
}
const before=await inputs();let current;
try{current=JSON.parse(await readFile(receipt,'utf8'));}catch(error){if(error.code!=='ENOENT'&&!(error instanceof SyntaxError))throw error;}
let valid=false;
if(current?.schemaVersion===1&&current.inputFingerprint===before){try{valid=JSON.stringify(await outputs())===JSON.stringify(current.outputs);}catch{/* Missing output requires a build. */}}
if(!valid){
  if(process.argv.includes('--verify-only'))throw new Error('桌面构建与当前源码不一致，请先完成构建');
  console.log('正在更新桌面程序…');
  const child=spawnSync(process.platform==='win32'?'cmd.exe':'npm',process.platform==='win32'?['/d','/s','/c','npm.cmd run build']:['run','build'],{cwd:root,env:{...process.env,GREEN_CIRCLE_PRIVATE_BUILD:'0'},windowsHide:true,stdio:'inherit'});
  if(child.error)throw child.error;if(child.status!==0)process.exit(child.status??1);
  if(await inputs()!==before)throw new Error('源码在构建期间发生变化，请重新启动');
  current={schemaVersion:1,inputFingerprint:before,outputs:await outputs()};await mkdir(path.dirname(receipt),{recursive:true});await writeFile(receipt,JSON.stringify(current,null,2)+'\n');
}
console.log('桌面程序与当前源码一致。');
