'use client';
import Link from 'next/link';
import { minutesAndSeconds } from '@/lib/format';
import { useSecondsLeft } from '@/lib/server-time';
import type { Booking } from '@/lib/types';
import { useLoad } from '@/lib/use-load';

// reminds about unpaid seats
export function HoldBanner() {
  const { data: bookings } = useLoad<Booking[]>('/bookings');
  const hold = bookings?.find((booking) => booking.status === 'HELD');
  return hold ? <Banner hold={hold} /> : null;
}

function Banner({ hold }: { hold: Booking }) {
  const seconds = useSecondsLeft(hold.expiresAt);
  if (seconds === 0) return null;
  return (
    <p className="mt-4 rounded-2xl bg-[#fff1cc] px-5 py-3">
      You are holding {hold.seats.map((seat) => seat.label).join(', ')} for {minutesAndSeconds(seconds)} more.{' '}
      <Link href={`/checkout/${hold.id}`} className="link">Go to checkout</Link>
    </p>
  );
}
