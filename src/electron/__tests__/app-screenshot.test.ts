import path from 'node:path';

import {
  captureAppScreenshot,
  parseScreenshotRequest,
} from '../app-screenshot.js';

describe('Electron 应用内截图', () => {
  it('未明确请求截图时保持普通启动', () => {
    expect(parseScreenshotRequest(['electron.exe', '.'], 'C:\\project')).toBeNull();
  });

  it('解析页面、输出路径和等待标题', () => {
    expect(
      parseScreenshotRequest(
        [
          'electron.exe',
          '.',
          '--capture-screenshot',
          '--capture-route=comparison',
          '--capture-output=docs/screenshots/app/comparison.png',
          '--capture-wait-text=地图数据对比',
        ],
        'C:\\project',
      ),
    ).toEqual({
      route: 'comparison',
      outputPath: path.resolve('C:\\project', 'docs/screenshots/app/comparison.png'),
      waitText: '地图数据对比',
      timeoutMs: 15_000,
      openFirstTowerProfile: false,
    });
  });

  it('允许在正式窗口最小尺寸范围内指定截图大小', () => {
    expect(
      parseScreenshotRequest(
        [
          'electron.exe',
          '.',
          '--capture-screenshot',
          '--capture-width=960',
          '--capture-height=640',
        ],
        'C:\\project',
      ),
    ).toMatchObject({ width: 960, height: 640 });

    expect(() =>
      parseScreenshotRequest(
        ['electron.exe', '.', '--capture-screenshot', '--capture-width=959'],
        'C:\\project',
      ),
    ).toThrow('截图尺寸无效');
  });

  it('只允许塔管理页面打开首个塔档案', () => {
    expect(
      parseScreenshotRequest(
        [
          'electron.exe',
          '.',
          '--capture-screenshot',
          '--capture-route=growth-towers',
          '--capture-open-first-tower-profile',
        ],
        'C:\\project',
      )?.openFirstTowerProfile,
    ).toBe(true);
    expect(() =>
      parseScreenshotRequest(
        [
          'electron.exe',
          '.',
          '--capture-screenshot',
          '--capture-route=home',
          '--capture-open-first-tower-profile',
        ],
        'C:\\project',
      ),
    ).toThrow('只有塔管理页面可以打开首个塔档案截图');
  });

  it('只允许数据对比页面自动执行对比截图', () => {
    expect(
      parseScreenshotRequest(
        [
          'electron.exe',
          '.',
          '--capture-screenshot',
          '--capture-route=comparison',
          '--capture-run-comparison',
        ],
        'C:\\project',
      ),
    ).toMatchObject({ route: 'comparison', runComparison: true, timeoutMs: 45_000 });
    expect(() =>
      parseScreenshotRequest(
        [
          'electron.exe',
          '.',
          '--capture-screenshot',
          '--capture-route=home',
          '--capture-run-comparison',
        ],
        'C:\\project',
      ),
    ).toThrow('只有数据对比页面可以自动执行对比截图');
  });

  it('只允许首页自动开始小游戏截图', () => {
    expect(
      parseScreenshotRequest(
        [
          'electron.exe',
          '.',
          '--capture-screenshot',
          '--capture-route=home',
          '--capture-start-home-game',
        ],
        'C:\\project',
      ),
    ).toMatchObject({ route: 'home', runHomeGame: true });
    expect(() =>
      parseScreenshotRequest(
        [
          'electron.exe',
          '.',
          '--capture-screenshot',
          '--capture-route=maps',
          '--capture-start-home-game',
        ],
        'C:\\project',
      ),
    ).toThrow('只有首页可以自动开始小游戏截图');
  });

  it('可以指定要打开的塔名称', () => {
    expect(
      parseScreenshotRequest(
        [
          'electron.exe',
          '.',
          '--capture-screenshot',
          '--capture-route=growth-towers',
          '--capture-tower-name=剑圣塔',
        ],
        'C:\\project',
      ),
    ).toMatchObject({
      openFirstTowerProfile: true,
      towerProfileName: '剑圣塔',
    });
  });

  it('截图可以指定三种全局界面风格', () => {
    expect(
      parseScreenshotRequest(
        ['electron.exe', '.', '--capture-screenshot', '--capture-route=settings', '--capture-theme=anime'],
        'C:\\project',
      ),
    ).toMatchObject({ route: 'settings', theme: 'anime' });
    expect(() =>
      parseScreenshotRequest(
        ['electron.exe', '.', '--capture-screenshot', '--capture-theme=unknown'],
        'C:\\project',
      ),
    ).toThrow('截图主题无效');
  });

  it('拒绝未知页面和非 PNG 输出', () => {
    expect(() =>
      parseScreenshotRequest(
        ['electron.exe', '.', '--capture-screenshot', '--capture-route=unknown'],
        'C:\\project',
      ),
    ).toThrow('截图页面无效');
    expect(() =>
      parseScreenshotRequest(
        ['electron.exe', '.', '--capture-screenshot', '--capture-output=result.jpg'],
        'C:\\project',
      ),
    ).toThrow('截图文件必须是 PNG');
  });

  it('等待指定文字后保存非空页面截图', async () => {
    const writeFile = vi.fn(async () => undefined);
    const mkdir = vi.fn(async () => undefined);
    const executeJavaScript = vi
      .fn()
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(true);
    const capturePage = vi.fn(async () => ({
      isEmpty: () => false,
      getSize: () => ({ width: 1280, height: 820 }),
      toPNG: () => Buffer.alloc(40_000, 1),
      toBitmap: () => {
        const bitmap = Buffer.alloc(64, 220);
        for (let offset = 4; offset < bitmap.length; offset += 4) {
          bitmap.writeUInt32LE(0xffd0d000 + offset, offset);
        }
        return bitmap;
      },
    }));
    const invalidate = vi.fn();
    const hide = vi.fn();
    const show = vi.fn();

    const result = await captureAppScreenshot(
      {
        hide,
        isVisible: () => false,
        show,
        webContents: { executeJavaScript, invalidate, capturePage },
      },
      {
        route: 'comparison',
        outputPath: 'C:\\project\\comparison.png',
        waitText: '地图数据对比',
        timeoutMs: 500,
        openFirstTowerProfile: false,
      },
      {
        mkdir,
        writeFile,
        now: (() => {
          let value = 0;
          return () => (value += 20);
        })(),
        wait: async () => undefined,
      },
    );

    expect(executeJavaScript).toHaveBeenCalledTimes(3);
    expect(executeJavaScript).toHaveBeenLastCalledWith(
      'new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))',
    );
    expect(invalidate).toHaveBeenCalledTimes(3);
    expect(show).toHaveBeenCalledOnce();
    expect(capturePage).toHaveBeenCalledTimes(3);
    expect(hide).toHaveBeenCalledOnce();
    expect(mkdir).toHaveBeenCalledWith('C:\\project', { recursive: true });
    expect(writeFile).toHaveBeenCalledWith(
      'C:\\project\\comparison.png',
      expect.any(Buffer),
    );
    expect(result).toEqual({ width: 1280, height: 820, bytes: 40_000 });
  });

  it('拒绝空白或尺寸异常的截图', async () => {
    await expect(
      captureAppScreenshot(
        {
          hide: vi.fn(),
          isVisible: () => false,
          show: vi.fn(),
          webContents: {
            executeJavaScript: vi.fn(async () => true),
            invalidate: vi.fn(),
            capturePage: vi.fn(async () => ({
              isEmpty: () => true,
              getSize: () => ({ width: 0, height: 0 }),
              toPNG: () => Buffer.alloc(0),
              toBitmap: () => Buffer.alloc(0),
            })),
          },
        },
        {
          route: 'home',
          outputPath: 'C:\\project\\home.png',
          waitText: '绿色循环圈地图数据管理',
          timeoutMs: 500,
          openFirstTowerProfile: false,
        },
      ),
    ).rejects.toThrow('截图为空');
  });

  it('可以在截图前打开首个塔档案并等待资料载入', async () => {
    const executeJavaScript = vi.fn(async (script: string) => {
      if (script.includes("querySelectorAll('button')")) return true;
      if (script.includes("querySelector('[role=\"dialog\"]')")) return true;
      return true;
    });
    const bitmap = Buffer.alloc(64, 220);
    for (let offset = 4; offset < bitmap.length; offset += 4) {
      bitmap.writeUInt32LE(0xffd0d000 + offset, offset);
    }

    await captureAppScreenshot(
      {
        hide: vi.fn(),
        isVisible: () => true,
        show: vi.fn(),
        webContents: {
          executeJavaScript,
          invalidate: vi.fn(),
          capturePage: vi.fn(async () => ({
            isEmpty: () => false,
            getSize: () => ({ width: 1280, height: 820 }),
            toPNG: () => Buffer.alloc(40_000, 1),
            toBitmap: () => bitmap,
          })),
        },
      },
      {
        route: 'growth-towers',
        outputPath: 'C:\\project\\growth-profile.png',
        waitText: '成长塔管理',
        timeoutMs: 500,
        openFirstTowerProfile: true,
      },
      {
        mkdir: vi.fn(async () => undefined),
        writeFile: vi.fn(async () => undefined),
        now: (() => {
          let value = 0;
          return () => (value += 20);
        })(),
        wait: async () => undefined,
      },
    );

    expect(executeJavaScript).toHaveBeenCalledWith(
      expect.stringContaining("querySelectorAll('button')"),
    );
    expect(executeJavaScript).toHaveBeenCalledWith(
      expect.stringContaining("querySelector('[role=\"dialog\"]')"),
    );
  });

  it('按技能按钮的无障碍名称打开指定塔，不依赖已经精简的可见文字', async () => {
    const scripts: string[] = [];
    const executeJavaScript = vi.fn(async (script: string) => {
      scripts.push(script);
      if (script.includes("querySelectorAll('button')")) return true;
      if (script.includes("querySelector('[role=\"dialog\"]')")) return true;
      return true;
    });
    const bitmap = Buffer.alloc(64, 220);
    for (let offset = 4; offset < bitmap.length; offset += 4) {
      bitmap.writeUInt32LE(0xffd0d000 + offset, offset);
    }

    await captureAppScreenshot(
      {
        hide: vi.fn(),
        isVisible: () => true,
        show: vi.fn(),
        webContents: {
          executeJavaScript,
          invalidate: vi.fn(),
          capturePage: vi.fn(async () => ({
            isEmpty: () => false,
            getSize: () => ({ width: 1280, height: 820 }),
            toPNG: () => Buffer.alloc(40_000, 1),
            toBitmap: () => bitmap,
          })),
        },
      },
      {
        route: 'hero-towers',
        outputPath: 'C:\\project\\alchemist-profile.png',
        waitText: '英雄塔管理',
        timeoutMs: 500,
        openFirstTowerProfile: true,
        towerProfileName: '炼金',
      },
      {
        mkdir: vi.fn(async () => undefined),
        writeFile: vi.fn(async () => undefined),
        now: (() => {
          let value = 0;
          return () => (value += 20);
        })(),
        wait: async () => undefined,
      },
    );

    const openScript = scripts.find((script) => script.includes("querySelectorAll('button')"));
    expect(openScript).toContain("getAttribute('aria-label')");
    expect(openScript).not.toContain("textContent?.includes('查看中文技能')");
  });
});
