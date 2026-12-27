'use client';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { type ReactNode, useEffect, useState } from 'react';
import { BackLink } from '@/components/back-link';
import { ErrorMessage, Loading } from '@/components/messages';
import { PriceTable } from '@/components/price-table';
import { Ticket } from '@/components/ticket';
import { api, errorMessage } from '@/lib/api';
import { formatDate, minutesAndSeconds, money } from '@/lib/format';
import { useSecondsLeft } from '@/lib/server-time';
import type { Booking } from '@/lib/types';
import { useLoad } from '@/lib/use-load';

export default function CheckoutPage() {
  const { id } = useParams<{ id: string }>();
  const { data: booking, error, reload } = useLoad<Booking>(`/bookings/${id}`);

  // check again every 2 seconds
  const waiting = booking !== null && isWaiting(booking);
  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(reload, 2000);
    return () => clearInterval(timer);
  }, [waiting, reload]);

  if (!booking) return error ? <><BackLink href="/bookings">My bookings</BackLink><ErrorMessage message={error} onRetry={reload} /></> : <Loading text="Loading your booking" />;
  return (
    <>
      {booking.status === 'HELD' || booking.status === 'EXPIRED' ? (
        <BackLink href={`/events/${booking.event.id}`}>Seat map</BackLink>
      ) : (
        <BackLink href="/bookings">My bookings</BackLink>
      )}
      <h1 className="text-3xl font-extrabold sm:text-4xl">{booking.event.name}</h1>
      <p className="text-soft">{formatDate(booking.event.startsAt)}, {booking.event.venue}</p>
      {error && <ErrorMessage message={error} onRetry={reload} />}
      <div className="mt-6 grid items-start gap-5 md:grid-cols-[3fr_2fr]">
        <section aria-label="Status" className={booking.status === 'PAID' ? '' : 'card'} aria-live="polite">
          <Status booking={booking} reload={reload} />
        </section>
        <section aria-label="Price" className="card">
          <h2 className="mb-2 text-lg font-bold">Seats {booking.seats.map((seat) => seat.label).join(', ')}</h2>
          <PriceTable price={booking.price} paid={booking.paidAt !== null} />
        </section>
      </div>
    </>
  );
}

function isWaiting(booking: Booking) {
  const paymentPending = booking.paymentStatus === 'PENDING';
  const ticketsMissing = booking.status === 'PAID' && booking.seats.some((seat) => !seat.cancelled && !seat.ticket);
  return ticketsMissing || (paymentPending && (booking.status === 'HELD' || booking.status === 'EXPIRED'));
}

function Status({ booking, reload }: { booking: Booking; reload: () => void }) {
  switch (booking.status) {
    case 'HELD':
      return <Held booking={booking} reload={reload} />;
    case 'EXPIRED':
      return <Expired booking={booking} />;
    case 'PAID':
      return <Paid booking={booking} />;
    case 'REFUND_DUE':
      return (
        <Message title="Your payment came too late">
          <p>Your {money(booking.price.payable)} arrived after the hold had ended, and another customer already has these seats.</p>
          <p>You will get the full amount back. You do not need to do anything.</p>
          <Link href={`/events/${booking.event.id}`} className="button w-fit">Choose other seats</Link>
        </Message>
      );
    case 'CANCELLED':
      return (
        <Message title="This booking is cancelled">
          <Link href="/bookings" className="link">See your refund in My bookings</Link>
        </Message>
      );
  }
}

function Held({ booking, reload }: { booking: Booking; reload: () => void }) {
  const router = useRouter();
  const seconds = useSecondsLeft(booking.expiresAt);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (seconds === 0) reload();
  }, [seconds, reload]);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (problem) {
      setError(errorMessage(problem));
      setBusy(false);
    }
  }
  const pay = () =>
    run(async () => {
      const { paymentRef } = await api<{ paymentRef: string }>(`/bookings/${booking.id}/payments`, { method: 'POST' });
      router.push(`/pay/${paymentRef}`);
    });
  const release = () =>
    run(async () => {
      await api(`/holds/${booking.id}`, { method: 'DELETE' });
      router.replace(`/events/${booking.event.id}`);
    });

  return (
    <Message title="Your seats are on hold">
      <div className="flex flex-wrap items-center gap-5">
        <Countdown seconds={seconds} total={(Date.parse(booking.expiresAt) - Date.parse(booking.createdAt)) / 1000} />
        <p className="max-w-52">left to pay. After that, other customers can take these seats.</p>
      </div>
      {booking.paymentStatus === 'PENDING' && (
        <p className="font-semibold">We are waiting for the payment company to confirm. This page updates by itself. If you did not finish the payment, you can continue it.</p>
      )}
      {booking.paymentStatus === 'FAILED' && <p role="alert" className="font-semibold text-alert">The payment failed and no money was taken. You can try again.</p>}
      {booking.paymentStatus === 'MISMATCH' && <p role="alert" className="font-semibold text-alert">The amount we received was not correct. The organizer can see the problem and will contact you. Please do not pay again.</p>}
      {error && <p role="alert" className="font-semibold text-alert">{error}</p>}
      <div className="flex flex-wrap gap-3">
        {booking.paymentStatus !== 'MISMATCH' && (
          <button type="button" onClick={pay} disabled={busy} className="button">
            {booking.paymentStatus === 'PENDING' ? 'Continue payment' : `Pay ${money(booking.price.payable)}`}
          </button>
        )}
        {booking.paymentStatus !== 'PENDING' && (
          <button type="button" onClick={release} disabled={busy} className="button-quiet">Give the seats back</button>
        )}
      </div>
    </Message>
  );
}

// ring gets shorter with time
function Countdown({ seconds, total }: { seconds: number; total: number }) {
  return (
    <div className="relative grid size-36 place-items-center">
      <svg aria-hidden viewBox="0 0 100 100" className="absolute inset-0 -rotate-90">
        <circle cx="50" cy="50" r="45" className="fill-none stroke-line" strokeWidth="6" />
        <circle
          cx="50" cy="50" r="45" pathLength="100" strokeDasharray={`${(100 * seconds) / total} 100`} strokeWidth="6"
          className={`fill-none ${seconds < 60 ? 'stroke-alert' : 'stroke-marigold'}`}
        />
      </svg>
      <span role="timer" aria-live="off" className="text-4xl font-extrabold tabular-nums">{minutesAndSeconds(seconds)}</span>
    </div>
  );
}

function Expired({ booking }: { booking: Booking }) {
  return (
    <Message title="Your hold has ended">
      <p>The time to pay is over, so other customers can book these seats again.</p>
      {booking.paymentStatus === 'PENDING' ? (
        <p className="font-semibold">Did you already pay? Please do not pay again. When the payment arrives, you get these seats if they are still free. If not, you get all your money back.</p>
      ) : (
        <p>You have not paid anything. Choose your seats again. They may still be free.</p>
      )}
      <Link href={`/events/${booking.event.id}`} className="button w-fit">Choose seats again</Link>
    </Message>
  );
}

function Paid({ booking }: { booking: Booking }) {
  return (
    <Message title="You are going!">
      <p>Your payment is confirmed. Show these ticket codes at the door.</p>
      <ul className="grid gap-3">
        {booking.seats.filter((seat) => !seat.cancelled).map((seat) => (
          <li key={seat.id}><Ticket seat={seat} eventName={booking.event.name} date={formatDate(booking.event.startsAt)} /></li>
        ))}
      </ul>
      <Link href="/bookings" className="link">See all my bookings</Link>
    </Message>
  );
}

function Message({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="grid gap-4">
      <h2 className="text-2xl font-bold">{title}</h2>
      {children}
    </div>
  );
}
