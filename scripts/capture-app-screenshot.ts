import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const electronPath = require('electron') as string;
const forwardedArguments = process.argv.slice(2);

function runCapture(): Promise<number> {
  return new Promise((resolve, reject) => {
    const child = spawn(
      electronPath,
      ['.', '--capture-screenshot', ...forwardedArguments],
      {
        cwd: process.cwd(),
        stdio: 'inherit',
        windowsHide: false,
      },
    );
    child.once('error', reject);
    child.once('exit', (code) => resolve(code ?? 1));
  });
}

let exitCode = 1;
for (let attempt = 1; attempt <= 3; attempt += 1) {
  exitCode = await runCapture();
  if (exitCode === 0) break;
  if (attempt < 3) {
    console.warn(`[app-screenshot] 第 ${attempt} 次截图不完整，正在自动重试`);
  }
}

process.exitCode = exitCode;
