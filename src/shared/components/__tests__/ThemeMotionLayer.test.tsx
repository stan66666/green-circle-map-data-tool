import { fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ThemeMotionLayer } from '../ThemeMotionLayer.js';

describe('ThemeMotionLayer', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('falls back safely when requestAnimationFrame is unavailable', () => {
    vi.useFakeTimers();
    const originalRequestAnimationFrame = window.requestAnimationFrame;
    Object.defineProperty(window, 'requestAnimationFrame', {
      configurable: true,
      value: undefined,
    });

    const { container, unmount } = render(
      <div className="app-shell">
        <ThemeMotionLayer activeRoute="maps" theme="technology" />
      </div>,
    );
    const shell = container.querySelector<HTMLElement>('.app-shell');

    fireEvent.pointerMove(window, { clientX: 900, clientY: 500 });
    vi.advanceTimersByTime(16);

    expect(shell?.style.getPropertyValue('--motion-parallax-x')).not.toBe('');
    expect(shell?.style.getPropertyValue('--motion-parallax-y')).not.toBe('');

    unmount();
    Object.defineProperty(window, 'requestAnimationFrame', {
      configurable: true,
      value: originalRequestAnimationFrame,
    });
  });

  it('renders theme-specific ambient layers without exposing controls', () => {
    const { container, rerender } = render(
      <div className="app-shell">
        <ThemeMotionLayer activeRoute="maps" theme="anime" />
      </div>,
    );

    expect(container.querySelectorAll('.anime-motion-spectrum')).toHaveLength(2);
    expect(container.querySelectorAll('.anime-motion-refraction')).toHaveLength(2);
    expect(container.querySelector('.anime-motion-fragment')).not.toBeInTheDocument();
    expect(container.querySelector('.theme-motion-layer')).toHaveAttribute('aria-hidden', 'true');

    rerender(
      <div className="app-shell">
        <ThemeMotionLayer activeRoute="maps" theme="technology" />
      </div>,
    );

    expect(container.querySelector('.technology-motion-depth-grid')).toBeInTheDocument();
    expect(container.querySelectorAll('.technology-motion-arc')).toHaveLength(1);
    expect(container.querySelector('.technology-motion-packet')).not.toBeInTheDocument();
    expect(container.querySelector('.anime-motion-spectrum')).not.toBeInTheDocument();
  });
});
