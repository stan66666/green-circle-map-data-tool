import { mkdtemp, readFile, writeFile, rm, copyFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';
import os from 'node:os';
import { BeastmasterLockService } from '../beastmaster-lock-service.js';
import { sha256 } from '../jass-patch.js';
import { privateEnvironmentInputs } from '../../../../test/private-environment-inputs.js';
const runFile = promisify(execFile);
const { nativeDirectory, gameDirectory, mapPath } = privateEnvironmentInputs();
if (process.env.GREEN_CIRCLE_PRIVATE_ENVIRONMENT_ALLOW_CONTROLLER !== '1') throw new Error('Use explicit test:private:environment runner');
const original = { enabled: false, selectedSkillId: 'A0SO' };

describe('实际构建的原生组件', () => {
  it('运行 x86 控制进程的范围/心跳/恢复检查，校验所有产物哈希', async () => {
    const manifest = JSON.parse(await readFile(path.join(nativeDirectory, 'build.json'), 'utf8'));
    for (const [file, hash] of [['beastmaster-controller.exe', manifest.controllerSha256], ['beastmaster-bridge.dll', manifest.bridgeSha256], ['payload.bin', manifest.payloads['payload.bin']], ['payload-current.bin', manifest.payloads['payload-current.bin']], ['payload-platform.bin', manifest.payloads['payload-platform.bin']], ['profiles.json', manifest.profilesSha256]]) {
      expect(sha256(await readFile(path.join(nativeDirectory, file)))).toBe(hash);
    }
    const result = await runFile(path.join(nativeDirectory, 'beastmaster-controller.exe'), ['--self-test'], { windowsHide: true });
    expect(JSON.parse(result.stdout)).toEqual({ state: 'SELF_TEST_PASS', checks: 600 });
  });
  it('错误 Warcraft / Game.dll / 地图文件在注入前拒绝', async () => {
    const directory = await mkdtemp(path.join(os.tmpdir(), 'bmsl-invalid-'));
    try {
      await copyFile(path.join(gameDirectory, 'War3.exe'), path.join(directory, 'War3.exe'));
      await copyFile(path.join(gameDirectory, 'Storm.dll'), path.join(directory, 'Storm.dll'));
      await writeFile(path.join(directory, 'Game.dll'), 'wrong');
      await expect(runFile(path.join(nativeDirectory, 'beastmaster-controller.exe'), [directory, mapPath, '1', String(process.pid), 'a'.repeat(64)], { windowsHide: true }))
        .rejects.toMatchObject({ code: 3, stdout: expect.stringContaining('VERSION_MISMATCH') });
      await copyFile(path.join(gameDirectory, 'Game.dll'), path.join(directory, 'Game.dll'));
      await writeFile(path.join(directory, 'War3.exe'), 'wrong');
      await expect(runFile(path.join(nativeDirectory, 'beastmaster-controller.exe'), [directory, mapPath, '1', String(process.pid), 'a'.repeat(64)], { windowsHide: true }))
        .rejects.toMatchObject({ code: 3, stdout: expect.stringContaining('VERSION_MISMATCH') });
      const service = new BeastmasterLockService({ runtimeRoot: directory, nativeDirectory, programVersion: '1.0.25', mapPath, gameDirectory: directory, log: () => {} });
      await service.initialize(); expect(service.getState().supported).toBe(false); expect(service.getState().enabled).toBe(false);
      await expect(service.updateConfiguration({ ...original, enabled: true })).rejects.toMatchObject({ code: 'UNSUPPORTED_RUNTIME' });
      await service.dispose();
      await copyFile(path.join(gameDirectory, 'War3.exe'), path.join(directory, 'War3.exe'));
      await writeFile(path.join(directory, 'wrong-map.bin'), 'wrong');
      await expect(runFile(path.join(nativeDirectory, 'beastmaster-controller.exe'), [directory, path.join(directory, 'wrong-map.bin'), '1', String(process.pid), 'a'.repeat(64)], { windowsHide: true }))
        .rejects.toMatchObject({ code: 3, stdout: expect.stringContaining('VERSION_MISMATCH') });
    } finally { await rm(directory, { recursive: true, force: true }); }
  });
  it('原生载荷损坏时拒绝启用，不执行控制进程', async () => {
    const directory = await mkdtemp(path.join(os.tmpdir(), 'bmsl-payload-'));
    const log = vi.fn();
    for (const file of ['beastmaster-controller.exe', 'beastmaster-bridge.dll', 'payload.bin', 'payload-current.bin', 'payload-platform.bin', 'profiles.json', 'build.json']) {
      await copyFile(path.join(nativeDirectory, file), path.join(directory, file));
    }
    await writeFile(path.join(directory, 'payload.bin'), 'invalid');
    const service = new BeastmasterLockService({ runtimeRoot: directory, nativeDirectory: directory, programVersion: '1.0.25', mapPath, gameDirectory, log });
    try {
      await service.initialize(); expect(service.getState().supported).toBe(false);
      await expect(service.updateConfiguration({ ...original, enabled: true })).rejects.toMatchObject({ code: 'UNSUPPORTED_RUNTIME' });
      expect(log.mock.calls.some(([event]) => event.event === 'profile-validation')).toBe(true);
      expect(log.mock.calls.some(([event]) => event.event === 'runtime-status')).toBe(false);
    } finally { await service.dispose(); await rm(directory, { recursive: true, force: true }); }
  });
  it('本机真实版本可配置 ON/OFF，持久化后恢复，停止自己的控制进程', async () => {
    const probe = await runFile(path.join(nativeDirectory, 'beastmaster-controller.exe'), ['--probe', gameDirectory], { windowsHide: true });
    // This test never attaches to a game. If a live game appears, the backend must refuse changes.
    const directory = await mkdtemp(path.join(os.tmpdir(), 'bmsl-service-'));
    const log = vi.fn();
    const options = { runtimeRoot: directory, nativeDirectory, programVersion: '1.0.25', mapPath, gameDirectory, log };
    const service = new BeastmasterLockService(options);
    try {
      await service.initialize(); expect(service.getState().supported).toBe(true);
      if (JSON.parse(probe.stdout).pid) {
        await expect(service.updateConfiguration({ ...original, enabled: true })).rejects.toMatchObject({ code: 'GAME_CONFIGURATION_LOCKED' });
      } else {
        const first = service.getState().configHash;
        expect((await service.updateConfiguration({ ...original, enabled: true })).enabled).toBe(true);
        expect(service.getState().configHash).not.toBe(first);
        expect((await service.updateConfiguration(original)).configHash).toBe(first);
        expect(JSON.parse(await readFile(path.join(directory, 'config/beastmaster-skill-lock.json'), 'utf8'))).toEqual(original);
        await service.dispose();
        const restarted = new BeastmasterLockService(options);
        try { await restarted.initialize(); expect(restarted.getState().enabled).toBe(false); expect(restarted.getState().configHash).toBe(first); }
        finally { await restarted.dispose(); }
      }
    } finally { await service.dispose(); await rm(directory, { recursive: true, force: true }); }
    expect(log.mock.calls.some(([event]) => event.event === 'controller-exit')).toBe(true);
  }, 15000);
});
