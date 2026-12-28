'use client';
import { useEffect, useState } from 'react';
import { ErrorMessage, Loading } from '@/components/messages';
import { formatDate, money } from '@/lib/format';
import { useLoad } from '@/lib/use-load';

interface Page {
  bookings: { id: number; email: string; status: string; seats: string; payable: number; createdAt: string }[];
  nextCursor: string | null;
}

export function BookingList({ eventId, range }: { eventId: number; range: string }) {
  const [email, setEmail] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  // one cursor per opened page
  const [cursors, setCursors] = useState(['']);

  // search when typing stops
  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(email.trim());
      setCursors(['']);
    }, 300);
    return () => clearTimeout(timer);
  }, [email]);

  const query = new URLSearchParams(range);
  if (search) query.set('email', search);
  if (status) query.set('status', status);
  if (cursors.at(-1)) query.set('cursor', cursors.at(-1) ?? '');
  const { data: page, error, reload } = useLoad<Page>(`/organizer/events/${eventId}/reports/bookings?${query}`);

  return (
    <section className="card" aria-labelledby="booking-list">
      <h2 id="booking-list" className="text-xl font-bold">Bookings</h2>
      <div className="my-3 grid gap-3 sm:grid-cols-[2fr_1fr]">
        <label className="grid gap-1 font-semibold">
          Search by email
          <input type="search" value={email} onChange={(event) => setEmail(event.target.value)} className="field font-normal" />
        </label>
        <label className="grid gap-1 font-semibold">
          Status
          <select value={status} onChange={(event) => { setStatus(event.target.value); setCursors(['']); }} className="field font-normal">
            <option value="">All</option>
            {['PAID', 'HELD', 'EXPIRED', 'REFUND_DUE', 'CANCELLED'].map((name) => (
              <option key={name} value={name}>{name.replace('_', ' ').toLowerCase()}</option>
            ))}
          </select>
        </label>
      </div>
      {error && <ErrorMessage message={error} onRetry={reload} />}
      {!page && !error && <Loading text="Loading bookings" />}
      {page && (
        <>
          <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Booking table">
            <table className="table w-full tabular-nums">
              <thead><tr><th>Booking</th><th>Email</th><th>Seats</th><th>Status</th><th className="!text-right">Total</th><th>Created</th></tr></thead>
              <tbody>
                {page.bookings.map((booking) => (
                  <tr key={booking.id}>
                    <td>{booking.id}</td>
                    <td>{booking.email}</td>
                    <td>{booking.seats}</td>
                    <td className="whitespace-nowrap">{booking.status.replace('_', ' ').toLowerCase()}</td>
                    <td className="text-right">{money(booking.payable)}</td>
                    <td className="whitespace-nowrap">{formatDate(booking.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {page.bookings.length === 0 && <p className="py-6 text-center text-soft">No bookings match these filters.</p>}
          <div className="mt-3 flex items-center gap-3">
            <button type="button" disabled={cursors.length === 1} onClick={() => setCursors(cursors.slice(0, -1))} className="button-quiet">Newer</button>
            <span>Page {cursors.length}</span>
            <button type="button" disabled={!page.nextCursor} onClick={() => page.nextCursor && setCursors([...cursors, page.nextCursor])} className="button-quiet">Older</button>
          </div>
        </>
      )}
    </section>
  );
}
