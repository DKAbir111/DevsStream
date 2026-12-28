'use client';
import Link from 'next/link';
import { useState } from 'react';
import { BookingList } from '@/components/organizer/booking-list';
import { EditEvent } from '@/components/organizer/edit-event';
import { DailySales, PaymentProblems, Sections } from '@/components/organizer/reports';
import { Empty, ErrorMessage, Loading } from '@/components/messages';
import { dhakaDay } from '@/lib/format';
import { useLoad } from '@/lib/use-load';

export interface OrganizerEvent {
  id: number;
  name: string;
  venue: string;
  startsAt: string;
  status: 'DRAFT' | 'ON_SALE' | 'CLOSED';
}

const DAY = 24 * 60 * 60 * 1000;

export default function OrganizerPage() {
  const { data: events, error, reload } = useLoad<OrganizerEvent[]>('/organizer/events');
  const [eventId, setEventId] = useState<number | null>(null);
  const [from, setFrom] = useState(() => dhakaDay(new Date(Date.now() - 29 * DAY)));
  const [to, setTo] = useState(() => dhakaDay(new Date()));

  if (!events) return error ? <ErrorMessage message={error} onRetry={reload} /> : <Loading text="Loading your events" />;
  const event = events.find((item) => item.id === eventId) ?? events[0];
  const validRange = from !== '' && to !== '' && from <= to;
  const range = `from=${from}&to=${to}`;

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-extrabold sm:text-4xl">Sales</h1>
        <Link href="/organizer/new" className="button-quiet">New event</Link>
      </div>
      {!event && <Empty title="You have no events yet"><Link href="/organizer/new" className="link">Create your first event</Link></Empty>}
      {event && (
        <>
          <div className="mt-4 grid gap-3 sm:grid-cols-[2fr_1fr_1fr]">
            <label className="grid gap-1 font-semibold">
              Event
              <select value={event.id} onChange={(change) => setEventId(Number(change.target.value))} className="field font-normal">
                {events.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            </label>
            <label className="grid gap-1 font-semibold">
              From
              <input type="date" value={from} max={to} onChange={(change) => setFrom(change.target.value)} className="field font-normal" />
            </label>
            <label className="grid gap-1 font-semibold">
              To
              <input type="date" value={to} min={from} onChange={(change) => setTo(change.target.value)} className="field font-normal" />
            </label>
          </div>
          {!validRange && <ErrorMessage message="Please choose a first day that is before the last day." />}
          {validRange && (
            <div key={`${event.id} ${range}`} className="mt-5 grid gap-5">
              <PaymentProblems eventId={event.id} />
              <div className="grid items-start gap-5 lg:grid-cols-2">
                <DailySales eventId={event.id} range={range} />
                <Sections eventId={event.id} range={range} />
              </div>
              <BookingList eventId={event.id} range={range} />
            </div>
          )}
          <EditEvent key={event.id} event={event} onSaved={reload} />
        </>
      )}
    </>
  );
}
