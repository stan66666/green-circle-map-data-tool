import { describe, expect, it } from 'vitest';

import rendererConfig from '../../../vite.config.js';

describe('renderer build config', () => {
  it('uses relative asset paths so the Electron file page can load', () => {
    expect(rendererConfig.base).toBe('./');
  });
});
