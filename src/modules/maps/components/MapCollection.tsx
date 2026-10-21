import type { MapRecord } from '../types/map.js';
import { formatMapModifiedAt } from '../utils/map-display.js';
import { CopyableValue } from '@/shared/components/CopyableValue.js';
import { useInterfaceSettingsStore } from '@/modules/settings/store/interface-settings-store.js';

export function MapCollection({ maps, changingMapId, onDelete, onRestore }: { maps: MapRecord[]; changingMapId: string | null; onDelete?: (map: MapRecord) => void; onRestore?: (map: MapRecord) => void }) {
  const theme = useInterfaceSettingsStore(s => s.theme);
  return <div className={theme === 'technology' ? 'tech-asset-registry' : 'fantasy-map-collection'}>
    {maps.map((map, index) => {
      const identity = <><small>{onRestore ? '旧版隐藏地图' : index === 0 && map.fileModifiedAt ? '最新地图' : '地图版本'}</small><h3>{map.name}</h3><strong>{map.version || '未填写'}</strong></>;
      const metadata = <>{onRestore && <span className="history-data-badge">解析数据已保留</span>}<span className="completeness-badge" data-copy-availability={map.repositoryFilePath ? 'saved' : 'missing'}>{map.repositoryFilePath ? '地图副本已保存' : '缺少地图副本'}</span><dl><div><dt>文件大小</dt><dd>{(map.fileSize / 1_024 / 1_024).toFixed(2)} MB</dd></div><div><dt>地图修改时间</dt><dd>{formatMapModifiedAt(map.fileModifiedAt)}</dd></div></dl></>;
      const sources = <details className="map-source-drawer"><summary>{theme === 'technology' ? '文件身份 / SHA-256' : '馆藏来源与文件身份'}</summary><dl><div><dt>文件路径</dt><dd><CopyableValue label="文件路径" value={map.filePath} /></dd></div><div><dt>SHA-256</dt><dd><CopyableValue label="SHA-256" value={map.fileHash} /></dd></div></dl></details>;
      const action = <>
        {onRestore && <button className="button button-secondary map-restore-button" type="button"
          aria-label={`恢复到地图库：${map.name}`} disabled={changingMapId !== null} onClick={() => onRestore(map)}>恢复</button>}
        {onDelete && <button className="button button-danger map-archive-button" type="button"
          aria-label={`删除地图：${map.name}`} title="删除该地图及其工具内数据"
          disabled={changingMapId !== null} onClick={() => onDelete(map)}>删除</button>}
      </>;
      return theme === 'technology'
        ? <article className="tech-asset-record" key={map.id}><header>{identity}</header><div className="asset-status-track">{metadata}</div><div className="asset-command-bay">{action}</div>{sources}</article>
        : <article className="fantasy-map-volume" key={map.id}><div className="map-volume-spine">地图馆藏</div><header>{identity}</header><div className="map-volume-description">{metadata}{sources}</div><footer>{action}</footer></article>;
    })}
  </div>;
}
