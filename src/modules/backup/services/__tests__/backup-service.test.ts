import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { rename, rm } from 'node:fs/promises';

import { BackupService } from '../backup-service.js';

const inventoryIo = vi.hoisted(() => ({
  beforeStat: undefined as ((file: string) => Promise<void>) | undefined,
  beforeLstat: undefined as ((file: string) => Promise<void>) | undefined,
}));

vi.mock('node:fs/promises', async importOriginal => {
  const actual = await importOriginal<typeof import('node:fs/promises')>();
  return {
    ...actual,
    stat: async (...args: Parameters<typeof actual.stat>) => {
      await inventoryIo.beforeStat?.(String(args[0]));
      return actual.stat(...args);
    },
    lstat: async (...args: Parameters<typeof actual.lstat>) => {
      await inventoryIo.beforeLstat?.(String(args[0]));
      return actual.lstat(...args);
    },
  };
});

afterEach(() => {
  inventoryIo.beforeStat = undefined;
  inventoryIo.beforeLstat = undefined;
});

function fixture(overrides: Partial<ConstructorParameters<typeof BackupService>[0]> = {}, rootOverride?: string) {
  const root = rootOverride ?? mkdtempSync(path.join(tmpdir(), 'green-circle-full-backup-'));
  const databasePath = path.join(root, 'database', 'green-circle.db');
  const mapsDirectory = path.join(root, 'maps');
  const backupsDirectory = path.join(root, 'backups');
  mkdirSync(path.dirname(databasePath), { recursive: true });
  mkdirSync(path.join(mapsDirectory, 'map-1', 'artifacts'), { recursive: true });
  writeFileSync(path.join(mapsDirectory, 'map-1', 'artifacts', 'manifest.json'), '{"version":"original"}', 'utf8');
  const database = new DatabaseSync(databasePath);
  database.exec('PRAGMA journal_mode = WAL; CREATE TABLE inventory (id TEXT PRIMARY KEY, value TEXT NOT NULL);');
  database.prepare('INSERT INTO inventory VALUES (?, ?)').run('tower-1', 'original');
  const service = new BackupService({
    database,
    databasePath,
    mapsDirectory,
    backupsDirectory,
    now: () => new Date('2026-07-19T03:00:00.000Z'),
    ...overrides,
  });
  return { root, database, databasePath, mapsDirectory, service };
}

describe('完整备份恢复服务', () => {
  it('扫描partial成员时目录已发布为正式备份，忽略过期项且下一次列出并校验正式备份', async () => {
    const value = fixture();
    try {
      const backup = await value.service.create();
      const final = path.join(value.root, 'backups', backup.id);
      const partial = path.join(value.root, 'backups', `.${backup.id}.partial`);
      const member = path.join(partial, 'maps/map-1/artifacts/manifest.json');
      await rename(final, partial);
      let published = false;
      inventoryIo.beforeStat = async file => {
        if (file !== member || published) return;
        published = true;
        await rename(partial, final);
      };

      const duringPublish = await value.service.list();
      expect(published).toBe(true);
      expect(duringPublish).toEqual({ backups: [], issues: [] });
      expect(existsSync(partial)).toBe(false);
      expect((await value.service.list()).backups).toEqual([backup]);
      expect(await value.service.verify(backup.id)).toEqual(backup);
    } finally {
      value.database.close();
      rmSync(value.root, { recursive: true, force: true });
    }
  });

  it.each(['incomplete', 'deleting', 'invalid'])('扫描%s问题目录的成员时整目录已移除，忽略过期项', async kind => {
    const value = fixture();
    try {
      const names = {
        incomplete: '.full-backup-2026-07-18T03-00-00-000Z.partial',
        deleting: '.full-backup-2026-07-18T03-00-00-000Z.deleting-test',
        invalid: 'full-backup-2026-07-18T03-00-00-000Z',
      };
      const directory = path.join(value.root, 'backups', names[kind as keyof typeof names]);
      const member = path.join(directory, 'maps/map-1/artifacts/value.json.gz');
      mkdirSync(path.dirname(member), { recursive: true });
      writeFileSync(member, 'retained payload');
      let removed = false;
      inventoryIo.beforeStat = async file => {
        if (file !== member || removed) return;
        removed = true;
        await rm(directory, { recursive: true });
      };

      expect(await value.service.list()).toEqual({ backups: [], issues: [] });
      expect(removed).toBe(true);
      expect(existsSync(directory)).toBe(false);
    } finally {
      value.database.close();
      rmSync(value.root, { recursive: true, force: true });
    }
  });

  it('扫描成员ENOENT但问题根仍存在时保留原错误，不静默隐藏残留', async () => {
    const value = fixture();
    try {
      const directory = path.join(value.root, 'backups', '.full-backup-2026-07-18T03-00-00-000Z.partial');
      const member = path.join(directory, 'maps/value.json.gz');
      mkdirSync(path.dirname(member), { recursive: true });
      writeFileSync(member, 'moving member');
      writeFileSync(path.join(directory, 'green-circle.db'), 'retained incomplete database');
      let removed = false;
      inventoryIo.beforeStat = async file => {
        if (file !== member || removed) return;
        removed = true;
        await rm(member);
      };

      await expect(value.service.list()).rejects.toMatchObject({ code: 'ENOENT', path: member });
      expect(existsSync(directory)).toBe(true);
      expect((await value.service.list()).issues).toEqual([
        expect.objectContaining({ id: path.basename(directory), kind: 'incomplete', totalBytes: 28 }),
      ]);
    } finally {
      value.database.close();
      rmSync(value.root, { recursive: true, force: true });
    }
  });

  it.each(['EACCES', 'EIO'])('扫描问题目录遇%s仍拒绝并保留目录', async code => {
    const value = fixture();
    try {
      const directory = path.join(value.root, 'backups', '.full-backup-2026-07-18T03-00-00-000Z.partial');
      const member = path.join(directory, 'value.json.gz');
      mkdirSync(directory, { recursive: true });
      writeFileSync(member, 'retained payload');
      const failure = Object.assign(new Error('inventory IO blocked'), { code, path: member });
      inventoryIo.beforeStat = async file => { if (file === member) throw failure; };

      await expect(value.service.list()).rejects.toBe(failure);
      expect(readFileSync(member, 'utf8')).toBe('retained payload');
    } finally {
      value.database.close();
      rmSync(value.root, { recursive: true, force: true });
    }
  });

  it('成员ENOENT后根复核遇权限错误时仍拒绝，不当作根已消失', async () => {
    const value = fixture();
    try {
      const directory = path.join(value.root, 'backups', '.full-backup-2026-07-18T03-00-00-000Z.partial');
      const member = path.join(directory, 'value.json.gz');
      mkdirSync(directory, { recursive: true });
      writeFileSync(member, 'retained payload');
      const missing = Object.assign(new Error('member disappeared'), { code: 'ENOENT', path: member });
      const blocked = Object.assign(new Error('root inspection blocked'), { code: 'EACCES', path: directory });
      inventoryIo.beforeStat = async file => { if (file === member) throw missing; };
      inventoryIo.beforeLstat = async file => { if (file === directory) throw blocked; };

      await expect(value.service.list()).rejects.toBe(blocked);
      expect(readFileSync(member, 'utf8')).toBe('retained payload');
    } finally {
      value.database.close();
      rmSync(value.root, { recursive: true, force: true });
    }
  });

  it.each([188, 205])('长路径和带引号的资料根（%i字符）可备份WAL提交、校验并完整恢复', async rootLength => {
    const temporary = mkdtempSync(path.join(tmpdir(), 'green-circle-long-backup-'));
    const prefix = path.join(temporary, "地图资料'归档");
    const profileRoot = path.join(prefix, 'x'.repeat(rootLength - prefix.length - path.sep.length));
    const value = fixture({}, profileRoot);
    let sourceClosed = false;
    try {
      value.database.exec('PRAGMA wal_autocheckpoint = 0;');
      const sourceHash = () => createHash('sha256').update(readFileSync(value.databasePath)).digest('hex');
      const beforeCommit = sourceHash();
      value.database.prepare('INSERT INTO inventory VALUES (?, ?)').run('wal-row', 'committed-in-wal');
      expect(sourceHash()).toBe(beforeCommit);
      expect(statSync(`${value.databasePath}-wal`).size).toBeGreaterThan(0);

      const backup = await value.service.create();
      const backedUpDatabase = path.join(profileRoot, 'backups', backup.id, 'green-circle.db');
      const partialDatabase = path.join(profileRoot, 'backups', `.${backup.id}.partial`, 'green-circle.db');
      expect(partialDatabase.length).toBeGreaterThan(250);
      if (rootLength === 188) expect(partialDatabase.length).toBe(258);
      else expect(backedUpDatabase.length).toBeGreaterThan(260);
      expect(await value.service.verify(backup.id)).toEqual(backup);
      const copy = new DatabaseSync(path.toNamespacedPath(backedUpDatabase), { readOnly: true });
      try {
        expect(copy.prepare('SELECT * FROM inventory ORDER BY id').all()).toEqual([
          { id: 'tower-1', value: 'original' }, { id: 'wal-row', value: 'committed-in-wal' },
        ]);
        expect(copy.prepare('PRAGMA integrity_check').get()).toEqual({ integrity_check: 'ok' });
      } finally { copy.close(); }
      value.database.prepare('INSERT INTO inventory VALUES (?, ?)').run('after-backup', 'later');
      writeFileSync(path.join(value.mapsDirectory, 'map-1/artifacts/manifest.json'), 'changed');
      const staged = await value.service.stageRestore(backup.id);
      expect(await value.service.verify(staged.rescueBackup.id)).toEqual(staged.rescueBackup);
      value.database.close(); sourceClosed = true;
      expect(await value.service.applyStagedRestore(staged)).toMatchObject({ restoredBackupId: backup.id, restartRequired: true });
      const restored = new DatabaseSync(value.databasePath, { readOnly: true });
      try {
        expect(restored.prepare('SELECT * FROM inventory ORDER BY id').all()).toEqual([
          { id: 'tower-1', value: 'original' }, { id: 'wal-row', value: 'committed-in-wal' },
        ]);
        expect(restored.prepare('PRAGMA integrity_check').get()).toEqual({ integrity_check: 'ok' });
      } finally { restored.close(); }
      expect(readFileSync(path.join(value.mapsDirectory, 'map-1/artifacts/manifest.json'), 'utf8')).toBe('{"version":"original"}');
      await value.service.delete(staged.rescueBackup.id);
      expect((await value.service.list()).backups.map(item => item.id)).toEqual([backup.id]);
      expect(existsSync(`${value.databasePath}-wal`)).toBe(false);
    } finally {
      if (!sourceClosed) value.database.close();
      rmSync(temporary, { recursive: true, force: true });
    }
  });

  it.each(['EPERM', 'EBUSY'])('地图目录持续 %s 时回退数据库且不删除仍在原处的地图', async code => {
    const value=fixture({restoreRename:async(from,to)=>{
      if(String(from).endsWith('maps'))throw Object.assign(new Error('locked'),{code});
      await rename(from,to);
    }});
    try {
      const backup=await value.service.create();
      value.database.prepare('INSERT INTO inventory VALUES (?, ?)').run('tower-2','before-restore');
      const staged=await value.service.stageRestore(backup.id);value.database.close();
      await expect(value.service.applyStagedRestore(staged)).rejects.toThrow('locked');
      const db=new DatabaseSync(value.databasePath,{readOnly:true});
      expect(db.prepare('SELECT COUNT(*) AS count FROM inventory').get()).toEqual({count:2});db.close();
      expect(readFileSync(path.join(value.mapsDirectory,'map-1/artifacts/manifest.json'),'utf8')).toBe('{"version":"original"}');
      expect(existsSync(staged.stageDirectory)).toBe(true);
    }finally{rmSync(value.root,{recursive:true,force:true});}
  });
  it('暂存地图安装失败时分别回退数据库和已移走的地图',async()=>{
    const value=fixture({restoreRename:async(from,to)=>{
      if(String(from).includes('.restore-')&&String(from).endsWith('maps'))throw Object.assign(new Error('install blocked'),{code:'EIO'});
      await rename(from,to);
    }});
    try{
      const backup=await value.service.create();value.database.prepare('INSERT INTO inventory VALUES (?, ?)').run('tower-2','before-restore');
      writeFileSync(path.join(value.mapsDirectory,'map-1/artifacts/manifest.json'),'before-restore');
      const staged=await value.service.stageRestore(backup.id);value.database.close();
      await expect(value.service.applyStagedRestore(staged)).rejects.toThrow('install blocked');
      const db=new DatabaseSync(value.databasePath,{readOnly:true});expect(db.prepare('SELECT COUNT(*) AS count FROM inventory').get()).toEqual({count:2});db.close();
      expect(readFileSync(path.join(value.mapsDirectory,'map-1/artifacts/manifest.json'),'utf8')).toBe('before-restore');
    }finally{rmSync(value.root,{recursive:true,force:true});}
  });
  it('恢复已校验后清理旧资料失败时保留新数据与恢复凭据',async()=>{
    const value=fixture({restoreRemove:async(target,options)=>{
      if(String(target).endsWith('maps.before-restore'))throw Object.assign(new Error('cleanup blocked'),{code:'EPERM'});
      await rm(target,options);
    }});
    try{
      const backup=await value.service.create();writeFileSync(path.join(value.mapsDirectory,'map-1/artifacts/manifest.json'),'changed');
      const staged=await value.service.stageRestore(backup.id);value.database.close();
      expect(await value.service.applyStagedRestore(staged)).toMatchObject({restoredBackupId:backup.id});
      expect(readFileSync(path.join(value.mapsDirectory,'map-1/artifacts/manifest.json'),'utf8')).toBe('{"version":"original"}');
      expect(existsSync(`${value.mapsDirectory}.before-restore`)).toBe(true);
    }finally{rmSync(value.root,{recursive:true,force:true});}
  });
  it('独立保存数据库和解析资料，并可在修改后完整恢复', async () => {
    const value = fixture();
    const backup = await value.service.create();
    expect(await value.service.verify(backup.id)).toEqual(backup);
    expect(backup.mapFileCount).toBe(1);

    value.database.prepare('INSERT INTO inventory VALUES (?, ?)').run('tower-2', 'new');
    writeFileSync(path.join(value.mapsDirectory, 'map-1', 'artifacts', 'manifest.json'), '{"version":"changed"}', 'utf8');

    const staged = await value.service.stageRestore(backup.id);
    expect(staged.rescueBackup.id).not.toBe(backup.id);
    value.database.close();
    const result = await value.service.applyStagedRestore(staged);

    expect(result).toMatchObject({ restoredBackupId: backup.id, restartRequired: true });
    expect(existsSync(`${value.databasePath}-wal`)).toBe(false);
    const restored = new DatabaseSync(value.databasePath, { readOnly: true });
    expect(restored.prepare('SELECT * FROM inventory ORDER BY id').all()).toEqual([{ id: 'tower-1', value: 'original' }]);
    restored.close();
    expect(readFileSync(path.join(value.mapsDirectory, 'map-1', 'artifacts', 'manifest.json'), 'utf8')).toBe('{"version":"original"}');
    expect((await value.service.list()).backups).toHaveLength(2);
    rmSync(value.root, { recursive: true, force: true });
  });

  it('备份文件被修改后拒绝进入恢复流程', async () => {
    const value = fixture();
    const backup = await value.service.create();
    const backupArtifact = path.join(value.root, 'backups', backup.id, 'maps', 'map-1', 'artifacts', 'manifest.json');
    writeFileSync(backupArtifact, 'tampered', 'utf8');

    await expect(value.service.verify(backup.id)).rejects.toThrow('备份地图资料校验失败');
    await expect(value.service.stageRestore(backup.id)).rejects.toThrow('备份地图资料校验失败');
    value.database.close();
    rmSync(value.root, { recursive: true, force: true });
  });

  it('只删除经过编号校验且真实存在的备份目录', async () => {
    const value = fixture();
    const backup = await value.service.create();
    const backupDirectory = path.join(value.root, 'backups', backup.id);
    const readOnlyArtifact = path.join(backupDirectory, 'maps', 'map-1', 'artifacts', 'manifest.json');
    chmodSync(readOnlyArtifact, 0o444);

    expect(await value.service.delete(backup.id)).toBe(backup.id);
    expect(existsSync(backupDirectory)).toBe(false);
    expect((await value.service.list()).backups).toEqual([]);
    await expect(value.service.delete('../database')).rejects.toThrow('备份编号无效');
    expect(existsSync(value.databasePath)).toBe(true);

    value.database.close();
    rmSync(value.root, { recursive: true, force: true });
  });

  it('把未完成和损坏备份列为需要检查，不再静默隐藏', async () => {
    const value = fixture();
    const partial = path.join(value.root, 'backups', '.full-backup-2026-07-18T03-00-00-000Z.partial');
    const invalid = path.join(value.root, 'backups', 'full-backup-2026-07-17T03-00-00-000Z');
    const deleting = path.join(value.root, 'backups', '.full-backup-2026-07-16T03-00-00-000Z.deleting-test');
    mkdirSync(partial, { recursive: true });
    mkdirSync(invalid, { recursive: true });
    mkdirSync(deleting, { recursive: true });
    writeFileSync(path.join(partial, 'green-circle.db'), 'partial', 'utf8');
    writeFileSync(path.join(invalid, 'manifest.json'), '{}', 'utf8');
    writeFileSync(path.join(deleting, 'green-circle.db'), 'deleting retained', 'utf8');

    const inventory = await value.service.list();
    expect(inventory.backups).toEqual([]);
    expect(inventory.issues.map((issue) => issue.kind).sort()).toEqual(['deleting', 'incomplete', 'invalid']);
    expect(inventory.issues.every((issue) => issue.totalBytes > 0)).toBe(true);

    value.database.close();
    rmSync(value.root, { recursive: true, force: true });
  });
});
