import { useEffect, useRef } from 'react';

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  decay: number;
  size: number;
  color: string;
}

interface FireworksCanvasProps {
  /** En reposo/menú dispara chispas sutiles en márgenes; en lectura activa detiene el bucle salvo festejos */
  ambientActive: boolean;
  /** Incrementar este contador para disparar una ráfaga de celebración 5A */
  burstNonce: number;
}

const COLORS = ['#ffe082', '#e6be5a', '#fff8e7', '#f6d365', '#ff9f43'];

export function FireworksCanvas({ ambientActive, burstNonce }: FireworksCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const particlesRef = useRef<Particle[]>([]);
  const rafRef = useRef<number | null>(null);
  const lastBurstRef = useRef<number>(0);

  const spawnBurst = (x: number, y: number, count: number, speedMax: number) => {
    for (let i = 0; i < count; i += 1) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.35;
      const speed = 1.2 + Math.random() * speedMax;
      particlesRef.current.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 1.1,
        life: 1,
        decay: 0.012 + Math.random() * 0.015,
        size: 2 + Math.random() * 3.2,
        color: COLORS[Math.floor(Math.random() * COLORS.length)],
      });
    }
  };

  const ensureLoop = () => {
    if (rafRef.current !== null) return;
    const step = () => {
      const canvas = canvasRef.current;
      if (!canvas) {
        rafRef.current = null;
        return;
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        rafRef.current = null;
        return;
      }

      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const next: Particle[] = [];
      for (const p of particlesRef.current) {
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.06;
        p.life -= p.decay;
        if (p.life > 0) {
          next.push(p);
          ctx.globalAlpha = p.life;
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
      particlesRef.current = next;

      if (particlesRef.current.length > 0) {
        rafRef.current = window.requestAnimationFrame(step);
      } else {
        rafRef.current = null;
      }
    };
    rafRef.current = window.requestAnimationFrame(step);
  };

  useEffect(() => {
    const resize = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    };
    resize();
    window.addEventListener('resize', resize);
    return () => {
      window.removeEventListener('resize', resize);
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (!ambientActive) return;
    const fireMargin = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const left = Math.random() < 0.5;
      const x = left
        ? canvas.width * (0.04 + Math.random() * 0.08)
        : canvas.width * (0.88 + Math.random() * 0.08);
      const y = canvas.height * (0.16 + Math.random() * 0.56);
      spawnBurst(x, y, 14, 2.2);
      ensureLoop();
    };
    fireMargin();
    const timer = window.setInterval(fireMargin, 1600);
    return () => window.clearInterval(timer);
  }, [ambientActive]);

  useEffect(() => {
    if (burstNonce <= lastBurstRef.current) return;
    lastBurstRef.current = burstNonce;
    const canvas = canvasRef.current;
    if (!canvas) return;
    spawnBurst(canvas.width * 0.25, canvas.height * 0.3, 44, 5.4);
    ensureLoop();
    const t1 = window.setTimeout(() => {
      spawnBurst(canvas.width * 0.75, canvas.height * 0.28, 44, 5.4);
      ensureLoop();
    }, 150);
    const t2 = window.setTimeout(() => {
      spawnBurst(canvas.width * 0.5, canvas.height * 0.22, 56, 6.2);
      ensureLoop();
    }, 300);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [burstNonce]);

  return <canvas ref={canvasRef} className="fireworks-canvas" aria-hidden="true" />;
}
