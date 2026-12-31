import { useEffect, useRef, useState } from 'react';

export interface WallClockTimerOptions {
  running: boolean;
  durationMs: number;
  resetKey: number;
  onExpire: () => void;
  onSecondTick?: (remainingSeconds: number) => void;
}

export function useWallClockTimer({
  running,
  durationMs,
  resetKey,
  onExpire,
  onSecondTick,
}: WallClockTimerOptions): number {
  const [remainingMs, setRemainingMs] = useState(durationMs);
  const expiredRef = useRef(false);
  const lastSecRef = useRef<number>(Math.ceil(durationMs / 1000));
  const onExpireRef = useRef(onExpire);
  const onSecondTickRef = useRef(onSecondTick);

  onExpireRef.current = onExpire;
  onSecondTickRef.current = onSecondTick;

  useEffect(() => {
    expiredRef.current = false;
    lastSecRef.current = Math.ceil(durationMs / 1000);
    setRemainingMs(durationMs);

    if (!running || durationMs <= 0) {
      return;
    }

    const endAt = performance.now() + durationMs;

    const id = window.setInterval(() => {
      const left = Math.max(0, endAt - performance.now());
      setRemainingMs(left);

      const sec = Math.ceil(left / 1000);
      if (sec !== lastSecRef.current && sec > 0) {
        lastSecRef.current = sec;
        onSecondTickRef.current?.(sec);
      }

      if (left <= 0 && !expiredRef.current) {
        expiredRef.current = true;
        window.clearInterval(id);
        onExpireRef.current();
      }
    }, 100);

    return () => window.clearInterval(id);
  }, [running, durationMs, resetKey]);

  return remainingMs;
}
