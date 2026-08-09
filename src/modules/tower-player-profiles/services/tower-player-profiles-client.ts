import type {
  TowerPlayerProfile,
  TowerPlayerProfileRequest,
} from '../types/tower-player-profile.js';

export const towerPlayerProfilesClient = {
  get(input: TowerPlayerProfileRequest): Promise<TowerPlayerProfile | null> {
    return window.desktopApi.towerPlayerProfiles.get(input);
  },
};

