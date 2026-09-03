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

  it('disables pointer-driven feedback when reduced motion is selected', () => {
    const { container } = render(
      <div className="app-shell">
        <button type="button">测试按钮</button>
        <ThemeMotionLayer
          activeRoute="maps"
          motionPreference="reduced"
          theme="technology"
        />
      </div>,
    );
    const shell = container.querySelector<HTMLElement>('.app-shell');
    const button = container.querySelector<HTMLButtonElement>('button');

    fireEvent.pointerMove(window, { clientX: 900, clientY: 500 });
    fireEvent.pointerDown(button!);

    expect(shell?.style.getPropertyValue('--motion-parallax-x')).toBe('');
    expect(button?.querySelector('.theme-button-ripple')).not.toBeInTheDocument();
  });

  it('provides the same press feedback to portal dialog buttons', () => {
    const { container } = render(
      <div className="app-shell">
        <ThemeMotionLayer activeRoute="maps" theme="anime" />
      </div>,
    );
    const dialog = document.createElement('section');
    dialog.className = 'dialog-panel';
    const button = document.createElement('button');
    button.type = 'button';
    dialog.append(button);
    document.body.append(dialog);

    fireEvent.pointerDown(button, { clientX: 10, clientY: 10 });

    expect(button.querySelector('.theme-button-ripple')).toHaveAttribute(
      'data-ripple-theme',
      'anime',
    );

    dialog.remove();
    expect(container.querySelector('.theme-motion-layer')).toBeInTheDocument();
  });

  it('provides keyboard press and form value feedback across the app', () => {
    vi.useFakeTimers();
    const { container } = render(
      <div className="app-shell">
        <button type="button">键盘按钮</button>
        <select aria-label="测试选择" defaultValue="first">
          <option value="first">第一项</option>
          <option value="second">第二项</option>
        </select>
        <ThemeMotionLayer activeRoute="maps" theme="minimal" />
      </div>,
    );
    const button = container.querySelector<HTMLButtonElement>('button')!;
    const select = container.querySelector<HTMLSelectElement>('select')!;

    fireEvent.keyDown(button, { key: 'Enter' });
    expect(button).toHaveClass('is-motion-keyboard-pressed');
    fireEvent.keyUp(button, { key: 'Enter' });
    expect(button).not.toHaveClass('is-motion-keyboard-pressed');

    fireEvent.change(select, { target: { value: 'second' } });
    expect(select).toHaveClass('motion-value-changed');
    vi.advanceTimersByTime(320);
    expect(select).not.toHaveClass('motion-value-changed');
  });
});
