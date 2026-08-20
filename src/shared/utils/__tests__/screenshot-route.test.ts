import {
  screenshotRouteFromLocation,
  screenshotRouteFromSearch,
} from '../screenshot-route.js';

describe('截图页面参数', () => {
  it('只接受软件已有页面', () => {
    expect(screenshotRouteFromSearch('?captureRoute=comparison')).toBe('comparison');
    expect(screenshotRouteFromSearch('?captureRoute=monsters')).toBe('monsters');
    expect(screenshotRouteFromSearch('?captureRoute=pets')).toBe('pets');
    expect(screenshotRouteFromSearch('?captureRoute=unknown')).toBeNull();
    expect(screenshotRouteFromSearch('')).toBeNull();
  });
});

describe('screenshot route file URL hash', () => {
  it('reads the route from the hash when the query is empty', () => {
    expect(screenshotRouteFromLocation('', '#captureRoute=growth-towers')).toBe(
      'growth-towers',
    );
  });
});
