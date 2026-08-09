import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><html><body></body></html>', {
  url: 'http://localhost',
});

Object.defineProperty(globalThis, 'window', {
  configurable: true,
  value: dom.window,
});
Object.defineProperty(globalThis, 'document', {
  configurable: true,
  value: dom.window.document,
});
Object.defineProperty(globalThis, 'navigator', {
  configurable: true,
  value: dom.window.navigator,
});

for (const property of Object.getOwnPropertyNames(dom.window)) {
  if (property in globalThis) {
    continue;
  }
  const descriptor = Object.getOwnPropertyDescriptor(dom.window, property);
  if (descriptor) {
    Object.defineProperty(globalThis, property, descriptor);
  }
}

await import('@testing-library/jest-dom/vitest');
