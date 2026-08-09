import { useEffect, useRef } from 'react';

interface Particle {
  x: number;
  y: number;
  radius: number;
  velocityX: number;
  velocityY: number;
  alpha: number;
  phase: number;
  color: 'cyan' | 'magenta' | 'amber';
}

function seededRandom(seed = 0x51a7c0de) {
  let value = seed >>> 0;
  return () => {
    value = (value * 1_664_525 + 1_013_904_223) >>> 0;
    return value / 0x1_0000_0000;
  };
}

function createParticles(width: number, height: number): Particle[] {
  const random = seededRandom();
  const count = Math.max(46, Math.min(108, Math.round((width * height) / 13_500)));
  return Array.from({ length: count }, (_, index) => ({
    x: random() * width,
    y: random() * height,
    radius: 0.65 + random() * 1.25,
    velocityX: (random() - 0.5) * 0.12,
    velocityY: -0.035 - random() * 0.11,
    alpha: 0.2 + random() * 0.46,
    phase: random() * Math.PI * 2,
    color: index % 11 === 0 ? 'amber' : index % 5 === 0 ? 'magenta' : 'cyan',
  }));
}

export function TechnologyParticleField() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let context: CanvasRenderingContext2D | null = null;
    try {
      context = canvas.getContext('2d');
    } catch {
      return;
    }
    if (!context) return;

    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    let width = 0;
    let height = 0;
    let particles: Particle[] = [];
    let animationFrame = 0;
    let pointerX = 0;
    let pointerY = 0;
    let targetPointerX = 0;
    let targetPointerY = 0;
    const shell = canvas.closest<HTMLElement>('.app-shell');

    const resize = () => {
      const bounds = canvas.getBoundingClientRect();
      width = Math.max(1, bounds.width || window.innerWidth);
      height = Math.max(1, bounds.height || window.innerHeight);
      const scale = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.round(width * scale);
      canvas.height = Math.round(height * scale);
      context.setTransform(scale, 0, 0, scale, 0, 0);
      particles = createParticles(width, height);
    };

    const drawPerspectiveGrid = (time: number) => {
      const horizonY = height * 0.64;
      const vanishingX = width * 0.52 + pointerX * 24;
      const drift = (time * 0.009) % 34;

      context.save();
      context.strokeStyle = 'rgba(56, 216, 255, 0.075)';
      context.lineWidth = 0.7;
      for (let index = -9; index <= 9; index += 1) {
        context.beginPath();
        context.moveTo(vanishingX, horizonY);
        context.lineTo(vanishingX + index * width * 0.13, height + 36);
        context.stroke();
      }

      for (let index = 0; index < 9; index += 1) {
        const progress = (index * 34 + drift) / 306;
        const eased = progress * progress;
        const y = horizonY + eased * (height - horizonY + 52);
        context.beginPath();
        context.strokeStyle = index % 4 === 0
          ? 'rgba(255, 77, 166, 0.105)'
          : 'rgba(56, 216, 255, 0.07)';
        context.moveTo(0, y);
        context.lineTo(width, y);
        context.stroke();
      }
      context.restore();
    };

    const drawHudLayer = (time: number) => {
      const primaryX = width * 0.79 + pointerX * 18;
      const primaryY = height * 0.31 + pointerY * 12;
      const rotation = time * 0.00008;

      context.save();
      context.translate(primaryX, primaryY);
      context.rotate(rotation);
      for (let ringIndex = 0; ringIndex < 3; ringIndex += 1) {
        const radius = 88 + ringIndex * 42;
        context.beginPath();
        context.setLineDash(ringIndex === 1 ? [3, 10] : [18, 13]);
        context.strokeStyle = ringIndex === 2
          ? 'rgba(255, 184, 77, 0.15)'
          : ringIndex === 1
            ? 'rgba(255, 77, 166, 0.13)'
            : `rgba(56, 216, 255, ${0.18 - ringIndex * 0.035})`;
        context.lineWidth = ringIndex === 0 ? 1.1 : 0.75;
        context.arc(0, 0, radius, ringIndex * 0.72, Math.PI * (1.25 + ringIndex * 0.17));
        context.stroke();
      }
      context.setLineDash([]);
      context.beginPath();
      context.strokeStyle = 'rgba(56, 216, 255, 0.12)';
      context.moveTo(-230, 0);
      context.lineTo(230, 0);
      context.moveTo(0, -230);
      context.lineTo(0, 230);
      context.stroke();

      context.rotate(-rotation * 2.6);
      context.beginPath();
      context.strokeStyle = 'rgba(255, 77, 166, 0.2)';
      context.lineWidth = 1.1;
      context.moveTo(0, 0);
      context.lineTo(198, 0);
      context.stroke();
      context.restore();

      const scanX = (time * 0.045) % (width + 240) - 120;
      const scanGradient = context.createLinearGradient(scanX - 95, 0, scanX + 95, 0);
      scanGradient.addColorStop(0, 'rgba(56, 216, 255, 0)');
      scanGradient.addColorStop(0.5, 'rgba(56, 216, 255, 0.055)');
      scanGradient.addColorStop(1, 'rgba(56, 216, 255, 0)');
      context.fillStyle = scanGradient;
      context.fillRect(scanX - 95, 0, 190, height);
      context.fillStyle = 'rgba(137, 237, 255, 0.18)';
      context.fillRect(scanX, 0, 0.7, height);

      for (let streamIndex = 0; streamIndex < 5; streamIndex += 1) {
        const speed = 0.035 + streamIndex * 0.008;
        const x = (time * speed + streamIndex * 267) % (width + 300) - 150;
        const y = height * (0.15 + streamIndex * 0.17);
        const color = streamIndex === 3
          ? '255, 184, 77'
          : streamIndex === 1
            ? '255, 77, 166'
            : '56, 216, 255';
        const trail = context.createLinearGradient(x - 120, y, x + 12, y);
        trail.addColorStop(0, `rgba(${color}, 0)`);
        trail.addColorStop(1, `rgba(${color}, 0.28)`);
        context.fillStyle = trail;
        context.fillRect(x - 120, y, 132, 1);
        context.fillStyle = `rgba(${color}, 0.72)`;
        context.shadowColor = `rgba(${color}, 0.8)`;
        context.shadowBlur = 9;
        context.fillRect(x + 8, y - 2, 4, 4);
        context.shadowBlur = 0;
      }
    };

    const draw = (time: number, move: boolean) => {
      context.clearRect(0, 0, width, height);
      pointerX += (targetPointerX - pointerX) * 0.035;
      pointerY += (targetPointerY - pointerY) * 0.035;
      drawPerspectiveGrid(time);
      drawHudLayer(time);

      for (let index = 0; index < particles.length; index += 1) {
        const particle = particles[index];
        if (!particle) continue;
        if (move) {
          particle.x += particle.velocityX;
          particle.y += particle.velocityY;
          if (particle.y < -8) particle.y = height + 8;
          if (particle.x < -8) particle.x = width + 8;
          if (particle.x > width + 8) particle.x = -8;
        }

        const pulse = 0.62 + Math.sin(time * 0.00075 + particle.phase) * 0.38;
        const alpha = particle.alpha * pulse;
        const color = particle.color === 'amber'
          ? '255, 184, 77'
          : particle.color === 'magenta'
            ? '255, 77, 166'
            : '56, 216, 255';
        context.beginPath();
        context.fillStyle = `rgba(${color}, ${alpha})`;
        context.shadowColor = `rgba(${color}, ${Math.min(alpha + 0.15, 0.8)})`;
        context.shadowBlur = particle.color === 'cyan' ? 6 : 9;
        context.arc(particle.x, particle.y, particle.radius, 0, Math.PI * 2);
        context.fill();
      }

      context.shadowBlur = 0;
      for (let leftIndex = 0; leftIndex < particles.length; leftIndex += 1) {
        const left = particles[leftIndex];
        if (!left) continue;
        for (let rightIndex = leftIndex + 1; rightIndex < particles.length; rightIndex += 1) {
          const right = particles[rightIndex];
          if (!right) continue;
          const deltaX = left.x - right.x;
          const deltaY = left.y - right.y;
          const distanceSquared = deltaX * deltaX + deltaY * deltaY;
          if (distanceSquared > 9_600) continue;
          const strength = (1 - distanceSquared / 9_600) * 0.075;
          context.beginPath();
          context.strokeStyle = `rgba(56, 216, 255, ${strength})`;
          context.lineWidth = 0.55;
          context.moveTo(left.x, left.y);
          context.lineTo(right.x, right.y);
          context.stroke();
        }
      }
    };

    const animate = (time: number) => {
      draw(time, true);
      animationFrame = window.requestAnimationFrame(animate);
    };

    const stopAnimation = () => {
      if (!animationFrame) return;
      window.cancelAnimationFrame(animationFrame);
      animationFrame = 0;
    };

    const startAnimation = () => {
      if (reducedMotion || document.hidden || animationFrame) return;
      animationFrame = window.requestAnimationFrame(animate);
    };

    const handleVisibilityChange = () => {
      if (document.hidden) {
        stopAnimation();
        return;
      }
      startAnimation();
    };

    const handlePointerMove = (event: PointerEvent) => {
      targetPointerX = (event.clientX / Math.max(window.innerWidth, 1) - 0.5) * 2;
      targetPointerY = (event.clientY / Math.max(window.innerHeight, 1) - 0.5) * 2;
      shell?.style.setProperty('--tech-parallax-x', `${targetPointerX * 12}px`);
      shell?.style.setProperty('--tech-parallax-y', `${targetPointerY * 8}px`);
    };

    const resetPointer = () => {
      targetPointerX = 0;
      targetPointerY = 0;
      shell?.style.setProperty('--tech-parallax-x', '0px');
      shell?.style.setProperty('--tech-parallax-y', '0px');
    };

    resize();
    if (reducedMotion) draw(0, false);
    else startAnimation();
    window.addEventListener('resize', resize);
    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('blur', resetPointer);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('blur', resetPointer);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      shell?.style.removeProperty('--tech-parallax-x');
      shell?.style.removeProperty('--tech-parallax-y');
      stopAnimation();
    };
  }, []);

  return <canvas className="technology-particle-field" ref={canvasRef} aria-hidden="true" />;
}
