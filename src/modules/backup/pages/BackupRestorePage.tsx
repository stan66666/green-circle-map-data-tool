import { useEffect, useState } from 'react';
import { ModalLayer } from '@/shared/components/ModalLayer.js';
import { ReadingStatus } from '@/shared/components/ReadingStatus.js';
import { AlertTriangle, Archive, CheckCircle2, DatabaseBackup, HardDrive, RotateCcw, ShieldCheck, Trash2, X } from 'lucide-react';

import type { BackupIssue, BackupRecord } from '../types/backup.js';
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
  const [issues, setIssues] = useState<BackupIssue[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [restoreTarget, setRestoreTarget] = useState<BackupRecord | null>(null);
  const [restoring, setRestoring] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<BackupRecord | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const inventory = await backupClient.list();
      setBackups(inventory.backups);
      setIssues(inventory.issues);
    }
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

  async function deleteBackup() {
    if (!deleteTarget) return;
    setDeleting(true);
    setError(null);
    setSuccess(null);
    try {
      const deletedId = await backupClient.delete(deleteTarget.id);
      setBackups((current) => current.filter((backup) => backup.id !== deletedId));
      setSuccess(`已删除备份：${dateText(deleteTarget.createdAt)}`);
      setDeleteTarget(null);
    } catch (caughtError) {
      setError(caughtError instanceof Error ? caughtError.message : '删除备份失败');
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  }

  return (
    <section className="page backup-page">
      <header className="page-header">
        <div><p className="page-kicker">数据库与解析资料</p><h1>备份恢复</h1></div>
        <button className="button button-primary" type="button" disabled={creating || restoring || deleting} onClick={() => void createBackup()}><DatabaseBackup size={17} />{creating ? '正在备份' : '立即完整备份'}</button>
      </header>

      <section className="backup-safety-band">
        <ShieldCheck size={21} />
        <div><strong>完整保存数据仓库</strong><span>每个备份同时保存数据库、地图仓库副本和全部解析产物；恢复前还会自动创建当前状态的救援备份。</span></div>
      </section>
      {error && <div className="page-error" role="alert">{error}</div>}
      {success && <div className="notice notice-neutral backup-success"><CheckCircle2 size={17} />{success}</div>}

      {loading && <ReadingStatus />}
      <section className="table-section" aria-busy={loading}>
        <div className="section-heading"><div><h2>可恢复备份</h2><p>{backups.length} 份完整备份</p></div><Archive size={18} /></div>
        {backups.length ? <div className="backup-list">
          {backups.map((backup) => <article className="backup-row" key={backup.id}>
            <span className="backup-row-icon"><HardDrive size={19} /></span>
            <span className="backup-row-main"><strong>{dateText(backup.createdAt)}</strong><small>{backup.id}</small></span>
            <span><small>地图资料文件</small><strong>{backup.mapFileCount}</strong></span>
            <span><small>总大小</small><strong>{sizeText(backup.totalBytes)}</strong></span>
            <span className="backup-row-actions">
              <button className="button button-secondary" type="button" disabled={creating || restoring || deleting} onClick={() => setRestoreTarget(backup)}><RotateCcw size={15} />恢复</button>
              <button className="icon-button danger backup-delete-button" type="button" title="删除备份" aria-label={`删除备份：${dateText(backup.createdAt)}`} disabled={creating || restoring || deleting} onClick={() => setDeleteTarget(backup)}><Trash2 size={17} /></button>
            </span>
          </article>)}
        </div> : !loading && <div className="empty-state"><strong>还没有完整备份</strong><span>点击右上角按钮创建第一份备份。</span></div>}
      </section>

      {issues.length > 0 && <section className="backup-issues" aria-label="需要检查的备份残留">
        <div className="section-heading"><div><h2>需要检查</h2><p>{issues.length} 项备份残留未自动删除</p></div><AlertTriangle size={18} /></div>
        <div className="backup-list">
          {issues.map((issue) => <article className="backup-row backup-issue-row" key={issue.id}>
            <span className="backup-row-icon"><AlertTriangle size={19} /></span>
            <span className="backup-row-main"><strong>{issue.message}</strong><small>{issue.id}</small></span>
            <span><small>最后修改</small><strong>{dateText(issue.modifiedAt)}</strong></span>
            <span><small>占用空间</small><strong>{sizeText(issue.totalBytes)}</strong></span>
          </article>)}
        </div>
      </section>}

      {restoreTarget && <ModalLayer><section className="dialog-panel backup-restore-dialog" role="dialog" aria-modal="true" aria-label="确认恢复备份">
        <header className="dialog-header"><div className="dialog-title-row"><RotateCcw size={18} /><h2>恢复这份备份</h2></div><button className="icon-button" type="button" aria-label="关闭" disabled={restoring} onClick={() => setRestoreTarget(null)}><X size={18} /></button></header>
        <div className="backup-restore-copy"><strong>{dateText(restoreTarget.createdAt)}</strong><p>当前数据库会先自动备份，再恢复所选数据。恢复完成后软件会重新启动。</p></div>
        <footer className="dialog-actions"><button className="button button-secondary" type="button" disabled={restoring} onClick={() => setRestoreTarget(null)}>取消</button><button className="button button-primary" type="button" disabled={restoring} onClick={() => void restore()}>{restoring ? '正在校验并恢复' : '确认恢复并重启'}</button></footer>
      </section></ModalLayer>}

      {deleteTarget && <ModalLayer><section className="dialog-panel backup-restore-dialog" role="dialog" aria-modal="true" aria-label="确认删除备份">
        <header className="dialog-header"><div className="dialog-title-row"><Trash2 size={18} /><h2>删除这份备份</h2></div><button className="icon-button" type="button" aria-label="关闭" disabled={deleting} onClick={() => setDeleteTarget(null)}><X size={18} /></button></header>
        <div className="backup-restore-copy"><strong>{dateText(deleteTarget.createdAt)}</strong><p>这份备份中的数据库和地图解析资料将被永久删除，删除后无法恢复。</p></div>
        <footer className="dialog-actions"><button className="button button-secondary" type="button" disabled={deleting} onClick={() => setDeleteTarget(null)}>取消</button><button className="button button-danger" type="button" disabled={deleting} onClick={() => void deleteBackup()}>{deleting ? '正在删除' : '确认永久删除'}</button></footer>
      </section></ModalLayer>}
    </section>
  );
}
