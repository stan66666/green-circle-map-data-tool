import path from 'node:path';
import { packagedUserProfile, userProfileName } from '../runtime-profile.js';

describe('packaged user profile', () => {
  it('isolates legacy bundled data and stays stable across release directories', () => {
    const appData = path.resolve('fixture-appdata');
    expect(packagedUserProfile(appData)).toBe(path.join(appData, userProfileName));
    expect(packagedUserProfile(appData)).not.toBe(path.join(appData, '无聊的小工具'));
    expect(packagedUserProfile(appData)).not.toBe(path.join(appData, 'green-circle-map-manager'));
  });
});
