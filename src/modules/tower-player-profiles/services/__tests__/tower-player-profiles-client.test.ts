import type { DesktopApi } from '../../../../shared/types/desktop-api.js';
import { towerPlayerProfilesClient } from '../tower-player-profiles-client.js';

describe('towerPlayerProfilesClient', () => {
  it('只通过预加载白名单读取档案', async () => {
    const get = vi.fn(async () => null);
    window.desktopApi = { towerPlayerProfiles: { get } } as unknown as DesktopApi;
    const input = { mapHash: 'a'.repeat(64), category: 'hero' as const, towerId: 'hero-a' };

    await towerPlayerProfilesClient.get(input);

    expect(get).toHaveBeenCalledWith(input);
  });
});
