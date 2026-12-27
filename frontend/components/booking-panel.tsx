'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { api, ApiError, errorMessage } from '@/lib/api';
import { money } from '@/lib/format';
import type { Booking, EventLayout, Price } from '@/lib/types';
import { goToLogin } from '@/lib/use-load';
import type { Selection } from '@/lib/use-selection';
import { PriceTable } from './price-table';

export function BookingPanel({ event, selection }: { event: EventLayout; selection: Selection }) {
  const router = useRouter();
  const [coupon, setCoupon] = useState('');
  const [sending, setSending] = useState(false);
  const seatIds = [...selection.seatIds];
  const request = { eventId: event.id, seatIds, coupon: coupon.trim() || null };
  const requestText = JSON.stringify(request);
  const { price, error, isCurrent } = useQuote(requestText, seatIds.length > 0);

  // same request = same key, so a double click makes one hold
  const lastHold = useRef({ request: '', key: '' });

  async function hold() {
    if (lastHold.current.request !== requestText) {
      lastHold.current = { request: requestText, key: newKey() };
    }
    setSending(true);
    selection.setPaused(true);
    selection.setNotice(null);
    try {
      const booking = await api<Booking>('/holds', { method: 'POST', body: request, headers: { 'Idempotency-Key': lastHold.current.key } });
      router.push(`/checkout/${booking.id}`);
    } catch (problem) {
      if (problem instanceof ApiError && problem.status === 401) return goToLogin();
      if (problem instanceof ApiError && problem.unavailableSeats.length > 0) {
        selection.removeTaken(problem.unavailableSeats.map((seat) => seat.id));
      } else {
        selection.setNotice(errorMessage(problem));
      }
      selection.setPaused(false);
      setSending(false);
    }
  }

  return (
    <aside aria-label="Your seats" className="sticky bottom-0 z-20 -mx-3 self-start rounded-t-3xl border border-line bg-white p-4 shadow-[0_-8px_30px_rgb(16_41_36/0.1)] sm:-mx-6 lg:top-4 lg:bottom-auto lg:mx-0 lg:rounded-3xl lg:p-6 lg:shadow-none">
      <div aria-live="polite">
        {selection.notice && <p className="mb-3 rounded-xl bg-[#fff1cc] px-3 py-2">{selection.notice}</p>}
        {error && <p className="mb-2 font-semibold text-alert">{error}</p>}
      </div>
      {seatIds.length === 0 ? (
        <><p className="text-lg font-bold">Pick your seats</p><p className="text-soft">Tap a seat to start. You can choose up to {event.maxSeats}.</p></>
      ) : (
        <>
          <ul aria-label="Selected seats" className="flex flex-wrap gap-1.5">
            {seatIds.map((id) => (
              <li key={id}>
                <button type="button" onClick={() => selection.toggle(id)} aria-label={`Remove ${selection.labelOf(id)}`} className="min-h-8 cursor-pointer rounded-full bg-marigold px-3 font-bold">
                  {selection.labelOf(id)} <span aria-hidden>×</span>
                </button>
              </li>
            ))}
          </ul>
          <details className="my-2 lg:hidden">
            <summary className="link min-h-8 cursor-pointer content-center">Price details and coupon</summary>
            <Details price={price} coupon={coupon} setCoupon={setCoupon} />
          </details>
          <div className="my-3 hidden lg:block"><Details price={price} coupon={coupon} setCoupon={setCoupon} /></div>
          <button type="button" onClick={hold} disabled={sending} className="button w-full">
            {sending ? 'Holding your seats' : `Hold ${seatIds.length} ${seatIds.length > 1 ? 'seats' : 'seat'}${price && isCurrent ? `, ${money(price.payable)}` : ''}`}
          </button>
          <p className="mt-1 text-center text-sm text-soft">We keep them for you for {event.holdMinutes} minutes.</p>
        </>
      )}
    </aside>
  );
}

function Details({ price, coupon, setCoupon }: { price: Price | null; coupon: string; setCoupon: (text: string) => void }) {
  return (
    <div className="grid gap-3">
      <label className="grid gap-1 font-semibold">
        Coupon code
        <input value={coupon} onChange={(event) => setCoupon(event.target.value.toUpperCase())} maxLength={50} autoComplete="off" className="field font-normal" />
      </label>
      {price?.couponMessage && <p className="text-sm font-semibold">{price.couponMessage}.</p>}
      {price && <PriceTable price={price} />}
    </div>
  );
}

// price always comes from the server
function useQuote(requestText: string, hasSeats: boolean) {
  const [result, setResult] = useState<{ price: Price | null; error: string | null; for: string }>({ price: null, error: null, for: '' });

  useEffect(() => {
    if (!hasSeats) return;
    let old = false;
    const timer = setTimeout(async () => {
      try {
        const price = await api<Price>('/holds/quote', { method: 'POST', body: JSON.parse(requestText) });
        if (!old) setResult({ price, error: null, for: requestText });
      } catch (error) {
        if (!old) setResult({ price: null, error: errorMessage(error), for: requestText });
      }
    }, 200);
    return () => {
      old = true;
      clearTimeout(timer);
    };
  }, [requestText, hasSeats]);
  // never show an old price on the button
  return { price: result.price, error: hasSeats ? result.error : null, isCurrent: result.for === requestText };
}

const newKey = () => `${Date.now()}-${Math.random().toString(36).slice(2)}`;
