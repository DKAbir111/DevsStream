'use client';
import Image, { type StaticImageData } from 'next/image';
import Link from 'next/link';
import { DateBlock } from '@/components/date-block';
import { Empty, ErrorMessage, Loading } from '@/components/messages';
import heroPhoto from '@/images/hero.jpg';
import scarfPhoto from '@/images/scarf.jpg';
import ticketsPhoto from '@/images/tickets.jpg';
import twoSeatsPhoto from '@/images/two-seats.jpg';
import viewFromBack from '@/images/view-back.jpg';
import viewFromFront from '@/images/view-front.jpg';
import viewFromMiddle from '@/images/view-middle.jpg';
import { formatDate, formatDay, money } from '@/lib/format';
import type { EventSummary } from '@/lib/types';
import { useLoad } from '@/lib/use-load';

export default function HomePage() {
  const { data: events, error, reload } = useLoad<EventSummary[]>('/events');

  if (error) return <ErrorMessage message={error} onRetry={reload} />;
  if (!events) return <Loading text="Loading events" />;
  const [next, ...later] = events;
  if (!next) return <Empty title="No events on sale right now">Please come back later.</Empty>;

  return (
    <div className="grid gap-20 sm:gap-28">
      <Hero event={next} />
      <Places event={next} />
      <Steps event={next} />
      <Refunds />
      {later.length > 0 && <LaterEvents events={later} />}
    </div>
  );
}

function Hero({ event }: { event: EventSummary }) {
  return (
    <section className="relative flex min-h-[calc(100svh-6rem)] flex-col justify-end overflow-hidden rounded-3xl bg-black text-white sm:max-h-[52rem]">
      <Image
        src={heroPhoto} alt="A band with tabla, sitar, guitar and drums plays on a warmly lit stage"
        fill preload placeholder="blur" sizes="(min-width: 72rem) 70rem, 100vw" className="object-cover object-[76%_50%]"
      />
      <div className="absolute inset-0 bg-linear-to-t from-black/90 from-15% to-transparent to-60%" />
      <div className="relative flex flex-wrap items-end justify-between gap-x-10 gap-y-7 p-6 sm:p-12">
        <div>
          <h1 className="max-w-3xl text-5xl leading-[0.95] font-extrabold sm:text-7xl lg:text-8xl">{event.name}</h1>
          <p className="mt-5 text-lg sm:text-xl">{formatDate(event.startsAt)}, {event.venue}</p>
        </div>
        <div className="grid gap-3">
          <Link href={`/events/${event.id}`} className="button-light">Choose seats</Link>
          <p className="text-mist sm:text-center">from {money(event.priceFrom)}</p>
        </div>
      </div>
    </section>
  );
}

// price and view of each section
function Places({ event }: { event: EventSummary }) {
  const last = event.sections.length - 1;
  const viewFrom = (index: number) => (index === 0 ? viewFromFront : index === last ? viewFromBack : viewFromMiddle);
  return (
    <section aria-labelledby="places">
      <h2 id="places" className="text-3xl font-extrabold sm:text-5xl">Where do you want to sit?</h2>
      {event.earlyBird && (
        <p className="mt-3 text-lg text-soft">
          {event.earlyBird.sectionNames.join(' and ')} seats are {event.earlyBird.percentBps / 100}% cheaper before {formatDay(event.earlyBird.endsAt)}.
        </p>
      )}
      <ul className="mt-8 grid gap-x-5 gap-y-9 sm:grid-cols-3">
        {event.sections.map((section, index) => (
          <li key={section.name}>
            <Link href={`/events/${event.id}`} className="group block">
              <Photo src={viewFrom(index)} alt={`The stage seen from the ${section.name} seats`} zoom />
              <span className="mt-4 flex items-baseline justify-between gap-2">
                <span className="text-2xl font-bold group-hover:text-leaf">{section.name}</span>
                <span className="text-lg">{money(section.price)}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Steps({ event }: { event: EventSummary }) {
  const steps = [
    {
      photo: twoSeatsPhoto, alt: 'Two empty green velvet seats', title: '1. Pick your seats',
      text: 'The map is live. When someone takes a seat, you see it at once.',
    },
    {
      photo: scarfPhoto, alt: 'A scarf keeps a seat for someone', title: '2. Hold them',
      text: `They are yours for ${event.holdMinutes} minutes, and the price stays the same while you pay.`,
    },
    {
      photo: ticketsPhoto, alt: 'A hand with two tickets at the door of the hall', title: '3. Get your tickets',
      text: 'Pay, and your ticket codes appear on the same page. Show them at the door.',
    },
  ];
  return (
    <section aria-labelledby="steps">
      <h2 id="steps" className="text-3xl font-extrabold sm:text-5xl">Your seat in three steps</h2>
      <ol className="mt-8 grid gap-x-5 gap-y-9 sm:grid-cols-3">
        {steps.map((step) => (
          <li key={step.title}>
            <Photo src={step.photo} alt={step.alt} />
            <h3 className="mt-4 text-xl font-bold">{step.title}</h3>
            <p className="mt-1 max-w-xs text-soft">{step.text}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}

function Photo({ src, alt, zoom = false }: { src: StaticImageData; alt: string; zoom?: boolean }) {
  return (
    <span className="block overflow-hidden rounded-2xl">
      <Image
        src={src} alt={alt} placeholder="blur" sizes="(min-width: 72rem) 23rem, (min-width: 40rem) 33vw, 100vw"
        className={`w-full ${zoom ? 'transition-transform duration-700 group-hover:scale-105 motion-reduce:transition-none' : ''}`}
      />
    </span>
  );
}

function Refunds() {
  const rules = [
    { back: '90%', when: '3 days or more before the show' },
    { back: '50%', when: '1 to 3 days before' },
    { back: '0%', when: 'on the last day' },
  ];
  return (
    <section aria-labelledby="refunds" className="grid gap-8 border-t border-line pt-10 lg:grid-cols-[2fr_3fr]">
      <div>
        <h2 id="refunds" className="text-3xl font-extrabold sm:text-5xl">Plans change</h2>
        <p className="mt-3 max-w-sm">Cancel one seat or all of them in My bookings. You get back a part of the seat price. The service fee and VAT are not refunded.</p>
      </div>
      <dl className="grid gap-5 sm:grid-cols-3">
        {rules.map(({ back, when }) => (
          <div key={back} className="flex flex-col-reverse justify-end">
            <dt>{when}</dt>
            <dd className="text-5xl font-extrabold">{back}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function LaterEvents({ events }: { events: EventSummary[] }) {
  return (
    <section aria-labelledby="later">
      <h2 id="later" className="text-3xl font-extrabold sm:text-5xl">More evenings</h2>
      <ul className="mt-6 divide-y divide-line">
        {events.map((event) => (
          <li key={event.id}>
            <Link href={`/events/${event.id}`} className="group flex items-center gap-4 py-5">
              <DateBlock iso={event.startsAt} />
              <span className="min-w-0 flex-1">
                <span className="block text-xl font-bold group-hover:text-leaf">{event.name}</span>
                <span className="block text-soft">{event.venue}, {formatDate(event.startsAt)}</span>
              </span>
              <span className="hidden shrink-0 font-semibold sm:block">from {money(event.priceFrom)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
