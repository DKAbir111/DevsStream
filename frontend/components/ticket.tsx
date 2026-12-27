import type { BookingSeat } from '@/lib/types';

export function Ticket({ seat, eventName, date }: { seat: BookingSeat; eventName: string; date: string }) {
  return (
    <div className="relative flex overflow-hidden rounded-2xl bg-ink text-white">
      <div className="min-w-0 flex-1 p-5">
        <p className="truncate text-lg font-bold">{eventName}</p>
        <p className="text-sm text-mist">{date}</p>
        <p className="mt-4 font-mono text-sm">{seat.ticket ?? 'Preparing your ticket'}</p>
      </div>
      <div className="grid w-28 content-center border-l-2 border-dashed border-soft text-center">
        <span className="text-3xl leading-none font-extrabold text-marigold">{seat.label}</span>
        <span className="mt-1 text-sm text-mist">{seat.section}</span>
      </div>
      <span aria-hidden className="absolute -top-3 right-[6.25rem] size-6 rounded-full bg-paper" />
      <span aria-hidden className="absolute right-[6.25rem] -bottom-3 size-6 rounded-full bg-paper" />
    </div>
  );
}
