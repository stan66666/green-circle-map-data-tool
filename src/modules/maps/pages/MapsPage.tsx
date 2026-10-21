import { ModuleHeader } from '@/shared/components/ThemePresentation.js';
import { MapCollection } from '../components/MapCollection.js';
import { useInterfaceSettingsStore } from '@/modules/settings/store/interface-settings-store.js';
import { useState } from 'react';
import { ArchiveX, ChevronDown, ChevronUp, History, RotateCcw } from 'lucide-react';

import { AddMapButton } from '../components/AddMapButton.js';
import { ArchiveMapDialog } from '../components/ArchiveMapDialog.js';
import { useMapsStore } from '../store/maps-store.js';
import type { MapRecord } from '../types/map.js';
import { formatMapModifiedAt } from '../utils/map-display.js';
import { CopyableValue } from '@/shared/components/CopyableValue.js';

function formatFileSize(bytes: number): string {
  return `${(bytes / 1_024 / 1_024).toFixed(2)} MB`;
}

export function MapsPage() {
  const theme = useInterfaceSettingsStore(s => s.theme);
  const [mapToArchive, setMapToArchive] = useState<MapRecord | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const maps = useMapsStore((state) => state.maps);
  const archivedMaps = useMapsStore((state) => state.archivedMaps);
  const loading = useMapsStore((state) => state.loading);
  const changingMapId = useMapsStore((state) => state.changingMapId);
  const error = useMapsStore((state) => state.error);
  const refresh = useMapsStore((state) => state.refresh);
  const acceptMap = useMapsStore((state) => state.acceptMap);
  const deleteMap = useMapsStore((state) => state.deleteMap);
  const restoreMap = useMapsStore((state) => state.restoreMap);

  async function confirmArchive() {
    if (!mapToArchive) return;
    try {
      await deleteMap(mapToArchive.id);
      setMapToArchive(null);
    } catch {
      // Store 已保留错误信息，确认框保持打开方便用户重试。
    }
  }

  async function handleAdded(map: MapRecord) {
    acceptMap(map);
    await refresh();
  }

  return (
    <section className="page maps-page">
      <ModuleHeader chapter="地图资产 / 馆藏版本" className="page-header">
        <div>
          <p className="page-kicker">版本与文件</p>
          <h1>地图管理</h1>
        </div>
        <AddMapButton onAdded={handleAdded} />
      </ModuleHeader>

      {error && <div className="page-error" role="alert">{error}</div>}

      <section className="table-section" aria-busy={loading}>
        <div className="section-heading table-heading">
          <div>
            <h2>地图库</h2>
            <p>{maps.length} 张显示中的地图</p>
          </div>
          <button
            className="button button-secondary archived-maps-toggle"
            type="button"
            onClick={() => setShowArchived((visible) => !visible)}
            aria-expanded={showArchived}
          >
            <History size={16} aria-hidden="true" />
            旧版隐藏地图（{archivedMaps.length}）
            {showArchived ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
          </button>
        </div>
        {maps.length && theme !== 'minimal' ? <MapCollection maps={maps} changingMapId={changingMapId} onDelete={setMapToArchive} /> : maps.length ? (
          <div className="table-scroll">
            <table className="maps-table maps-library-table">
              <thead>
                <tr>
                  <th>地图名称</th>
                  <th>操作</th>
                  <th>版本</th>
                  <th>文件路径</th>
                  <th>SHA-256</th>
                  <th>文件大小</th>
                  <th>地图修改时间</th>
                  <th>数据状态</th>
                </tr>
              </thead>
              <tbody>
                {maps.map((mapRecord, index) => (
                  <tr key={mapRecord.id}>
                    <td className="primary-cell">
                      <span className="map-record-name" title={mapRecord.name}>{mapRecord.name}</span>
                      {index === 0 && mapRecord.fileModifiedAt && <small>最新地图</small>}
                    </td>
                    <td className="map-row-actions">
                      <button
                        className="button button-secondary map-archive-button"
                        type="button"
                        aria-label={`删除地图：${mapRecord.name}`}
                        title="删除该地图及其工具内数据"
                        disabled={changingMapId !== null}
                        onClick={() => setMapToArchive(mapRecord)}
                      >
                        <ArchiveX size={16} aria-hidden="true" />
                        删除
                      </button>
                    </td>
                    <td className="version-cell" title={mapRecord.version}>{mapRecord.version || '未填写'}</td>
                    <td className="path-cell"><CopyableValue label="文件路径" value={mapRecord.filePath} /></td>
                    <td className="hash-cell"><CopyableValue label="SHA-256" value={mapRecord.fileHash} /></td>
                    <td>{formatFileSize(mapRecord.fileSize)}</td>
                    <td>{formatMapModifiedAt(mapRecord.fileModifiedAt)}</td>
                    <td>
                      <span className="completeness-badge" data-copy-availability={mapRecord.repositoryFilePath ? 'saved' : 'missing'}>
                        {mapRecord.repositoryFilePath ? '地图副本已保存' : '缺少地图副本'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="empty-state">
            <strong>暂无显示中的地图</strong>
            <span>数据库当前没有显示中的地图。</span>
          </div>
        )}
      </section>

      {showArchived && (
        <section className="table-section archived-map-section" aria-label="旧版隐藏地图">
          <div className="section-heading table-heading">
            <div>
              <h2>旧版隐藏地图</h2>
              <p>旧版移出仅隐藏了显示。可以恢复继续使用，或删除地图及其工具内数据。</p>
            </div>
          </div>
          {archivedMaps.length && theme !== 'minimal' ? <MapCollection maps={archivedMaps} changingMapId={changingMapId} onRestore={map => void restoreMap(map.id)} onDelete={setMapToArchive} /> : archivedMaps.length ? (
            <div className="table-scroll">
              <table className="maps-table archived-maps-table">
                <thead>
                  <tr>
                    <th>地图名称</th>
                    <th>版本</th>
                    <th>地图修改时间</th>
                    <th>数据状态</th>
                    <th>操作</th>
                  </tr>
                </thead>
                <tbody>
                  {archivedMaps.map((mapRecord) => (
                    <tr key={mapRecord.id}>
                      <td className="primary-cell">{mapRecord.name}</td>
                      <td>{mapRecord.version || '未填写'}</td>
                      <td>{formatMapModifiedAt(mapRecord.fileModifiedAt)}</td>
                      <td><span className="history-data-badge">解析数据已保留</span></td>
                      <td className="map-row-actions">
                        <button
                          className="button button-secondary map-restore-button"
                          type="button"
                          aria-label={`恢复到地图库：${mapRecord.name}`}
                          disabled={changingMapId !== null}
                          onClick={() => void restoreMap(mapRecord.id)}
                        >
                          <RotateCcw size={16} aria-hidden="true" />
                          恢复
                        </button>
                        <button className="button button-danger map-archive-button" type="button"
                          aria-label={`删除地图：${mapRecord.name}`} disabled={changingMapId !== null}
                          onClick={() => setMapToArchive(mapRecord)}>删除</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="empty-state compact-empty-state">
              <span>没有旧版隐藏的地图。</span>
            </div>
          )}
        </section>
      )}

      {mapToArchive && (
        <ArchiveMapDialog
          mapRecord={mapToArchive}
          saving={changingMapId === mapToArchive.id}
          onClose={() => setMapToArchive(null)}
          onConfirm={() => void confirmArchive()}
        />
      )}
    </section>
  );
}
