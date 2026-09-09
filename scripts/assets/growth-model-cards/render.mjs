import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from '../../../node_modules/esbuild/lib/main.js';
import assert from 'node:assert/strict';

const directory = path.dirname(fileURLToPath(import.meta.url));
const work = path.resolve(process.argv[2]);
const output = path.resolve(process.argv[3]);
const { chromium } = await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href);
const sources = JSON.parse(await fs.readFile(path.join(work, 'sources.json'), 'utf8'));
const code = await build({ entryPoints: [path.join(directory, 'scene.js')], bundle: true, format: 'esm', write: false, minify: true });
await fs.mkdir(output, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const records = [];
try {
  const page = await browser.newPage({ viewport: { width: 640, height: 720 } });
  page.on('pageerror', error => console.error(error.message));
  for (const source of sources.records) {
    const model = JSON.parse(await fs.readFile(path.join(work, `${source.towerId}.json`), 'utf8'));
    const textures = await Promise.all(source.textures.map(async texture => `data:image/png;base64,${(await fs.readFile(path.join(work, texture.output))).toString('base64')}`));
    const elevation = ['h03U', 'n069', 'n02F', 'n078'].includes(source.towerId) ? 22 : 12;
    const data = { model, textures, unitUi: source.unitUi, angle: -25, elevation };
    const html = `<!doctype html><meta charset="utf-8"><style>html,body{margin:0;width:100%;height:100%;overflow:hidden;background:transparent}canvas{display:block}</style><script>window.ASSET=${JSON.stringify(data)}</script><script type="module">${code.outputFiles[0].text}</script>`;
    await fs.writeFile(path.join(work, 'render.html'), html);
    await page.goto(pathToFileURL(path.join(work, 'render.html')).href);
    await page.waitForFunction(() => window.assetReady, { timeout: 30000 });
    let pixels, padding = 1;
    for (let attempt = 0; attempt < 4; attempt++) {
      pixels = await page.evaluate(() => {
        const original = document.querySelector('canvas');
        const canvas = document.createElement('canvas'); canvas.width = original.width; canvas.height = original.height;
        const context = canvas.getContext('2d'); context.drawImage(original, 0, 0);
        const data = context.getImageData(0, 0, canvas.width, canvas.height).data;
        let count = 0, minX = canvas.width, minY = canvas.height, maxX = 0, maxY = 0;
        for (let y = 0; y < canvas.height; y++) for (let x = 0; x < canvas.width; x++) if (data[(y * canvas.width + x) * 4 + 3] > 80) {
          count++; minX = Math.min(minX, x); minY = Math.min(minY, y); maxX = Math.max(maxX, x); maxY = Math.max(maxY, y);
        }
        return { coverage: count / (canvas.width * canvas.height), bounds: [minX, minY, maxX, maxY] };
      });
      if (pixels.bounds[0] > 16 && pixels.bounds[1] >= 136 && pixels.bounds[2] < 624 && pixels.bounds[3] < 696) break;
      padding *= 1.12;
      await page.evaluate(padding => window.renderAsset(padding), padding);
    }
    assert(pixels.coverage > .015 && pixels.coverage < .8, `Blank or opaque image: ${source.towerName}`);
    assert(pixels.bounds[0] > 0 && pixels.bounds[1] >= 128 && pixels.bounds[2] < 639 && pixels.bounds[3] < 719, `Clipped model: ${source.towerName}`);
    const base64 = await page.locator('canvas').evaluate(canvas => canvas.toDataURL('image/png').split(',')[1]);
    const png = Buffer.from(base64, 'base64');
    await fs.writeFile(path.join(output, `${source.towerId}.png`), png);
    records.push({ ...source, image: `${source.towerId}.png`, imageSha256: createHash('sha256').update(png).digest('hex'), pixels, rendering: { ...model.animation, angle: -25, elevation, padding, omittedParticleEmitters: model.emitters } });
    console.log(`${source.towerId} ${source.towerName}: ${Math.round(pixels.coverage * 100)}% coverage`);
  }
} finally { await browser.close(); }
await fs.writeFile(path.join(output, 'manifest.json'), JSON.stringify({ schemaVersion: 1, category: sources.category ?? 'growth', mapFile: sources.mapFile, mapSha256: sources.mapSha256, unitUiSha256: sources.unitUiSha256, imageSize: [640, 720], parser: 'war3-model 4.0.1', renderer: 'Three.js 0.185.1', teamColor: 2, notes: ['Original base models and textures; illustration lighting and framing.', 'Static standing poses. Particle emitters and map-triggered attachments are not reproduced.', 'Not an automatic map-model synchronizer. Unknown tower IDs have no substitute model.'], records }, null, 2));
