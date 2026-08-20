export type ScreenshotRoute =
  | 'home'
  | 'maps'
  | 'growth-towers'
  | 'hero-towers'
  | 'classified-towers'
  | 'monsters'
  | 'pets'
  | 'comparison'
  | 'import-export'
  | 'backup'
  | 'settings';

const screenshotRoutes = new Set<ScreenshotRoute>([
  'home',
  'maps',
  'growth-towers',
  'hero-towers',
  'classified-towers',
  'monsters',
  'pets',
  'comparison',
  'import-export',
  'backup',
  'settings',
]);

export function isScreenshotRoute(value: string): value is ScreenshotRoute {
  return screenshotRoutes.has(value as ScreenshotRoute);
}

export function screenshotRouteFromSearch(search: string): ScreenshotRoute | null {
  const value = new URLSearchParams(search).get('captureRoute');
  return value && isScreenshotRoute(value) ? value : null;
}

export function screenshotRouteFromLocation(
  search: string,
  hash: string,
): ScreenshotRoute | null {
  return (
    screenshotRouteFromSearch(search) ??
    screenshotRouteFromSearch(hash.startsWith('#') ? hash.slice(1) : hash)
  );
}
