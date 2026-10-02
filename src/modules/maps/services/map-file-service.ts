import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import {
  chmod,
  copyFile,
  mkdir,
  rename,
  rm,
  stat,
  utimes,
} from 'node:fs/promises';
import path from 'node:path';

import { receiveMap, finishReceipt, ensureRootReceipt, registrationRolledBack } from './coverage-ledger-service.js';

import type { MapFileInspection } from '../types/map.js';

const supportedExtensions = new Set(['.w3x', '.w3m']);

function assertMapId(mapId: string): void {
  if (!/^[a-zA-Z0-9-]+$/.test(mapId)) {
    throw new Error('地图记录 ID 不合法，无法操作数据目录');
  }
}

export class MapFileService {
  constructor(private readonly mapsDataRoot: string) {}

  async inspect(filePath: string): Promise<MapFileInspection> {
    const absolutePath = path.resolve(filePath);
    const extension = path.extname(absolutePath).toLowerCase();
    if (!supportedExtensions.has(extension)) {
      throw new Error('只支持 .w3x 或 .w3m 魔兽地图文件');
    }

    // Retain received bytes before registration creates (or rolls back) its map tree.
    const repositoryRelative = path.relative(path.resolve(this.mapsDataRoot), absolutePath);
    if (repositoryRelative.startsWith('..') || path.isAbsolute(repositoryRelative)) {
      await receiveMap(this.mapsDataRoot, 'pending', absolutePath, '');
    }

    const fileStats = await stat(absolutePath);
    if (!fileStats.isFile()) {
      throw new Error('选择的路径不是文件');
    }

    const hash = createHash('sha256');
    for await (const chunk of createReadStream(absolutePath)) {
      hash.update(chunk);
    }

    const fileName = path.basename(absolutePath);
    return {
      name: path.basename(absolutePath, extension),
      fileName,
      filePath: absolutePath,
      fileHash: hash.digest('hex'),
      fileSize: fileStats.size,
      fileModifiedAt: fileStats.mtime.toISOString(),
    };
  }

  async createDataDirectory(mapId: string): Promise<string> {
    assertMapId(mapId);

    const targetDirectory = path.join(this.mapsDataRoot, mapId);
    await mkdir(this.mapsDataRoot, { recursive: true });
    await mkdir(targetDirectory, { recursive: false });
    return targetDirectory;
  }

  async storeMapFile(
    mapId: string,
    expected: MapFileInspection,
  ): Promise<string> {
    assertMapId(mapId);
    const fileName = path.basename(expected.fileName);
    if (
      fileName !== expected.fileName ||
      !supportedExtensions.has(path.extname(fileName).toLowerCase())
    ) {
      throw new Error('地图文件名不合法，无法保存仓库副本');
    }

    const received = await receiveMap(this.mapsDataRoot, mapId, expected.filePath, expected.fileHash);
    const currentSource = await this.inspect(expected.filePath).catch(async (error) => {
      await finishReceipt(received, "read_failed", error); throw error;
    });
    if (
      currentSource.fileHash !== expected.fileHash ||
      currentSource.fileSize !== expected.fileSize
    ) {
      await finishReceipt(received, 'store_failed', 'source changed before storing');
      throw new Error('原地图在确认添加前已经变化，仓库副本哈希校验失败');
    }

    const sourceDirectory = path.join(this.mapsDataRoot, mapId, 'source');
    const targetPath = path.join(sourceDirectory, fileName);
    const stagingPath = path.join(
      sourceDirectory,
      `.importing-${process.pid}-${fileName}`,
    );
    await mkdir(sourceDirectory, { recursive: true });

    try {
      try {
        const existing = await this.inspect(targetPath);
        if (existing.fileHash !== expected.fileHash) {
          throw new Error('已有仓库副本与登记地图哈希不一致');
        }
        await chmod(targetPath, 0o444);
        await ensureRootReceipt(path.join(this.mapsDataRoot, mapId), targetPath, expected.fileHash);
        await finishReceipt(received, "stored");
        return targetPath;
      } catch (error) {
        if (
          error instanceof Error &&
          error.message === '已有仓库副本与登记地图哈希不一致'
        ) {
          throw error;
        }
      }

      await copyFile(expected.filePath, stagingPath);
      const sourceStats = await stat(expected.filePath);
      await utimes(stagingPath, sourceStats.atime, sourceStats.mtime);
      const copied = await this.inspect(stagingPath);
      if (
        copied.fileHash !== expected.fileHash ||
        copied.fileSize !== expected.fileSize
      ) {
        throw new Error('仓库副本哈希校验失败，地图未入库');
      }
      await rename(stagingPath, targetPath);
      await chmod(targetPath, 0o444);
      await ensureRootReceipt(path.join(this.mapsDataRoot, mapId), targetPath, expected.fileHash);
      await finishReceipt(received, "stored");
      return targetPath;
    } catch (error) {
      await finishReceipt(received, "store_failed", error);
      await rm(stagingPath, { force: true }).catch(() => undefined);
      throw error;
    }
  }

  async removeDataDirectory(mapId: string): Promise<void> {
    assertMapId(mapId);
    await registrationRolledBack(this.mapsDataRoot, mapId);
    await rm(path.join(this.mapsDataRoot, mapId), {
      recursive: true,
      force: true,
    });
  }
}
