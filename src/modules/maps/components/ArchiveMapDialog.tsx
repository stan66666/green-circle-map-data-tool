import { ArchiveX, LoaderCircle, X } from 'lucide-react';
import { ModalLayer } from '@/shared/components/ModalLayer.js';

import type { MapRecord } from '../types/map.js';

interface ArchiveMapDialogProps {
  mapRecord: MapRecord;
  saving: boolean;
  onClose: () => void;
  onConfirm: () => void;
}

export function ArchiveMapDialog({
  mapRecord,
  saving,
  onClose,
  onConfirm,
}: ArchiveMapDialogProps) {
  return (
    <ModalLayer>
      <section
        className="dialog-panel archive-map-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="archive-map-dialog-title"
      >
        <header className="dialog-header">
          <div className="dialog-title-row">
            <ArchiveX size={20} aria-hidden="true" />
            <h2 id="archive-map-dialog-title">从地图库移除地图</h2>
          </div>
          <button
            className="icon-button"
            onClick={onClose}
            type="button"
            aria-label="关闭"
            disabled={saving}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </header>

        <div className="archive-map-summary">
          <strong>{mapRecord.name}</strong>
          <span>{mapRecord.version || '未填写版本'}</span>
        </div>

        <div className="notice notice-warning archive-map-warning">
          <ArchiveX size={18} aria-hidden="true" />
          <div>
            <strong>这里只会移除地图库中的显示。</strong>
            <span>塔、技能、怪物和对比数据都会继续保留。</span>
            <span>地图仓库副本和已经解包的原始文件也不会删除。</span>
          </div>
        </div>

        <footer className="dialog-actions">
          <button
            className="button button-secondary"
            onClick={onClose}
            type="button"
            disabled={saving}
          >
            取消
          </button>
          <button
            className="button button-danger"
            onClick={onConfirm}
            type="button"
            disabled={saving}
          >
            {saving && <LoaderCircle className="spin" size={17} aria-hidden="true" />}
            确认移出
          </button>
        </footer>
      </section>
    </ModalLayer>
  );
}
