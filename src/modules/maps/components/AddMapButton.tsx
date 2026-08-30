import { useState } from 'react';
import { FilePlus2, LoaderCircle } from 'lucide-react';

import { mapsClient } from '../services/maps-client.js';
import type { MapPreparation, MapRecord } from '../types/map.js';
import { AddMapDialog } from './AddMapDialog.js';

interface AddMapButtonProps {
  onAdded: (map: MapRecord) => Promise<void>;
}

export function AddMapButton({ onAdded }: AddMapButtonProps) {
  const [preparation, setPreparation] = useState<MapPreparation | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function chooseMap() {
    setChoosing(true);
    setError(null);
    try {
      const result = await mapsClient.chooseAndPrepare();
      if (!result) return;
      if (result.status === 'new-map') {
        const added = await mapsClient.confirm({
          pendingId: result.pendingId,
          mode: 'new-map',
          version: result.file.name,
        });
        await onAdded(added);
        return;
      }
      if (result.status === 'archived-duplicate') {
        if (!result.existingMap) {
          throw new Error('已移除地图记录不完整，请从历史列表恢复');
        }
        const restored = await mapsClient.restore(result.existingMap.id);
        await onAdded(restored);
        return;
      }
      setPreparation(result);
    } catch (caughtError) {
      setError(caughtError instanceof Error ? caughtError.message : String(caughtError));
    } finally {
      setChoosing(false);
    }
  }

  return (
    <>
      <div className="add-map-control">
        <button
          className="button button-primary add-map-button"
          onClick={() => void chooseMap()}
          type="button"
          disabled={choosing}
        >
          {choosing ? (
            <LoaderCircle className="spin" size={18} aria-hidden="true" />
          ) : (
            <FilePlus2 size={18} aria-hidden="true" />
          )}
          一键添加地图
        </button>
        {error && <span className="inline-error" role="alert">{error}</span>}
      </div>
      {preparation && (
        <AddMapDialog
          preparation={preparation}
          onClose={() => setPreparation(null)}
          onAdded={onAdded}
        />
      )}
    </>
  );
}
