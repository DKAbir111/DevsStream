'use client';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { BackLink } from '@/components/back-link';
import { BookingPanel } from '@/components/booking-panel';
import { HoldBanner } from '@/components/hold-banner';
import { ErrorMessage, Loading } from '@/components/messages';
import { SeatLegend, SeatMap } from '@/components/seat-map';
import { formatDate, formatDay, money } from '@/lib/format';
import type { EventLayout, Promotion } from '@/lib/types';
import { useLiveSeats } from '@/lib/use-live-seats';
import { useLoad } from '@/lib/use-load';
import { useSelection } from '@/lib/use-selection';

export default function SeatsPage() {
  const eventId = Number(useParams<{ id: string }>().id);
  const { data: event, error, reload } = useLoad<EventLayout>(`/events/${eventId}`);

  if (error) return <><BackLink href="/">All events</BackLink><ErrorMessage message={error} onRetry={reload} /></>;
  if (!event) return <Loading text="Loading the seat map" />;
  return <SeatSelection event={event} />;
}

function SeatSelection({ event }: { event: EventLayout }) {
  const { taken, connected } = useLiveSeats(event.id);
  const selection = useSelection(event, taken);
  const [openSection, setOpenSection] = useState(event.sections[0]?.id);

  return (
    <>
      <BackLink href="/">All events</BackLink>
      <h1 className="text-2xl font-extrabold sm:text-4xl">{event.name}</h1>
      <p className="text-soft">{formatDate(event.startsAt)}, {event.venue}</p>
      <Promotions promotions={event.promotions} />
      <HoldBanner />
      {!connected && (
        <p role="status" className="my-3 rounded-2xl border-2 border-dashed border-ink bg-white p-4 font-semibold">
          You are offline. Reconnecting. Seats may have changed, and the map will update by itself.
        </p>
      )}

      <div className="mt-4 grid gap-5 lg:mt-6 lg:grid-cols-[1fr_21rem]">
        <div className="min-w-0">
          <div className="grid grid-cols-3 gap-2 lg:hidden">
            {event.sections.map((section) => (
              <button
                key={section.id} type="button" aria-pressed={section.id === openSection}
                onClick={() => setOpenSection(section.id)}
                className="cursor-pointer rounded-2xl border border-line bg-white px-3 py-2.5 text-left leading-snug transition-colors aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:text-white"
              >
                <span className="block font-bold">{section.name}</span>
                <span className="block">{money(section.price)}</span>
                <span className="block text-sm">{countFree(section, taken)} left</span>
              </button>
            ))}
          </div>

          {!taken && <Loading text="Checking which seats are free" />}
          {taken && (
            <div className="card mt-3 px-1 sm:px-3 lg:mt-0">
              <Stage />
              {event.sections.map((section) => (
                <section key={section.id} aria-label={section.name} className={`pb-3 lg:pb-6 ${section.id === openSection ? '' : 'hidden lg:block'}`}>
                  <div className="flex flex-wrap items-center justify-between gap-2 px-3 pb-3">
                    <h2 className="hidden items-baseline gap-3 text-lg font-bold lg:flex">
                      {section.name} <span>{money(section.price)}</span>
                      <span className="font-normal text-soft">{countFree(section, taken)} left</span>
                    </h2>
                    <BestSeats maxSeats={event.maxSeats} onFind={(count) => selection.pickBest(section.id, count)} />
                  </div>
                  <SeatMap section={section} taken={taken} selected={selection.seatIds} onToggle={selection.toggle} />
                </section>
              ))}
              <div className="border-t border-line px-3 pt-5"><SeatLegend /></div>
            </div>
          )}
        </div>
        <BookingPanel event={event} selection={selection} />
      </div>
    </>
  );
}

function Stage() {
  return (
    <div className="mx-auto mb-2 w-4/5 max-w-lg lg:mb-6">
      <svg aria-hidden viewBox="0 0 400 26" className="w-full"><path d="M0 0 H400 Q200 50 0 0 Z" className="fill-ink" /></svg>
      <p className="text-center text-sm text-soft">Stage</p>
    </div>
  );
}

function Promotions({ promotions }: { promotions: Promotion[] }) {
  return (
    <ul className="mt-1 flex flex-wrap gap-x-5 text-sm sm:text-base">
      {promotions.map((promotion) => (
        <li key={promotion.kind}>
          <strong>{promotion.percentBps / 100}% off</strong>{' '}
          {promotion.kind === 'GROUP' ? `for ${promotion.minSeats} or more seats` : promotion.sectionNames?.join(' and ')}
          {promotion.endsAt && ` before ${formatDay(promotion.endsAt)}`}
        </li>
      ))}
    </ul>
  );
}

function BestSeats({ maxSeats, onFind }: { maxSeats: number; onFind: (count: number) => void }) {
  const [count, setCount] = useState(Math.min(2, maxSeats));
  return (
    <div className="flex items-center gap-2">
      <label className="flex items-center gap-2">
        Together
        <select value={count} onChange={(event) => setCount(Number(event.target.value))} className="min-h-11 rounded-full border border-[#7d9088] bg-white px-3">
          {Array.from({ length: maxSeats }, (_, index) => <option key={index}>{index + 1}</option>)}
        </select>
      </label>
      <button type="button" onClick={() => onFind(count)} className="button-quiet">Find best seats</button>
    </div>
  );
}

function countFree(section: EventLayout['sections'][number], taken: Map<number, unknown> | null) {
  if (!taken) return '…';
  return section.rows.reduce((total, row) => total + row.seats.filter((seat) => !taken.has(seat.id)).length, 0);
}
