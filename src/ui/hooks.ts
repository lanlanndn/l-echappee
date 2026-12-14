import { useEffect, useState } from 'preact/hooks';
import type { Session } from '../net/session';

export function useSession(s: Session) {
  const [, force] = useState(0);
  useEffect(() => s.subscribe(() => force((n) => n + 1)), [s]);
  return s;
}

export function useNow(intervalMs = 500) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs]);
  return now;
}

export const pct = (x: number) => `${Math.round(x * 100)} %`;
export const rate = (x: number) => `${(x * 100).toFixed(2).replace('.', ',')} %`;
