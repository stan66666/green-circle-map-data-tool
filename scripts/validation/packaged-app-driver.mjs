// Launch the actual shipped EXE. Only appData and the native file-picker result
// are controlled by the harness; main, preload, parser and worker stay shipped.
import path from 'node:path';
import { mkdir, writeFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';

export async function launchPackagedApp(root, out, appData) {
  const require = createRequire(path.join(process.env.GC_AUTOMATION_MODULES ?? 'C:/Users/wuhu~/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules', 'bundle.cjs'));
  const { chromium } = require('playwright');
  const cwd = path.join(out, 'independent-cwd');
  await mkdir(cwd, { recursive: true });
  await mkdir(appData, { recursive: true });
  const env = { ...process.env }; delete env.ELECTRON_RUN_AS_NODE; delete env.VITE_DEV_SERVER_URL;
  const child = spawn(path.join(root, '无聊的小工具.exe'), ['--inspect-brk=0', '--remote-debugging-port=0', '--disable-gpu'], { cwd, env, windowsHide:true, stdio:['ignore','pipe','pipe'] });
  let logs = '', socket, browser;
  child.stdout.on('data', b => logs += b.toString()); child.stderr.on('data', b => logs += b.toString());
  child.on('error', e => logs += e.stack);
  const waitFor = async fn => {
    const end = Date.now() + 60000;
    while (Date.now() < end) { const v = fn(); if (v) return v; if (child.exitCode !== null) break; await new Promise(r => setTimeout(r, 40)); }
    throw new Error('startup timeout: ' + logs);
  };
  try {
    const nodeUrl = await waitFor(() => logs.match(/Debugger listening on (ws:\/\/[^\s]+)/)?.[1]);
    socket = new WebSocket(nodeUrl); await new Promise((resolve,reject) => { socket.onopen=resolve; socket.onerror=reject; });
    let next = 0; const pending = new Map(), paused = [];
    socket.onmessage = event => {
      const m=JSON.parse(event.data);
      if(m.id) { const p=pending.get(m.id); pending.delete(m.id); if(m.error)p?.reject(new Error(JSON.stringify(m.error))); else p?.resolve(m.result); }
      if(m.method==='Debugger.paused')paused.push(m.params);
      // Electron's inspect-brk also holds new worker isolates at startup.
      // Resume their runtime without changing worker code or workerData.
      if(m.method==='NodeWorker.attachedToWorker') void send('NodeWorker.sendMessageToWorker', {
        sessionId:m.params.sessionId, message:JSON.stringify({id:1,method:'Runtime.runIfWaitingForDebugger'}),
      }).catch(()=>{});
    };
    const send = (method, params={}) => new Promise((resolve,reject) => { const id=++next; pending.set(id,{resolve,reject}); socket.send(JSON.stringify({id,method,params})); });
    await send('Runtime.enable'); await send('Debugger.enable');
    await send('NodeWorker.enable',{waitForDebuggerOnStart:false});
    const breakpoint = await send('Debugger.setBreakpointByUrl', {urlRegex:'resources[/\\\\]app[/\\\\]dist[/\\\\]electron[/\\\\]main\\.js$',lineNumber:0});
    await send('Runtime.runIfWaitingForDebugger');
    let mainPause;
    for(let attempts=0;attempts<8;attempts++) { const pause=await waitFor(()=>paused.shift()); if(pause.hitBreakpoints?.includes(breakpoint.breakpointId)){mainPause=pause;break;} await send('Debugger.resume'); }
    assert(mainPause, 'paused at shipped main entry');
    const electronExpression = `process.getBuiltinModule('module').createRequire(${JSON.stringify(path.join(root,'resources/app/package.json'))})('electron')`;
    const isolated = await send('Debugger.evaluateOnCallFrame', {callFrameId:mainPause.callFrames[0].callFrameId,expression:`${electronExpression}.app.setPath('appData',${JSON.stringify(appData)}); ${electronExpression}.app.setPath('userData',${JSON.stringify(path.join(appData,'无聊的小工具'))}); ${electronExpression}.app.disableHardwareAcceleration();`,returnByValue:true});
    assert(!isolated.exceptionDetails, JSON.stringify(isolated));
    await send('Debugger.removeBreakpoint',{breakpointId:breakpoint.breakpointId}); await send('Debugger.resume');
    await send('Debugger.disable');
    const chromeUrl = await waitFor(()=>logs.match(/DevTools listening on (ws:\/\/[^\s]+)/)?.[1]);
    browser = await chromium.connectOverCDP(chromeUrl);
    const page = await waitFor(()=>browser.contexts()[0]?.pages()[0]);
    const evaluate = async (fn, arg) => {
      const v=await send('Runtime.evaluate',{expression:`(${fn.toString()})(${electronExpression},${JSON.stringify(arg) ?? 'undefined'})`,awaitPromise:true,returnByValue:true});
      if(v.exceptionDetails) throw new Error(JSON.stringify(v.exceptionDetails)); return v.result.value;
    };
    return { page, evaluate, close:async()=> { await writeFile(path.join(out,'process.log'),logs); await evaluate(({app})=>app.quit()).catch(()=>{}); socket.close(); await browser.close().catch(()=>{}); child.kill(); } };
  } catch(error) { await writeFile(path.join(out,'process.log'),logs); socket?.close(); await browser?.close().catch(()=>{}); child.kill(); throw error; }
}
