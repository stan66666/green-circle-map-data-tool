import { createWindowOptions } from '../window-options.js';

describe('Electron 窗口安全配置', () => {
  it('隔离渲染进程并关闭 Node 集成', () => {
    const options = createWindowOptions('C:\\app\\preload.cjs');

    expect(options).toMatchObject({
      backgroundColor: '#161b19',
      frame: false,
    });
    expect(options.webPreferences).toMatchObject({
      backgroundThrottling: false,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      preload: 'C:\\app\\preload.cjs',
    });
  });
});
