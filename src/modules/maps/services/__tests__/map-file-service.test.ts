import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { MapFileService } from '../map-file-service.js';

describe('地图文件服务', () => {
  it('只读计算地图文件的名称、大小和 SHA-256', async () => {
    const tempDirectory = mkdtempSync(path.join(os.tmpdir(), 'green-circle-map-'));
    const mapPath = path.join(tempDirectory, '绿色循环圈外传_1.0.w3x');
    const contents = Buffer.from('warcraft-map-fixture');
    writeFileSync(mapPath, contents);
    const modifiedAt = new Date('2026-07-13T08:07:48.000Z');
    utimesSync(mapPath, modifiedAt, modifiedAt);
    const service = new MapFileService(path.join(tempDirectory, 'data'));

    const result = await service.inspect(mapPath);

    expect(result).toEqual({
      name: '绿色循环圈外传_1.0',
      fileName: '绿色循环圈外传_1.0.w3x',
      filePath: mapPath,
      fileHash: createHash('sha256').update(contents).digest('hex'),
      fileSize: contents.length,
      fileModifiedAt: modifiedAt.toISOString(),
    });
    rmSync(tempDirectory, { recursive: true, force: true });
  });

  it('拒绝非魔兽地图扩展名', async () => {
    const tempDirectory = mkdtempSync(path.join(os.tmpdir(), 'green-circle-map-'));
    const textPath = path.join(tempDirectory, '不是地图.txt');
    writeFileSync(textPath, 'test');
    const service = new MapFileService(path.join(tempDirectory, 'data'));

    await expect(service.inspect(textPath)).rejects.toThrow('只支持 .w3x 或 .w3m');
    rmSync(tempDirectory, { recursive: true, force: true });
  });

  it('为每个地图记录建立独立数据目录', async () => {
    const tempDirectory = mkdtempSync(path.join(os.tmpdir(), 'green-circle-map-'));
    const mapsRoot = path.join(tempDirectory, 'maps');
    const service = new MapFileService(mapsRoot);

    const result = await service.createDataDirectory('map-123');

    expect(result).toBe(path.join(mapsRoot, 'map-123'));
    rmSync(tempDirectory, { recursive: true, force: true });
  });

  it('把哈希一致的地图保存为仓库只读副本且不修改原文件', async () => {
    const tempDirectory = mkdtempSync(path.join(os.tmpdir(), 'green-circle-map-'));
    const sourcePath = path.join(tempDirectory, '绿色循环圈外传.w3x');
    const contents = Buffer.from('immutable-map-source');
    const modifiedAt = new Date('2026-07-13T08:07:48.000Z');
    writeFileSync(sourcePath, contents);
    utimesSync(sourcePath, modifiedAt, modifiedAt);
    const mapsRoot = path.join(tempDirectory, 'data');
    const service = new MapFileService(mapsRoot);
    await service.createDataDirectory('map-123');
    const inspection = await service.inspect(sourcePath);

    const storedPath = await service.storeMapFile('map-123', inspection);

    expect(storedPath).toBe(
      path.join(mapsRoot, 'map-123', 'source', '绿色循环圈外传.w3x'),
    );
    expect(readFileSync(storedPath)).toEqual(contents);
    expect(readFileSync(sourcePath)).toEqual(contents);
    expect(statSync(sourcePath).mtime.toISOString()).toBe(modifiedAt.toISOString());
    expect((statSync(storedPath).mode & 0o222)).toBe(0);
    expect((await service.inspect(storedPath)).fileHash).toBe(inspection.fileHash);
    rmSync(tempDirectory, { recursive: true, force: true });
  });

  it('副本哈希不一致时拒绝入库并清理临时文件', async () => {
    const tempDirectory = mkdtempSync(path.join(os.tmpdir(), 'green-circle-map-'));
    const sourcePath = path.join(tempDirectory, '绿色循环圈外传.w3x');
    writeFileSync(sourcePath, 'map-source');
    const mapsRoot = path.join(tempDirectory, 'data');
    const service = new MapFileService(mapsRoot);
    await service.createDataDirectory('map-123');
    const inspection = await service.inspect(sourcePath);

    await expect(
      service.storeMapFile('map-123', { ...inspection, fileHash: '0'.repeat(64) }),
    ).rejects.toThrow('仓库副本哈希');

    expect(
      existsSync(path.join(mapsRoot, 'map-123', 'source', '绿色循环圈外传.w3x')),
    ).toBe(false);
    rmSync(tempDirectory, { recursive: true, force: true });
  });
});
