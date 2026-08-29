import { spawn } from 'node:child_process';
import { readFile, rm, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';

const require = createRequire(import.meta.url);
const electronPath = require('electron') as string;
const forwardedArguments = process.argv.slice(2);

const contentTypes: Record<string, string> = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
};

async function startRendererServer(): Promise<{
  url: string;
  close: () => Promise<void>;
}> {
  const root = path.resolve('dist', 'renderer');
  const server = createServer(async (request, response) => {
    try {
      const pathname = decodeURIComponent(new URL(request.url ?? '/', 'http://127.0.0.1').pathname);
      const relativePath = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
      let filePath = path.resolve(root, relativePath);
      if (filePath !== root && !filePath.startsWith(`${root}${path.sep}`)) {
        response.writeHead(403).end();
        return;
      }
      if ((await stat(filePath)).isDirectory()) filePath = path.join(filePath, 'index.html');
      const content = await readFile(filePath);
      response.writeHead(200, {
        'Cache-Control': 'no-store',
        'Content-Type': contentTypes[path.extname(filePath).toLowerCase()] ?? 'application/octet-stream',
      });
      response.end(content);
    } catch {
      response.writeHead(404).end();
    }
  });
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${address.port}`,
    close: () => new Promise<void>((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    }),
  };
}

function runCapture(rendererUrl: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const child = spawn(
      electronPath,
      ['--disable-gpu', '--disable-gpu-compositing', '--in-process-gpu', '.', '--capture-screenshot', ...forwardedArguments],
      {
        cwd: process.cwd(),
        env: { ...process.env, VITE_DEV_SERVER_URL: rendererUrl },
        stdio: 'inherit',
        windowsHide: false,
      },
    );
    child.once('error', reject);
    child.once('exit', async (code) => {
      if (child.pid) {
        await rm(path.join(os.tmpdir(), `green-circle-screenshot-${child.pid}`), {
          recursive: true,
          force: true,
          maxRetries: 5,
          retryDelay: 100,
        }).catch((error: unknown) => {
          console.warn('[app-screenshot] 临时数据清理失败', error);
        });
      }
      resolve(code ?? 1);
    });
  });
}

const rendererServer = await startRendererServer();
try {
  let exitCode = 1;
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    exitCode = await runCapture(rendererServer.url);
    if (exitCode === 0) break;
    if (attempt < 3) {
      console.warn(`[app-screenshot] 第 ${attempt} 次截图不完整，正在自动重试`);
    }
  }
  process.exitCode = exitCode;
} finally {
  await rendererServer.close();
}
