import path from 'node:path';

// Stable across upgrades; separate from releases that used a bundled baseline.
export const userProfileName = 'green-circle-map-manager-user-v1';

export function packagedUserProfile(appData: string): string {
  return path.join(appData, userProfileName);
}
