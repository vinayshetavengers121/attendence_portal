'use client';

import { useEffect, useState } from 'react';

/** Ticks once per second (only while `active`), returning server-corrected "now" in ms. */
export function useServerNow(skew: number, active = true) {
  const [now, setNow] = useState(() => Date.now() + skew);
  useEffect(() => {
    setNow(Date.now() + skew);
    if (!active) return;
    const id = setInterval(() => setNow(Date.now() + skew), 1000);
    return () => clearInterval(id);
  }, [skew, active]);
  return now;
}

/**
 * Live work timer. Elapsed time is always derived from the server-recorded
 * checkInTime (never from a client counter), so it survives refreshes and devices.
 */
export function useWorkTimer(
  attendance: { checkInTime: string | null; checkOutTime: string | null } | null | undefined,
  skew: number,
  targetMinutes: number,
) {
  const running = !!attendance?.checkInTime && !attendance.checkOutTime;
  const now = useServerNow(skew, running);

  let elapsedSec = 0;
  if (attendance?.checkInTime) {
    const start = Date.parse(attendance.checkInTime);
    const end = attendance.checkOutTime ? Date.parse(attendance.checkOutTime) : now;
    elapsedSec = Math.max(0, (end - start) / 1000);
  }
  const targetSec = targetMinutes * 60;
  return {
    running,
    elapsedSec,
    targetSec,
    progress: targetSec ? Math.min(1, elapsedSec / targetSec) : 0,
    reached: elapsedSec >= targetSec,
  };
}
