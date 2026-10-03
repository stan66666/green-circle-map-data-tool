import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
const require = createRequire('C:/Users/wuhu~/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/bundle.cjs');
const { chromium } = require('playwright');
const root = process.cwd();
const evidenceRoot = process.argv.find(arg => arg.startsWith('--evidence-root='))?.slice(16);
const out = evidenceRoot ? path.resolve(root, evidenceRoot) : path.join(root, 'docs/screenshots/theme-final-art-finish');
assert(out.startsWith(root + path.sep), 'evidence directory remains inside project');
const browser = await chromium.launch({ channel: 'msedge', headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(pathToFileURL(path.join(root, 'docs/theme-final-art-finish-gallery.html')).href);
  await page.evaluate(() => {
    for (const image of document.images) image.loading = 'eager';
    for (const detail of document.querySelectorAll('details')) detail.open = true;
  });
  await page.evaluate(() => Promise.all([...document.images].map(image => image.decode())));
  const result = await page.evaluate(() => ({ imageCount: document.images.length, broken: [...document.images].filter(image => !image.naturalWidth).map(image => image.src), pageOverflow: document.documentElement.scrollWidth > innerWidth + 1 }));
  assert.equal(result.broken.length, 0);
  assert(!result.pageOverflow);
  for (const theme of ['technology', 'anime', 'minimal']) {
    await page.locator(`[data-filter="${theme}"]`).click();
    assert(await page.locator(`figure[data-theme="${theme}"]:visible`).count() > 0);
    assert.equal(await page.locator(`figure[data-theme]:not([data-theme="${theme}"]):visible`).count(), 0);
  }
  await page.locator('[data-filter="all"]').click();
  await page.locator('#gray').click();
  assert(await page.locator('body').evaluate(element => element.classList.contains('gray')));
  await page.locator('#gray').click();
  await page.evaluate(() => { for (const detail of document.querySelectorAll('details')) detail.open = false; });
  await page.screenshot({ path: path.join(out, 'gallery-preview.png') });
  await page.setViewportSize({ width: 800, height: 900 });
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  assert.deepEqual(errors, []);
  await writeFile(path.join(out, 'gallery-checks.json'), JSON.stringify({ ...result, errors, themeFilters: true, grayscale: true, detailsImagesDecoded: true, widths: [1440, 800], checkedAt: new Date().toISOString() }, null, 2));
  console.log(JSON.stringify(result));
} finally {
  await browser.close();
}
