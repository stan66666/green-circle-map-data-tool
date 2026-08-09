import { captureAppScreenshot } from '../app-screenshot.js';

describe('screenshot composition', () => {
  it('accepts a dark interface when the pixels still contain visual variation', async () => {
    const writeFile = vi.fn(async () => undefined);
    const result = await captureAppScreenshot(
      {
        hide: vi.fn(),
        isVisible: () => true,
        show: vi.fn(),
        webContents: {
          executeJavaScript: vi.fn(async () => true),
          invalidate: vi.fn(),
          capturePage: vi.fn(async () => ({
            isEmpty: () => false,
            getSize: () => ({ width: 1280, height: 820 }),
            toPNG: () => Buffer.alloc(40_000, 1),
            toBitmap: () => {
              const bitmap = Buffer.alloc(128, 0);
              for (let offset = 64; offset < bitmap.length; offset += 4) {
                bitmap.writeUInt32LE(0xff242824, offset);
              }
              return bitmap;
            },
          })),
        },
      },
      {
        route: 'maps',
        outputPath: 'C:\\project\\maps.png',
        waitText: '地图管理',
        timeoutMs: 500,
        openFirstTowerProfile: false,
      },
      {
        mkdir: vi.fn(async () => undefined),
        writeFile,
        wait: async () => undefined,
      },
    );

    expect(result).toEqual({ width: 1280, height: 820, bytes: 40_000 });
    expect(writeFile).toHaveBeenCalledOnce();
  });
});
