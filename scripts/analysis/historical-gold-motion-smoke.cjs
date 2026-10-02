// Isolated renderer check: never load the application main entry or database.
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const root = process.cwd();
const work = path.resolve(process.env.GREEN_CIRCLE_VALIDATION_WORKSPACE || '');
if (!work.startsWith(path.join(root, '.packaging/work/managed') + path.sep)) throw Error('Unmanaged renderer audit');
app.setPath('userData', path.join(work, 'motion-smoke-profile'));
app.disableHardwareAcceleration();
app.whenReady().then(async () => {
  const css = fs.readdirSync(path.join(root, 'dist/renderer/assets')).find(n => n.endsWith('.css'));
  if (!css) throw Error('Renderer stylesheet absent');
  const html = path.join(work, 'motion-smoke.html');
  fs.writeFileSync(html, `<html data-theme="minimal"><head><link rel="stylesheet" href="${pathToFileURL(path.join(root, 'dist/renderer/assets', css)).href}"></head><body><div class="app-shell theme-minimal" data-motion="standard"><button id="control" style="transition:opacity 200ms ease;animation:probe 2s infinite">Control</button></div><div class="dialog-panel"><button id="portal" style="transition:opacity 200ms ease;animation:probe 2s infinite">Portal</button></div><style>@keyframes probe {to{opacity:.5}}</style></body></html>`);
  const window = new BrowserWindow({ show: false, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false } });
  await window.loadFile(html);
  const observations = [];
  for (const theme of ['minimal', 'technology', 'anime']) {
    for (const mode of ['standard', 'reduced', 'off']) {
      const result = await window.webContents.executeJavaScript(`(() => {
        document.documentElement.dataset.theme=${JSON.stringify(theme)};
        const shell=document.querySelector('.app-shell');shell.className='app-shell theme-'+${JSON.stringify(theme)};shell.dataset.motion=${JSON.stringify(mode)};
        return {theme:${JSON.stringify(theme)},mode:${JSON.stringify(mode)},token:getComputedStyle(document.documentElement).getPropertyValue('--motion-ease-standard').trim(),
          controls:['control','portal'].map(id=>{const s=getComputedStyle(document.getElementById(id));return {id,animation:s.animationName,transition:s.transitionProperty}})};
      })()`);
      if (!result.token) throw Error('Motion default missing');
      if (mode === 'standard' && result.controls.some(c => c.animation !== 'probe' || c.transition !== 'opacity')) throw Error('Standard motion was suppressed');
      if (mode !== 'standard' && result.controls.some(c => c.animation !== 'none' || c.transition !== 'none')) throw Error('Reduced/off did not disable animation/transition');
      observations.push(result);
    }
  }
  window.webContents.debugger.attach('1.3');
  await window.webContents.debugger.sendCommand('Emulation.setEmulatedMedia', {features:[{name:'prefers-reduced-motion',value:'reduce'}]});
  const osReduced = await window.webContents.executeJavaScript(`(() => {document.querySelector('.app-shell').dataset.motion='standard';return ['control','portal'].map(id=>{const s=getComputedStyle(document.getElementById(id));return {id,animation:s.animationName,transition:s.transitionProperty}})})()`);
  if (osReduced.some(c=>c.animation!=='none'||c.transition!=='none')) throw Error('OS reduced motion not honored');
  fs.writeFileSync(path.join(work,'motion-smoke-result.json'),JSON.stringify({status:'PASS',observations,osReduced,formalAppLoaded:false},null,2));
  window.destroy();app.quit();
}).catch(error=>{fs.writeFileSync(path.join(work,'motion-smoke-result.json'),JSON.stringify({status:'FAIL',error:String(error)}));app.exit(1);});
