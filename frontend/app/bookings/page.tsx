'use client';
import Link from 'next/link';
import { useState } from 'react';
import { BackLink } from '@/components/back-link';
import { DateBlock } from '@/components/date-block';
import { Empty, ErrorMessage, Loading } from '@/components/messages';
import { api, errorMessage } from '@/lib/api';
import { formatDate, money } from '@/lib/format';
import type { Booking, BookingStatus } from '@/lib/types';
import { useLoad } from '@/lib/use-load';

const statusNames: Record<BookingStatus, string> = {
  HELD: 'Waiting for payment',
  EXPIRED: 'Hold ended, not paid',
  PAID: 'Paid',
  REFUND_DUE: 'Full refund on the way',
  CANCELLED: 'Cancelled',
};

export default function BookingsPage() {
  const { data: bookings, error, reload } = useLoad<Booking[]>('/bookings');

  return (
    <>
      <BackLink href="/">All events</BackLink>
      <h1 className="text-3xl font-extrabold sm:text-4xl">My bookings</h1>
      {error && <ErrorMessage message={error} onRetry={reload} />}
      {!bookings && !error && <Loading text="Loading your bookings" />}
      {bookings?.length === 0 && (
        <Empty title="You have no bookings yet"><Link href="/" className="link">See the events on sale</Link></Empty>
      )}
      <ul className="mt-4 grid gap-4">
        {bookings?.map((booking) => <li key={booking.id}><BookingCard booking={booking} reload={reload} /></li>)}
      </ul>
    </>
  );
}

const statusLooks: Record<BookingStatus, string> = {
  HELD: 'bg-marigold',
  EXPIRED: 'bg-paper text-soft',
  PAID: 'bg-[#d9eee6]',
  REFUND_DUE: 'bg-[#fff1cc]',
  CANCELLED: 'bg-paper text-soft',
};

function BookingCard({ booking, reload }: { booking: Booking; reload: () => Promise<void> }) {
  const [cancelling, setCancelling] = useState(false);
  const refunded = booking.seats.reduce((total, seat) => total + seat.refund, 0);

  return (
    <article className="card">
      <div className="flex flex-wrap items-center gap-4">
        <DateBlock iso={booking.event.startsAt} />
        <div className="mr-auto">
          <h2 className="text-xl font-bold">{booking.event.name}</h2>
          <p className="text-soft">{formatDate(booking.event.startsAt)}</p>
        </div>
        <p className={`rounded-full px-4 py-1.5 font-semibold ${statusLooks[booking.status]}`}>{statusNames[booking.status]}</p>
      </div>
      <ul className="my-5 flex flex-wrap gap-2">
        {booking.seats.map((seat) => (
          <li key={seat.id} className="rounded-xl bg-paper px-3 py-1.5">
            {seat.cancelled ? <><s>{seat.label}</s> cancelled</> : <strong>{seat.label}</strong>}
            {seat.ticket && <span className="ml-2 font-mono text-sm">{seat.ticket}</span>}
          </li>
        ))}
      </ul>
      <p>Total {money(booking.price.payable)}{refunded > 0 && `, refunded ${money(refunded)}`}</p>
      <div className="mt-3 flex flex-wrap gap-3">
        {booking.status === 'HELD' && <Link href={`/checkout/${booking.id}`} className="button">Go to checkout</Link>}
        {booking.canCancel && !cancelling && (
          <button type="button" onClick={() => setCancelling(true)} className="button-quiet">Cancel seats</button>
        )}
      </div>
      {cancelling && (
        <CancelForm booking={booking} onClose={() => setCancelling(false)} onDone={async () => { await reload(); setCancelling(false); }} />
      )}
    </article>
  );
}

function CancelForm({ booking, onClose, onDone }: { booking: Booking; onClose: () => void; onDone: () => Promise<void> }) {
  const [chosen, setChosen] = useState<number[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const seats = booking.seats.filter((seat) => !seat.cancelled);
  const refund = seats.filter((seat) => chosen.includes(seat.id)).reduce((total, seat) => total + seat.refundNow, 0);

  async function cancel() {
    setSending(true);
    try {
      await api(`/bookings/${booking.id}/cancel`, { method: 'POST', body: { seatIds: chosen } });
      await onDone();
    } catch (problem) {
      setError(errorMessage(problem));
      setSending(false);
    }
  }

  return (
    <fieldset className="mt-4 border-t border-line pt-4">
      <legend className="float-left mb-2 w-full font-bold">Which seats do you want to cancel?</legend>
      <p className="clear-both text-soft">
        Right now you get back {booking.refundPercentNow}% of the seat price. The service fee and VAT are not refunded.
      </p>
      <div className="my-2 grid max-w-md">
        {seats.map((seat) => (
          <label key={seat.id} className="flex min-h-11 cursor-pointer items-center gap-3">
            <input
              type="checkbox" className="size-5 accent-leaf" checked={chosen.includes(seat.id)}
              onChange={(event) => setChosen(event.target.checked ? [...chosen, seat.id] : chosen.filter((id) => id !== seat.id))}
            />
            <strong>{seat.label}</strong> <span className="ml-auto tabular-nums">{money(seat.refundNow)} back</span>
          </label>
        ))}
      </div>
      {error && <p role="alert" className="mb-2 font-semibold text-alert">{error}</p>}
      <div className="flex flex-wrap gap-3">
        <button type="button" disabled={chosen.length === 0 || sending} onClick={cancel} className="button">
          {chosen.length === 0 ? 'Choose seats to cancel' : `Cancel ${chosen.length} and get ${money(refund)} back`}
        </button>
        <button type="button" onClick={onClose} className="button-quiet">Keep my seats</button>
      </div>
    </fieldset>
  );
}
