'use client';
import { useEffect, useState } from 'react';

// use the server clock, not the phone's
let serverTime = 0;
let receivedAt = 0;

export function syncServerTime(header: string | null) {
  if (!header) return;
  serverTime = Date.parse(header);
  receivedAt = performance.now();
}

function serverNow() {
  return serverTime + (performance.now() - receivedAt);
}

export function useSecondsLeft(until: string): number {
  const calculate = () => Math.max(0, Math.ceil((Date.parse(until) - serverNow()) / 1000));
  const [seconds, setSeconds] = useState(calculate);

  useEffect(() => {
    const update = () => setSeconds(Math.max(0, Math.ceil((Date.parse(until) - serverNow()) / 1000)));
    update();
    const timer = setInterval(update, 500);
    return () => clearInterval(timer);
  }, [until]);
  return seconds;
}
