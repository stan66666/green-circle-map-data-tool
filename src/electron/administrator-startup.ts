import { execFile } from 'node:child_process';
import path from 'node:path';
import { promisify } from 'node:util';

const runFile = promisify(execFile);
const psLiteral = (value: string): string => `'${value.replaceAll("'", "''")}'`;

// Request normal Windows UAC before opening data or starting the runtime controller.
export async function ensureAdministratorStartup(packaged: boolean, appPath: string): Promise<boolean> {
  if (process.platform !== 'win32') return true;
  const powershell = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const run = (code: string) => runFile(powershell, ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(code, 'utf16le').toString('base64')], { windowsHide: true });
  const { stdout } = await run('[Security.Principal.WindowsPrincipal]::new([Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)');
  if (stdout.trim() === 'True') return true;
  if (stdout.trim() !== 'False') throw new Error('无法确认管理员权限，未启动运行时功能。');
  const args = packaged ? '' : ` -ArgumentList ${psLiteral('"' + appPath + '"')}`;
  await run(`$ErrorActionPreference='Stop'; Start-Process -FilePath ${psLiteral(process.execPath)} -Verb RunAs -WindowStyle Hidden -WorkingDirectory ${psLiteral(process.cwd())}${args}`);
  return false;
}