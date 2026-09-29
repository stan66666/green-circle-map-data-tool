import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

import {
  isScreenshotRoute,
  type ScreenshotRoute,
} from '../shared/utils/screenshot-route.js';
import type { InterfaceTheme } from '../modules/settings/types/interface-settings.js';

export interface ScreenshotRequest {
  route: ScreenshotRoute;
  outputPath: string;
  waitText: string;
  timeoutMs: number;
  openFirstTowerProfile: boolean;
  runComparison?: boolean;
  runHomeGame?: boolean;
  towerProfileName?: string;
  theme?: InterfaceTheme;
  width?: number;
  height?: number;
  hoverTarget?: 'module' | 'library' | 'sidebar' | 'primary' | 'card';
}

interface CapturedImage {
  isEmpty(): boolean;
  getSize(): { width: number; height: number };
  toPNG(): Buffer;
  toBitmap(): Buffer;
}

interface ScreenshotWindow {
  hide(): void;
  isVisible(): boolean;
  show(): void;
  webContents: {
    executeJavaScript(script: string): Promise<unknown>;
    invalidate(): void;
    sendInputEvent?(event: { type: 'mouseMove'; x: number; y: number }): void;
    capturePage(
      rect?: Electron.Rectangle,
      options?: { stayHidden?: boolean },
    ): Promise<CapturedImage>;
  };
}

interface ScreenshotDependencies {
  mkdir: typeof mkdir;
  writeFile: typeof writeFile;
  now: () => number;
  wait: (milliseconds: number) => Promise<void>;
}

const defaultWaitText: Record<ScreenshotRoute, string> = {
  home: '绿色循环圈地图数据管理',
  maps: '地图管理',
  'growth-towers': '成长塔管理',
  'hero-towers': '英雄塔管理',
  'classified-towers': '分类塔数据',
  monsters: '怪物数据',
  pets: '宠物数据',
  comparison: '地图数据对比',
  'import-export': '解析检查',
  backup: '备份恢复',
  settings: '界面设置',
};

const dependencies: ScreenshotDependencies = {
  mkdir,
  writeFile,
  now: Date.now,
  wait: (milliseconds) =>
    new Promise((resolve) => setTimeout(resolve, milliseconds)),
};

function argumentValue(argv: string[], name: string): string | null {
  const prefix = `--${name}=`;
  return argv.find((argument) => argument.startsWith(prefix))?.slice(prefix.length) ?? null;
}

function optionalDimension(
  argv: string[],
  name: 'capture-width' | 'capture-height',
  minimum: number,
  maximum: number,
): number | undefined {
  const rawValue = argumentValue(argv, name);
  if (rawValue === null) return undefined;
  const value = Number(rawValue);
  if (!Number.isInteger(value) || value < minimum || value > maximum) {
    throw new Error(`截图尺寸无效：${name} 必须为 ${minimum}-${maximum} 的整数`);
  }
  return value;
}

export function parseScreenshotRequest(
  argv: string[],
  workingDirectory: string,
): ScreenshotRequest | null {
  if (!argv.includes('--capture-screenshot')) return null;

  const routeValue = argumentValue(argv, 'capture-route') ?? 'home';
  if (!isScreenshotRoute(routeValue)) {
    throw new Error(`截图页面无效：${routeValue}`);
  }
  const outputValue =
    argumentValue(argv, 'capture-output') ??
    path.join('docs', 'screenshots', 'app-capture', `${routeValue}.png`);
  if (path.extname(outputValue).toLowerCase() !== '.png') {
    throw new Error('截图文件必须是 PNG');
  }
  const waitText = argumentValue(argv, 'capture-wait-text') ?? defaultWaitText[routeValue];
  if (!waitText.trim()) throw new Error('截图等待文字不能为空');
  const towerProfileName = argumentValue(argv, 'capture-tower-name')?.trim() || undefined;
  if (towerProfileName && towerProfileName.length > 80) {
    throw new Error('截图塔名称过长');
  }
  const openFirstTowerProfile = Boolean(
    argv.includes('--capture-open-first-tower-profile') || towerProfileName,
  );
  const runComparison = argv.includes('--capture-run-comparison');
  const runHomeGame = argv.includes('--capture-start-home-game');
  const themeValue = argumentValue(argv, 'capture-theme');
  const hoverValue = argumentValue(argv, 'capture-hover');
  const width = optionalDimension(argv, 'capture-width', 960, 2560);
  const height = optionalDimension(argv, 'capture-height', 640, 1600);
  if (themeValue && themeValue !== 'minimal' && themeValue !== 'anime' && themeValue !== 'technology') {
    throw new Error(`截图主题无效：${themeValue}`);
  }
  if (hoverValue && !['module', 'library', 'sidebar', 'primary', 'card'].includes(hoverValue)) {
    throw new Error(`截图悬停目标无效：${hoverValue}`);
  }
  if (
    openFirstTowerProfile
    && routeValue !== 'growth-towers'
    && routeValue !== 'hero-towers'
  ) {
    throw new Error('只有塔管理页面可以打开首个塔档案截图');
  }
  if (runComparison && routeValue !== 'comparison') {
    throw new Error('只有数据对比页面可以自动执行对比截图');
  }
  if (runHomeGame && routeValue !== 'home') {
    throw new Error('只有首页可以自动开始小游戏截图');
  }

  return {
    route: routeValue,
    outputPath: path.resolve(workingDirectory, outputValue),
    waitText,
    timeoutMs: runComparison ? 45_000 : 15_000,
    openFirstTowerProfile,
    ...(runComparison ? { runComparison: true } : {}),
    ...(runHomeGame ? { runHomeGame: true } : {}),
    ...(towerProfileName ? { towerProfileName } : {}),
    ...(themeValue ? { theme: themeValue as InterfaceTheme } : {}),
    ...(width ? { width } : {}),
    ...(height ? { height } : {}),
    ...(hoverValue ? { hoverTarget: hoverValue as NonNullable<ScreenshotRequest['hoverTarget']> } : {}),
  };
}

function hasVisualVariation(bitmap: Buffer): boolean {
  if (bitmap.length < 16) return false;
  const first = bitmap.readUInt32LE(0);
  const step = Math.max(4, Math.floor(bitmap.length / 4 / 4096) * 4);
  let differences = 0;
  for (let offset = 4; offset + 3 < bitmap.length; offset += step) {
    if (bitmap.readUInt32LE(offset) !== first && ++differences >= 8) return true;
  }
  return false;
}

function averageLuma(bitmap: Buffer): number {
  if (bitmap.length < 4) return 0;
  const pixelCount = Math.floor(bitmap.length / 4);
  const sampleStride = Math.max(1, Math.floor(pixelCount / 8_192));
  let total = 0;
  let samples = 0;
  for (let pixel = 0; pixel < pixelCount; pixel += sampleStride) {
    const offset = pixel * 4;
    total += bitmap[offset] * 0.0722 + bitmap[offset + 1] * 0.7152 + bitmap[offset + 2] * 0.2126;
    samples += 1;
  }
  return samples ? total / samples : 0;
}

export async function captureAppScreenshot(
  window: ScreenshotWindow,
  request: ScreenshotRequest,
  overrides: Partial<ScreenshotDependencies> = {},
): Promise<{ width: number; height: number; bytes: number }> {
  const runtime = { ...dependencies, ...overrides };
  const deadline = runtime.now() + request.timeoutMs;
  const waitScript = `document.body?.innerText.includes(${JSON.stringify(request.waitText)}) === true`;
  while (runtime.now() <= deadline) {
    if (await window.webContents.executeJavaScript(waitScript)) break;
    await runtime.wait(100);
    if (runtime.now() > deadline) {
      throw new Error(`截图等待页面超时：${request.waitText}`);
    }
  }

  if (request.route === 'growth-towers' || request.route === 'hero-towers') {
    const directoryReadyScript = `(() => {
      const directory = document.querySelector('.tower-catalog-section');
      return directory?.getAttribute('aria-busy') === 'false'
        && (directory.querySelector('.tower-model-card') !== null
          || directory.querySelector('.empty-state') !== null);
    })()`;
    while (runtime.now() <= deadline) {
      if (await window.webContents.executeJavaScript(directoryReadyScript)) break;
      await runtime.wait(100);
      if (runtime.now() > deadline) throw new Error('截图等待塔目录超时');
    }
    await window.webContents.executeJavaScript(`Promise.all(
      [...document.querySelectorAll('img.tower-model-image')]
        .slice(0, 8)
        .map((image) => image instanceof HTMLImageElement ? image.decode().catch(() => undefined) : undefined),
    )`);
    await runtime.wait(350);
  }

  if (request.openFirstTowerProfile) {
    const targetLabel = request.towerProfileName
      ? `查看中文技能 ${request.towerProfileName}`
      : null;
    const openProfileScript = `(() => {
      const button = [...document.querySelectorAll('button')].find((item) =>
        !item.disabled
        && (${JSON.stringify(targetLabel)} === null
          ? item.getAttribute('aria-label')?.startsWith('查看中文技能 ')
          : item.getAttribute('aria-label') === ${JSON.stringify(targetLabel)}),
      );
      if (!(button instanceof HTMLButtonElement)) return false;
      button.click();
      return true;
    })()`;
    while (runtime.now() <= deadline) {
      if (await window.webContents.executeJavaScript(openProfileScript)) break;
      await runtime.wait(100);
      if (runtime.now() > deadline) {
        throw new Error('截图页面未找到可用的塔档案入口');
      }
    }

    const profileReadyScript = `document.querySelector('[role="dialog"]') !== null
      && !document.body?.innerText.includes('正在读取中文塔资料')`;
    while (runtime.now() <= deadline) {
      if (await window.webContents.executeJavaScript(profileReadyScript)) break;
      await runtime.wait(100);
      if (runtime.now() > deadline) {
        throw new Error('截图等待塔档案超时');
      }
    }
  }

  if (request.runComparison) {
    const runComparisonScript = `(() => {
      const button = [...document.querySelectorAll('button')].find((item) =>
        item.textContent?.includes('开始对比') && !item.disabled,
      );
      if (!(button instanceof HTMLButtonElement)) return false;
      button.click();
      return true;
    })()`;
    while (runtime.now() <= deadline) {
      if (await window.webContents.executeJavaScript(runComparisonScript)) break;
      await runtime.wait(100);
      if (runtime.now() > deadline) throw new Error('截图页面未找到可用的开始对比按钮');
    }

    const reportReadyScript = `document.body?.innerText.includes('地图真实全量对比') === true
      && !document.body?.innerText.includes('正在对比')`;
    while (runtime.now() <= deadline) {
      if (await window.webContents.executeJavaScript(reportReadyScript)) break;
      await runtime.wait(100);
      if (runtime.now() > deadline) throw new Error('截图等待数据对比结果超时');
    }

    const openClassifiedScript = `(() => {
      const button = [...document.querySelectorAll('button')].find((item) =>
        item.getAttribute('aria-label') === '分类塔',
      );
      if (!(button instanceof HTMLButtonElement)) return false;
      button.click();
      return button.getAttribute('aria-pressed') === 'true';
    })()`;
    while (runtime.now() <= deadline) {
      if (await window.webContents.executeJavaScript(openClassifiedScript)) break;
      await runtime.wait(100);
      if (runtime.now() > deadline) throw new Error('截图切换分类塔结果超时');
    }
    await window.webContents.executeJavaScript(`(() => {
      const overview = document.querySelector('.comparison-total-overview');
      if (!(overview instanceof HTMLElement)) return false;
      overview.scrollIntoView({ block: 'center' });
      return true;
    })()`);
  }

  if (request.runHomeGame) {
    const startGameScript = `(() => {
      const button = [...document.querySelectorAll('button')].find((item) =>
        item.textContent?.includes('开始贪吃蛇') && !item.disabled,
      );
      if (!(button instanceof HTMLButtonElement)) return false;
      button.click();
      return true;
    })()`;
    while (runtime.now() <= deadline) {
      if (await window.webContents.executeJavaScript(startGameScript)) break;
      await runtime.wait(100);
      if (runtime.now() > deadline) throw new Error('截图页面未找到小游戏开始按钮');
    }

    const gameRunningScript = `document.querySelector('[data-game-status="running"]') !== null
      && document.querySelector('.snakeBoardCell') !== null`;
    while (runtime.now() <= deadline) {
      if (await window.webContents.executeJavaScript(gameRunningScript)) break;
      await runtime.wait(100);
      if (runtime.now() > deadline) throw new Error('截图等待小游戏目标超时');
    }
  }

  const wasVisible = window.isVisible();
  if (!wasVisible) window.show();
  let image: CapturedImage;
  let hoverPoint: { x: number; y: number } | null = null;
  try {
    if (request.hoverTarget) {
      const selector = {
        module: '.archive-module[data-module="growth-towers"]',
        library: '.archive-primary-action',
        sidebar: '.sidebar .nav-button.is-active',
        primary: '.page .button-primary',
        card: '.tower-model-grid .tower-model-card',
      }[request.hoverTarget];
      const point = await window.webContents.executeJavaScript(`(() => {
        const element = document.querySelector(${JSON.stringify(selector)});
        if (!(element instanceof HTMLElement)) return null;
        const bounds = element.getBoundingClientRect();
        return { x: Math.round(bounds.left + bounds.width / 2), y: Math.round(bounds.top + bounds.height / 2) };
      })()`) as { x: number; y: number } | null;
      if (!point || !window.webContents.sendInputEvent) {
        throw new Error(`截图无法悬停：${request.hoverTarget}`);
      }
      hoverPoint = point;
      await runtime.wait(160);
      window.webContents.sendInputEvent({ type: 'mouseMove', x: 0, y: 0 });
      window.webContents.sendInputEvent({ type: 'mouseMove', x: point.x, y: point.y });
      await runtime.wait(100);
      const isHovered = await window.webContents.executeJavaScript(
        `document.querySelector(${JSON.stringify(selector)})?.matches(':hover') === true`,
      );
      if (!isHovered) throw new Error(`截图未能激活悬停状态：${request.hoverTarget}`);
    } else if (window.webContents.sendInputEvent) {
      // A default-state capture must not inherit the pointer position of a prior window.
      window.webContents.sendInputEvent({ type: 'mouseMove', x: 0, y: 0 });
    }

    await window.webContents.executeJavaScript(
      'new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))',
    );
    window.webContents.invalidate();
    await runtime.wait(request.hoverTarget ? 320 : 800);
    const candidates: CapturedImage[] = [];
    for (let attempt = 0; attempt < 3; attempt += 1) {
      if (hoverPoint) {
        window.webContents.sendInputEvent?.({ type: 'mouseMove', ...hoverPoint });
        await runtime.wait(80);
      }
      candidates.push(await window.webContents.capturePage());
      if (attempt < 2) {
        window.webContents.invalidate();
        await runtime.wait(180);
      }
    }
    image = request.hoverTarget ? candidates[0] : candidates.reduce((best, candidate) =>
      averageLuma(candidate.toBitmap()) > averageLuma(best.toBitmap()) ? candidate : best,
    );
  } finally {
    if (!wasVisible) window.hide();
  }
  if (image.isEmpty()) throw new Error('截图为空');
  const { width, height } = image.getSize();
  if (width < 320 || height < 240) {
    throw new Error(`截图尺寸异常：${width}x${height}`);
  }
  const png = image.toPNG();
  if (png.length < 1_024) throw new Error(`截图文件异常：${png.length} 字节`);
  if (!hasVisualVariation(image.toBitmap())) {
    throw new Error('截图像素没有有效内容');
  }

  await runtime.mkdir(path.dirname(request.outputPath), { recursive: true });
  await runtime.writeFile(request.outputPath, png);
  return { width, height, bytes: png.length };
}
