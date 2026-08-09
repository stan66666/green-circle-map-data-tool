import { useEffect, useState } from 'react';
import { mapsClient } from '@/modules/maps/services/maps-client.js';
import type { MapRecord } from '@/modules/maps/types/map.js';
import { TowerManagementPage } from '@/shared/components/towers/TowerManagementPage.js';
import { towerPlayerProfilesClient } from '@/modules/tower-player-profiles/services/tower-player-profiles-client.js';
import { useGrowthTowersStore } from '../store/growth-towers-store.js';

export function GrowthTowersPage() {
  const [maps, setMaps] = useState<MapRecord[]>([]);
  const store = useGrowthTowersStore();
  useEffect(() => {
    void mapsClient.listData().then(async (records) => {
      setMaps(records);
      await store.load({ mapId: records[0]?.id, sortBy: 'updatedAt', sortDirection: 'desc' });
    });
    return store.reset;
  }, []);
  return <TowerManagementPage categoryLabel="成长塔" maps={maps} initialMapId={store.query.mapId} towers={store.towers.map((tower) => ({ ...tower, name: tower.towerName, type: tower.towerType, mapHash: maps.find((map) => map.id === tower.mapId)?.fileHash ?? '' }))} loading={store.loading} error={store.error} onLoad={async (query) => store.load(query as Parameters<typeof store.load>[0])} loadPlayerProfile={towerPlayerProfilesClient.get} />;
}
