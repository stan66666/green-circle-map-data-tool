import { useEffect, useRef } from 'react';

import type { RouteId } from '@/app/routes.js';
import type { InterfaceTheme } from '@/modules/settings/types/interface-settings.js';
import { subscribePointerMotion } from '@/shared/utils/pointer-motion.js';

interface ThemeMotionLayerProps {
  activeRoute: RouteId;
  theme: InterfaceTheme;
}

export function ThemeMotionLayer({ activeRoute, theme }: ThemeMotionLayerProps) {
  const layerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const layer = layerRef.current;
    const shell = layer?.closest<HTMLElement>('.app-shell');
    if (!shell) return;

    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    if (reducedMotion) return;

    let frame = 0;
    let frameUsesTimeout = false;
    let pointerX = 0;
    let pointerY = 0;
    const rippleTimeouts = new Set<number>();

    const renderPointer = () => {
      shell.style.setProperty('--motion-parallax-x', `${pointerX * 10}px`);
      shell.style.setProperty('--motion-parallax-y', `${pointerY * 7}px`);
      frame = 0;
    };

    const schedulePointerRender = () => {
      if (frame) return;
      if (typeof window.requestAnimationFrame === 'function') {
        frameUsesTimeout = false;
        frame = window.requestAnimationFrame(renderPointer);
        return;
      }
      frameUsesTimeout = true;
      frame = window.setTimeout(renderPointer, 16);
    };

    const unsubscribePointer = subscribePointerMotion((point) => {
      pointerX = point.x;
      pointerY = point.y;
      schedulePointerRender();
    });

    const handleButtonPress = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      const button = target.closest<HTMLButtonElement>('button');
      if (!button || button.disabled || !shell.contains(button)) return;

      const bounds = button.getBoundingClientRect();
      const size = Math.max(bounds.width, bounds.height, 34) * 1.45;
      const x = bounds.width > 0 ? event.clientX - bounds.left : bounds.width / 2;
      const y = bounds.height > 0 ? event.clientY - bounds.top : bounds.height / 2;
      const ripple = document.createElement('span');
      ripple.className = 'theme-button-ripple';
      ripple.dataset.rippleTheme = theme;
      ripple.setAttribute('aria-hidden', 'true');
      ripple.style.width = `${size}px`;
      ripple.style.height = `${size}px`;
      ripple.style.left = `${x - size / 2}px`;
      ripple.style.top = `${y - size / 2}px`;
      button.classList.add('has-theme-button-ripple');
      button.append(ripple);

      let timeout = 0;
      const removeRipple = () => {
        ripple.remove();
        if (!button.querySelector('.theme-button-ripple')) {
          button.classList.remove('has-theme-button-ripple');
        }
        if (timeout) {
          window.clearTimeout(timeout);
          rippleTimeouts.delete(timeout);
          timeout = 0;
        }
      };
      ripple.addEventListener('animationend', removeRipple, { once: true });
      timeout = window.setTimeout(removeRipple, 720);
      rippleTimeouts.add(timeout);
    };

    shell.addEventListener('pointerdown', handleButtonPress);

    return () => {
      unsubscribePointer();
      shell.removeEventListener('pointerdown', handleButtonPress);
      if (frame) {
        if (frameUsesTimeout) window.clearTimeout(frame);
        else window.cancelAnimationFrame?.(frame);
      }
      rippleTimeouts.forEach((timeout) => window.clearTimeout(timeout));
      shell.querySelectorAll('.theme-button-ripple').forEach((ripple) => ripple.remove());
      shell.querySelectorAll('.has-theme-button-ripple').forEach((button) => {
        button.classList.remove('has-theme-button-ripple');
      });
      shell.style.removeProperty('--motion-parallax-x');
      shell.style.removeProperty('--motion-parallax-y');
    };
  }, [theme]);

  return (
    <div
      className={`theme-motion-layer theme-motion-${theme}`}
      data-motion-theme={theme}
      data-motion-route={activeRoute}
      ref={layerRef}
      aria-hidden="true"
    >
      <span className="theme-route-pulse" key={`${theme}-${activeRoute}`} />

      {theme === 'minimal' && (
        <div className="minimal-motion-field">
          <span />
          <span />
        </div>
      )}

      {theme === 'anime' && (
        <div className="anime-motion-field">
          <span className="anime-motion-spectrum anime-motion-spectrum-a" />
          <span className="anime-motion-spectrum anime-motion-spectrum-b" />
          <span className="anime-motion-refraction anime-motion-refraction-a" />
          <span className="anime-motion-refraction anime-motion-refraction-b" />
        </div>
      )}

      {theme === 'technology' && (
        <div className="technology-motion-field">
          <span className="technology-motion-depth-grid" />
          <span className="technology-motion-horizon" />
          <span className="technology-motion-scan" />
          <span className="technology-motion-arc technology-motion-arc-a" />
        </div>
      )}
    </div>
  );
}
