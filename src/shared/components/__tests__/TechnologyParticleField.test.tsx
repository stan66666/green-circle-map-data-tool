import { act, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { TechnologyParticleField } from '../TechnologyParticleField.js';

describe('TechnologyParticleField', () => {
  let hidden = false;
  let nextFrameId = 1;
  const callbacks = new Map<number, FrameRequestCallback>();
  const cancelAnimationFrame = vi.fn((frameId: number) => callbacks.delete(frameId));
  const requestAnimationFrame = vi.fn((callback: FrameRequestCallback) => {
    const frameId = nextFrameId;
    nextFrameId += 1;
    callbacks.set(frameId, callback);
    return frameId;
  });

  beforeEach(() => {
    hidden = false;
    nextFrameId = 1;
    callbacks.clear();
    cancelAnimationFrame.mockClear();
    requestAnimationFrame.mockClear();
    Object.defineProperty(document, 'hidden', {
      configurable: true,
      get: () => hidden,
    });
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      value: vi.fn(() => ({ matches: false })),
    });
    Object.defineProperty(window, 'requestAnimationFrame', {
      configurable: true,
      value: requestAnimationFrame,
    });
    Object.defineProperty(window, 'cancelAnimationFrame', {
      configurable: true,
      value: cancelAnimationFrame,
    });
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      arc: vi.fn(),
      beginPath: vi.fn(),
      clearRect: vi.fn(),
      createLinearGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
      fill: vi.fn(),
      fillRect: vi.fn(),
      lineTo: vi.fn(),
      moveTo: vi.fn(),
      restore: vi.fn(),
      rotate: vi.fn(),
      save: vi.fn(),
      setLineDash: vi.fn(),
      setTransform: vi.fn(),
      stroke: vi.fn(),
      translate: vi.fn(),
    } as unknown as CanvasRenderingContext2D);
    vi.spyOn(HTMLCanvasElement.prototype, 'getBoundingClientRect').mockReturnValue({
      bottom: 600,
      height: 600,
      left: 0,
      right: 800,
      top: 0,
      width: 800,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('页面隐藏时停帧，恢复可见时重新启动', () => {
    const view = render(<TechnologyParticleField />);
    expect(requestAnimationFrame).toHaveBeenCalledTimes(1);

    hidden = true;
    act(() => document.dispatchEvent(new window.Event('visibilitychange')));
    expect(cancelAnimationFrame).toHaveBeenCalledWith(1);

    hidden = false;
    act(() => document.dispatchEvent(new window.Event('visibilitychange')));
    expect(requestAnimationFrame).toHaveBeenCalledTimes(2);

    view.unmount();
    expect(cancelAnimationFrame).toHaveBeenCalledWith(2);
  });

  it('鼠标移动时写入视差变量，卸载后清理', () => {
    const view = render(
      <div className="app-shell">
        <TechnologyParticleField />
      </div>,
    );
    const shell = view.container.querySelector<HTMLElement>('.app-shell');

    act(() => {
      window.dispatchEvent(new MouseEvent('pointermove', {
        clientX: window.innerWidth,
        clientY: 0,
      }));
    });

    expect(shell?.style.getPropertyValue('--tech-parallax-x')).toBe('12px');
    expect(shell?.style.getPropertyValue('--tech-parallax-y')).toBe('-8px');

    view.unmount();
    expect(shell?.style.getPropertyValue('--tech-parallax-x')).toBe('');
    expect(shell?.style.getPropertyValue('--tech-parallax-y')).toBe('');
  });
});
