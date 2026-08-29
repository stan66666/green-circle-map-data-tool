export interface PointerMotionPoint {
  x: number;
  y: number;
}

type PointerMotionListener = (point: PointerMotionPoint) => void;

const listeners = new Set<PointerMotionListener>();

function publish(point: PointerMotionPoint): void {
  listeners.forEach((listener) => listener(point));
}

function handlePointerMove(event: PointerEvent): void {
  publish({
    x: (event.clientX / Math.max(window.innerWidth, 1) - 0.5) * 2,
    y: (event.clientY / Math.max(window.innerHeight, 1) - 0.5) * 2,
  });
}

function resetPointer(): void {
  publish({ x: 0, y: 0 });
}

export function subscribePointerMotion(listener: PointerMotionListener): () => void {
  if (listeners.size === 0) {
    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('blur', resetPointer);
  }
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('blur', resetPointer);
    }
  };
}
