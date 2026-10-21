// Launch the actual shipped EXE. Only appData and the native file-picker result
// are controlled by the harness; main, preload, parser and worker stay shipped.
import path from 'node:path';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';

export async function launchPackagedApp(root, out, appData, { executableName = '无聊的小工具.exe', disableHardwareAcceleration = true, mainInspector = true, readerAudit = false, performanceFile } = {}) {
  assert.equal(path.basename(executableName), executableName, 'executable must be a package member');
  const mainText = await readFile(path.join(root, 'resources/app/dist/electron/main.js'), 'utf8');
  const entryLine = mainText.split('\n').findIndex(line => /^(?:const|var|let) currentDirectory = /u.test(line));
  assert(entryLine >= 0, 'explicit executable main entry must be located before launching application state');
  const require = createRequire(path.join(process.env.GC_AUTOMATION_MODULES ?? 'C:/Users/wuhu~/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules', 'bundle.cjs'));
  const { chromium } = require('playwright');
  const cwd = path.join(out, 'independent-cwd');
  await mkdir(cwd, { recursive: true });
  await mkdir(appData, { recursive: true });
  const env = { ...process.env }; delete env.ELECTRON_RUN_AS_NODE; delete env.VITE_DEV_SERVER_URL;
  if (performanceFile) {
    assert(path.isAbsolute(performanceFile), 'performance evidence path must be absolute');
    env.GC_COMPARISON_PROFILE_FILE = performanceFile;
  }
  const auditProfile=path.join(appData,'green-circle-map-manager-user-v1');
  assert(mainInspector||readerAudit,'uninspected startup requires audit profile isolation');
  if(readerAudit){assert((await readFile(path.join(auditProfile,'app_data/database/green-circle.db'))).length>0);env.GC_READER_AUDIT_PROFILE=auditProfile;}
  const child = spawn(path.join(root, executableName), [...(mainInspector?['--inspect-brk=0']:[]), '--remote-debugging-port=0', ...(readerAudit?['--reader-audit']:[]), ...(disableHardwareAcceleration ? ['--disable-gpu'] : [])], { cwd, env, windowsHide:true, stdio:['ignore','pipe','pipe'] });
  let logs = '', socket, browser;
  child.stdout.on('data', b => logs += b.toString()); child.stderr.on('data', b => logs += b.toString());
  child.on('error', e => logs += e.stack);
  const waitFor = async (fn, timeoutMs = 60000) => {
    const end = Date.now() + timeoutMs;
    while (Date.now() < end) { const v = fn(); if (v) return v; if (child.exitCode !== null || child.signalCode !== null) break; await new Promise(r => setTimeout(r, 40)); }
    throw new Error('startup timeout: ' + logs);
  };
  try {
    let send;
    const electronExpression = `process.getBuiltinModule('module').createRequire(${JSON.stringify(path.join(root,'resources/app/package.json'))})('electron')`;
    if(mainInspector){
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
    send = (method, params={}) => new Promise((resolve,reject) => { const id=++next; pending.set(id,{resolve,reject}); socket.send(JSON.stringify({id,method,params})); });
    await send('Runtime.enable'); await send('Debugger.enable');
    await send('NodeWorker.enable',{waitForDebuggerOnStart:false});
    const breakpoint = await send('Debugger.setBreakpointByUrl', {urlRegex:'resources[/\\\\]app[/\\\\]dist[/\\\\]electron[/\\\\]main\\.js$',lineNumber:entryLine});
    await send('Runtime.runIfWaitingForDebugger');
    let mainPause;
    for(let attempts=0;attempts<8;attempts++) { const pause=await waitFor(()=>paused.shift()); if(pause.hitBreakpoints?.includes(breakpoint.breakpointId)){mainPause=pause;break;} await send('Debugger.resume'); }
    assert(mainPause, 'paused at shipped main entry');
    const isolation=readerAudit?`${electronExpression}.app.setPath('userData',${JSON.stringify(auditProfile)});`:`${electronExpression}.app.setPath('appData',${JSON.stringify(appData)}); ${electronExpression}.app.setPath('userData',${JSON.stringify(path.join(appData,'无聊的小工具'))});`;
    const isolated = await send('Debugger.evaluateOnCallFrame', {callFrameId:mainPause.callFrames[0].callFrameId,expression:`${isolation} ${disableHardwareAcceleration ? `${electronExpression}.app.disableHardwareAcceleration();` : ''}`,returnByValue:true});
    assert(!isolated.exceptionDetails, JSON.stringify(isolated));
    const checked = await send('Debugger.evaluateOnCallFrame', {callFrameId:mainPause.callFrames[0].callFrameId,expression:`${electronExpression}.app.getPath(${readerAudit?"'userData'":"'appData'"})`,returnByValue:true});
    assert.equal(checked.result?.value, readerAudit?auditProfile:appData, 'isolation must be active before main entry resumes');
    await send('Debugger.removeBreakpoint',{breakpointId:breakpoint.breakpointId}); await send('Debugger.resume');
    await send('Debugger.disable');
    }
    const chromeUrl = await waitFor(()=>logs.match(/DevTools listening on (ws:\/\/[^\s]+)/)?.[1]);
    browser = await chromium.connectOverCDP(chromeUrl);
    let page = await waitFor(()=>browser.contexts()[0]?.pages()[0]);
    const rendererSession = await page.context().newCDPSession(page);
    await rendererSession.send('Runtime.runIfWaitingForDebugger');
    await rendererSession.send('Debugger.resume').catch(()=>{});
    await rendererSession.detach();
    const evaluate = async (fn, arg) => {
      assert(send,'main Inspector disabled');
      const v=await send('Runtime.evaluate',{expression:`(${fn.toString()})(${electronExpression},${JSON.stringify(arg) ?? 'undefined'})`,awaitPromise:true,returnByValue:true});
      if(v.exceptionDetails) throw new Error(JSON.stringify(v.exceptionDetails)); return v.result.value;
    };
    return { page, evaluate, mainInspector, logs:()=>logs, pid:child.pid,
      /** The Inspector's temporary appData override does not survive native
       * app.relaunch. Record that real application request, suppress its unsafe
       * scheduler, and let the caller reopen this EXE with the same isolation.
       * No restore IPC, service, database, or app.exit behavior is replaced. */
      armControlledRelaunch: async (proofName = 'relaunch-request.json') => {
        assert(mainInspector, 'controlled relaunch needs the owned main Inspector');
        assert.equal(path.basename(proofName), proofName, 'relaunch proof must be one owned output member');
        const proofFile = path.join(out, proofName);
        await evaluate(({ app }, file) => {
          if (globalThis.__gcOwnedRelaunchArmed) throw new Error('Owned relaunch already armed');
          const fs = process.getBuiltinModule('fs');
          if (fs.existsSync(file)) throw new Error('Relaunch proof already exists');
          globalThis.__gcOwnedRelaunchArmed = true;
          globalThis.__gcOwnedRelaunchOriginal = app.relaunch;
          app.relaunch = options => {
            fs.writeFileSync(file, JSON.stringify({ pid: process.pid, requestedAt: Date.now(),
              executable: process.execPath, appData: app.getPath('appData'), userData: app.getPath('userData'),
              options: options ?? null, nativeAutomaticRelaunch: false,
              restartMode: 'application-request-observed-owned-relaunch' }), { flag: 'wx' });
          };
        }, proofFile);
        return proofFile;
      },
      disconnectRenderer:async()=>{await browser.close();browser=undefined;},
      reconnectRenderer:async()=>{browser=await chromium.connectOverCDP(chromeUrl);page=await waitFor(()=>browser.contexts()[0]?.pages()[0]);return page;},
      waitForExit:async({timeoutMs=60000}={})=>{assert(Number.isSafeInteger(timeoutMs)&&timeoutMs>0&&timeoutMs<=7200000);socket?.close();await waitFor(()=>child.exitCode!==null||child.signalCode!==null,timeoutMs);return {pid:child.pid,exitCode:child.exitCode,signalCode:child.signalCode};}, close:async()=> { await writeFile(path.join(out,'process.log'),logs); if(child.exitCode===null&&child.signalCode===null) await Promise.race([(mainInspector?evaluate(({app})=>app.quit()):page.evaluate(()=>window.desktopApi.windowControls.close())).catch(()=>{}),new Promise(r=>setTimeout(r,1500))]); socket?.close(); await browser?.close().catch(()=>{}); if(child.exitCode===null&&child.signalCode===null)await Promise.race([new Promise(resolve=>child.once('exit',resolve)),new Promise(resolve=>setTimeout(resolve,5000))]); if(child.exitCode===null&&child.signalCode===null)child.kill(); await waitFor(()=>child.exitCode!==null||child.signalCode!==null); } };
  } catch(error) { await writeFile(path.join(out,'process.log'),logs); socket?.close(); await browser?.close().catch(()=>{}); child.kill(); throw error; }
}
