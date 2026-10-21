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
            <h2 id="archive-map-dialog-title">删除地图及其数据</h2>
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
            <strong>确认后将删除这张地图在工具中的数据。</strong>
            <span>包含地图仓库副本、解析资料、重建快照、该图战绩，以及涉及该图的对比结果。</span>
            <span>电脑上的原始地图、其他地图和你已创建的备份会保留。</span>
          </div>
        </div>

        <p>相关任务会先安全结束。删除后无法在“旧版隐藏地图”中恢复；如需保留副本，请先到备份页创建备份。</p>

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
            确认删除
          </button>
        </footer>
      </section>
    </ModalLayer>
  );
}
