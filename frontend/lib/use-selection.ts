'use client';
import { useEffect, useMemo, useState } from 'react';
import { api, errorMessage } from './api';
import type { EventLayout, SeatStatus } from './types';

export type Selection = ReturnType<typeof useSelection>;

export function useSelection(event: EventLayout, taken: Map<number, SeatStatus> | null) {
  const [seatIds, setSeatIds] = useState<Set<number>>(new Set());
  const [notice, setNotice] = useState<string | null>(null);
  const [paused, setPaused] = useState(false); // while we are holding seats

  const labels = useMemo(() => {
    const rows = event.sections.flatMap((section) => section.rows);
    return new Map(rows.flatMap((row) => row.seats.map((seat) => [seat.id, `${row.label}-${seat.number}`])));
  }, [event]);
  const labelOf = (seatId: number) => labels.get(seatId) ?? '';

  // someone else took a seat
  function removeTaken(lost: number[]) {
    const kept = [...seatIds].filter((id) => !lost.includes(id));
    const names = lost.map(labelOf).join(', ');
    const rest = kept.length > 0 ? `Your other seats are still selected: ${kept.map(labelOf).join(', ')}.` : 'Please choose other seats.';
    setNotice(`${names} ${lost.length > 1 ? 'were' : 'was'} just taken by someone else. ${rest}`);
    setSeatIds(new Set(kept));
  }

  useEffect(() => {
    if (paused || !taken) return;
    const lost = [...seatIds].filter((id) => taken.has(id));
    // eslint-disable-next-line react-hooks/set-state-in-effect -- only when a seat was lost
    if (lost.length > 0) removeTaken(lost);
  });

  function toggle(seatId: number) {
    const next = new Set(seatIds);
    if (!next.delete(seatId)) next.add(seatId);
    if (next.size > event.maxSeats) return setNotice(`You can book at most ${event.maxSeats} seats at a time.`);
    setNotice(null);
    setSeatIds(next);
  }

  async function pickBest(sectionId: number, count: number) {
    try {
      const result = await api<{ seatIds: number[] }>(`/events/${event.id}/best-seats?sectionId=${sectionId}&count=${count}`);
      if (result.seatIds.length === 0) return setNotice(`There are no ${count} free seats together in this section.`);
      setSeatIds(new Set(result.seatIds));
      setNotice(null);
      // scroll to the seats
      const middle = result.seatIds[Math.floor(count / 2)];
      document.getElementById(`seat-${middle}`)?.scrollIntoView({ block: 'center', inline: 'center' });
    } catch (error) {
      setNotice(errorMessage(error));
    }
  }

  return { seatIds, labelOf, notice, setNotice, toggle, pickBest, removeTaken, setPaused };
}
