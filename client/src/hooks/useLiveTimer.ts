'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Seconds elapsed since `checkInIso`, recomputed every second from timestamps (not incremented), so it:
 *  - survives refreshes and other devices (the check-in time comes from the server record),
 *  - doesn't drift when the tab is throttled in the background,
 *  - ignores a wrong local clock by correcting with the offset between `serverTimeIso` and Date.now().
 */
export function useLiveElapsed(checkInIso: string | null | undefined, serverTimeIso: string | null | undefined, running: boolean): number {
  const offset = useRef(0);

  useEffect(() => {
    offset.current = serverTimeIso ? new Date(serverTimeIso).getTime() - Date.now() : 0;
  }, [serverTimeIso]);

  const compute = useCallback(() => {
    if (!checkInIso) return 0;
    return Math.max(0, Math.floor((Date.now() + offset.current - new Date(checkInIso).getTime()) / 1000));
  }, [checkInIso]);

  const [seconds, setSeconds] = useState(0);

  useEffect(() => {
    setSeconds(compute());
    if (!running) return;
    const id = setInterval(() => setSeconds(compute()), 1000);
    return () => clearInterval(id);
  }, [running, compute, serverTimeIso]);

  return seconds;
}
