import { useEffect, useState } from 'react';
import { Archive, CheckCircle2, DatabaseBackup, HardDrive, RotateCcw, ShieldCheck, X } from 'lucide-react';

import type { BackupRecord } from '../types/backup.js';
import { backupClient } from '../services/backup-client.js';

function sizeText(bytes: number): string {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function dateText(value: string): string {
  return new Intl.DateTimeFormat('zh-CN', { dateStyle: 'medium', timeStyle: 'medium' }).format(new Date(value));
}

export function BackupRestorePage() {
  const [backups, setBackups] = useState<BackupRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [restoreTarget, setRestoreTarget] = useState<BackupRecord | null>(null);
  const [restoring, setRestoring] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  async function load() {
    setLoading(true);
    setError(null);
    try { setBackups(await backupClient.list()); }
    catch (caughtError) { setError(caughtError instanceof Error ? caughtError.message : '读取备份失败'); }
    finally { setLoading(false); }
  }

  useEffect(() => { void load(); }, []);

  async function createBackup() {
    setCreating(true);
    setError(null);
    setSuccess(null);
    try {
      const backup = await backupClient.create();
      setBackups((current) => [backup, ...current]);
      setSuccess(`备份完成：${dateText(backup.createdAt)}`);
    } catch (caughtError) {
      setError(caughtError instanceof Error ? caughtError.message : '创建备份失败');
    } finally {
      setCreating(false);
    }
  }

  async function restore() {
    if (!restoreTarget) return;
    setRestoring(true);
    setError(null);
    try {
      await backupClient.restore(restoreTarget.id);
      setSuccess('恢复完成，程序正在重新启动。');
    } catch (caughtError) {
      setError(caughtError instanceof Error ? caughtError.message : '恢复失败');
      setRestoring(false);
    }
  }

  return (
    <section className="page backup-page">
      <header className="page-header">
        <div><p className="page-kicker">数据库与解析资料</p><h1>备份恢复</h1></div>
        <button className="button button-primary" type="button" disabled={creating || restoring} onClick={() => void createBackup()}><DatabaseBackup size={17} />{creating ? '正在备份' : '立即完整备份'}</button>
      </header>

      <section className="backup-safety-band">
        <ShieldCheck size={21} />
        <div><strong>完整保存数据仓库</strong><span>每个备份同时保存数据库、地图仓库副本和全部解析产物；恢复前还会自动创建当前状态的救援备份。</span></div>
      </section>
      {error && <div className="page-error" role="alert">{error}</div>}
      {success && <div className="notice notice-neutral backup-success"><CheckCircle2 size={17} />{success}</div>}

      <section className="table-section" aria-busy={loading}>
        <div className="section-heading"><div><h2>可恢复备份</h2><p>{backups.length} 份完整备份</p></div><Archive size={18} /></div>
        {backups.length ? <div className="backup-list">
          {backups.map((backup) => <article className="backup-row" key={backup.id}>
            <span className="backup-row-icon"><HardDrive size={19} /></span>
            <span className="backup-row-main"><strong>{dateText(backup.createdAt)}</strong><small>{backup.id}</small></span>
            <span><small>地图资料文件</small><strong>{backup.mapFileCount}</strong></span>
            <span><small>总大小</small><strong>{sizeText(backup.totalBytes)}</strong></span>
            <button className="button button-secondary" type="button" disabled={restoring} onClick={() => setRestoreTarget(backup)}><RotateCcw size={15} />恢复</button>
          </article>)}
        </div> : !loading && <div className="empty-state"><strong>还没有完整备份</strong><span>点击右上角按钮创建第一份备份。</span></div>}
      </section>

      {restoreTarget && <div className="dialog-backdrop" role="presentation"><section className="dialog-panel backup-restore-dialog" role="dialog" aria-modal="true" aria-label="确认恢复备份">
        <header className="dialog-header"><div className="dialog-title-row"><RotateCcw size={18} /><h2>恢复这份备份</h2></div><button className="icon-button" type="button" aria-label="关闭" disabled={restoring} onClick={() => setRestoreTarget(null)}><X size={18} /></button></header>
        <div className="backup-restore-copy"><strong>{dateText(restoreTarget.createdAt)}</strong><p>当前数据库会先自动备份，再恢复所选数据。恢复完成后软件会重新启动。</p></div>
        <footer className="dialog-actions"><button className="button button-secondary" type="button" disabled={restoring} onClick={() => setRestoreTarget(null)}>取消</button><button className="button button-primary" type="button" disabled={restoring} onClick={() => void restore()}>{restoring ? '正在校验并恢复' : '确认恢复并重启'}</button></footer>
      </section></div>}
    </section>
  );
}
