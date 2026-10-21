import { createHash } from 'node:crypto';
import { readFile, realpath } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';
import profiles from '../../../../../config/beastmaster-verified-profiles.json' with { type: 'json' };

const run = promisify(execFile);
const sha = (bytes: Buffer | string) => createHash('sha256').update(bytes).digest('hex');
it('隔离编译的 x86 组件哈希匹配，只执行控制进程的 600 项内部自测', async () => {
  const input = process.env.GREEN_CIRCLE_PRIVATE_NATIVE_FIXTURE;
  if (!input || !path.isAbsolute(input)) throw new Error('Use npm run test:private; isolated compiled fixture is required');
  const directory = await realpath(input);
  const manifest = JSON.parse(await readFile(path.join(directory, 'fixture.json'), 'utf8'));
  expect(manifest.mode).toBe('ISOLATED_NATIVE_SELF_TEST_ONLY');
  expect(manifest.profileHash).toBe(sha(JSON.stringify(profiles)));
  for (const file of ['beastmaster-controller.exe', 'beastmaster-bridge.dll']) {
    const bytes = await readFile(path.join(directory, file));
    expect(sha(bytes)).toBe(manifest.files[file]);
    expect(bytes.toString('ascii', 0, 2)).toBe('MZ');
    expect(bytes.readUInt16LE(bytes.readUInt32LE(0x3c) + 4)).toBe(0x14c);
  }
  const { stdout } = await run(path.join(directory, 'beastmaster-controller.exe'), ['--self-test'], { windowsHide: true });
  expect(JSON.parse(stdout)).toEqual({ state: 'SELF_TEST_PASS', checks: 600 });
});
