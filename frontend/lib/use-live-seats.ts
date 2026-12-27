'use client';
import { useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import { api, API_URL } from './api';
import type { SeatStatus } from './types';

type TakenSeats = Map<number, SeatStatus>;

// if a version is missing, load all seats again
export function useLiveSeats(eventId: number) {
  const [taken, setTaken] = useState<TakenSeats | null>(null); // not here = free
  const [connected, setConnected] = useState(true);

  useEffect(() => {
    let version = -1;
    let loading = false;
    let loadAgain = false;
    let stopped = false;
    let retry: ReturnType<typeof setTimeout> | undefined;

    async function loadAll() {
      if (loading) {
        loadAgain = true;
        return;
      }
      loading = true;
      loadAgain = false;
      try {
        const answer = await api<{ version: number; taken: { id: number; status: SeatStatus }[] }>(`/events/${eventId}/seats`);
        if (stopped) return;
        version = answer.version;
        setTaken(new Map(answer.taken.map((seat) => [seat.id, seat.status])));
      } catch {
        if (!stopped) retry = setTimeout(loadAll, 2000);
      } finally {
        loading = false;
        if (loadAgain && !stopped) void loadAll();
      }
    }

    const socket = io(API_URL, { withCredentials: true, reconnectionDelayMax: 3000 });
    socket.on('connect', () => {
      setConnected(true);
      // watch first, then load
      socket.emit('watch', eventId, () => void loadAll());
    });
    socket.on('disconnect', () => setConnected(false));
    socket.on('connect_error', () => setConnected(false));

    socket.on('seats', (update: { version: number; seats: { id: number; status: SeatStatus }[] }) => {
      if (update.version <= version) return; // old
      if (loading || update.version !== version + 1) return void loadAll();
      version = update.version;
      setTaken((before) => {
        const after = new Map(before);
        for (const seat of update.seats) {
          if (seat.status === 'AVAILABLE') after.delete(seat.id);
          else after.set(seat.id, seat.status);
        }
        return after;
      });
    });
    // tells us if we missed the last update
    socket.on('version', (newest: number) => {
      if (newest > version) void loadAll();
    });

    // internet lost or back
    const goOffline = () => {
      setConnected(false);
      socket.disconnect();
    };
    const goOnline = () => socket.connect();
    window.addEventListener('offline', goOffline);
    window.addEventListener('online', goOnline);

    return () => {
      stopped = true;
      clearTimeout(retry);
      socket.disconnect();
      window.removeEventListener('offline', goOffline);
      window.removeEventListener('online', goOnline);
    };
  }, [eventId]);

  return { taken, connected };
}
