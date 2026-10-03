import { useState } from 'react';
import { ModalLayer } from '@/shared/components/ModalLayer.js';
import {
  AlertCircle,
  ArchiveRestore,
  CopyCheck,
  FilePlus2,
  LoaderCircle,
  X,
} from 'lucide-react';

import { mapsClient } from '../services/maps-client.js';
import type { MapPreparation, MapRecord } from '../types/map.js';
import { formatMapModifiedAt } from '../utils/map-display.js';

interface AddMapDialogProps {
  preparation: MapPreparation;
  onClose: () => void;
  onAdded: (map: MapRecord) => Promise<void>;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1_024 * 1_024) {
    return `${(bytes / 1_024).toFixed(1)} KB`;
  }
  return `${(bytes / 1_024 / 1_024).toFixed(2)} MB`;
}

export function AddMapDialog({ preparation, onClose, onAdded }: AddMapDialogProps) {
  const [version, setVersion] = useState(preparation.file.name);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const heading =
    preparation.status === 'duplicate'
      ? '地图已存在'
      : preparation.status === 'archived-duplicate'
        ? '地图数据已保留'
      : preparation.status === 'needs-choice'
        ? '发现同名地图'
        : '添加新地图';

  async function confirm(mode: 'new-map' | 'new-version') {
    setSaving(true);
    setError(null);
    try {
      const added = await mapsClient.confirm({
        pendingId: preparation.pendingId,
        mode,
        version,
      });
      await onAdded(added);
      onClose();
    } catch (caughtError) {
      setError(caughtError instanceof Error ? caughtError.message : String(caughtError));
      setSaving(false);
    }
  }

  async function restore() {
    if (!preparation.existingMap) return;
    setSaving(true);
    setError(null);
    try {
      const restored = await mapsClient.restore(preparation.existingMap.id);
      await onAdded(restored);
      onClose();
    } catch (caughtError) {
      setError(caughtError instanceof Error ? caughtError.message : String(caughtError));
      setSaving(false);
    }
  }

  return (
    <ModalLayer>
      <section
        className="dialog-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="add-map-dialog-title"
      >
        <header className="dialog-header">
          <div className="dialog-title-row">
            {preparation.status === 'duplicate' ? (
              <CopyCheck size={20} aria-hidden="true" />
            ) : preparation.status === 'archived-duplicate' ? (
              <ArchiveRestore size={20} aria-hidden="true" />
            ) : (
              <FilePlus2 size={20} aria-hidden="true" />
            )}
            <h2 id="add-map-dialog-title">{heading}</h2>
          </div>
          <button className="icon-button" onClick={onClose} type="button" aria-label="关闭">
            <X size={18} aria-hidden="true" />
          </button>
        </header>

        <dl className="file-summary">
          <div>
            <dt>文件</dt>
            <dd>{preparation.file.fileName}</dd>
          </div>
          <div>
            <dt>大小</dt>
            <dd>{formatFileSize(preparation.file.fileSize)}</dd>
          </div>
          <div>
            <dt>地图修改时间</dt>
            <dd>{formatMapModifiedAt(preparation.file.fileModifiedAt)}</dd>
          </div>
          <div>
            <dt>SHA-256</dt>
            <dd className="hash-value" title={preparation.file.fileHash}>
              {preparation.file.fileHash}
            </dd>
          </div>
        </dl>

        {preparation.status === 'duplicate' ? (
          <div className="notice notice-neutral">
            <CopyCheck size={18} aria-hidden="true" />
            <span>数据库中已有相同文件哈希的地图。</span>
          </div>
        ) : preparation.status === 'archived-duplicate' ? (
          <div className="notice notice-neutral archived-duplicate-notice">
            <ArchiveRestore size={18} aria-hidden="true" />
            <div>
              <strong>这张地图以前已经解析过。</strong>
              <span>解析数据仍然完整保留。</span>
              <span>恢复后会重新显示在地图库中，不会重复解析或创建新版本。</span>
            </div>
          </div>
        ) : (
          <label className="field-label">
            <span>地图版本</span>
            <small>解析完成后会自动读取地图内版本号</small>
            <input
              aria-label="地图版本"
              value={version}
              onChange={(event) => setVersion(event.target.value)}
              disabled={saving}
            />
          </label>
        )}

        {preparation.status === 'needs-choice' && (
          <div className="notice notice-warning">
            <AlertCircle size={18} aria-hidden="true" />
            <span>已有同名地图：{preparation.existingSeriesName}</span>
          </div>
        )}

        {error && (
          <div className="notice notice-error" role="alert">
            <AlertCircle size={18} aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        <footer className="dialog-actions">
          <button className="button button-secondary" onClick={onClose} type="button">
            取消
          </button>
          {preparation.status === 'new-map' && (
            <button
              className="button button-primary"
              onClick={() => void confirm('new-map')}
              type="button"
              disabled={saving}
            >
              {saving && <LoaderCircle className="spin" size={17} aria-hidden="true" />}
              添加为新地图
            </button>
          )}
          {preparation.status === 'needs-choice' && (
            <>
              <button
                className="button button-secondary"
                onClick={() => void confirm('new-map')}
                type="button"
                disabled={saving}
              >
                添加为新地图
              </button>
              <button
                className="button button-primary"
                onClick={() => void confirm('new-version')}
                type="button"
                disabled={saving}
              >
                {saving && <LoaderCircle className="spin" size={17} aria-hidden="true" />}
                作为旧地图的新版本
              </button>
            </>
          )}
          {preparation.status === 'duplicate' && (
            <button className="button button-primary" onClick={onClose} type="button">
              知道了
            </button>
          )}
          {preparation.status === 'archived-duplicate' && (
            <button
              className="button button-primary"
              onClick={() => void restore()}
              type="button"
              disabled={saving}
            >
              {saving && <LoaderCircle className="spin" size={17} aria-hidden="true" />}
              恢复到地图库
            </button>
          )}
        </footer>
      </section>
    </ModalLayer>
  );
}
