'use client';
import { type KeyboardEvent, useEffect, useRef, useState } from 'react';
import { money } from '@/lib/format';
import type { SeatStatus, Section } from '@/lib/types';

interface Props {
  section: Section;
  taken: Map<number, SeatStatus>;
  selected: Set<number>;
  onToggle: (seatId: number) => void;
}

// arrow keys move between seats
export function SeatMap({ section, taken, selected, onToggle }: Props) {
  const scroller = useRef<HTMLDivElement>(null);
  const [focusedSeat, setFocusedSeat] = useState(section.rows[0]?.seats[0]?.id);

  // start in the middle on small screens
  useEffect(() => {
    const element = scroller.current;
    if (!element) return;
    const center = () => {
      element.scrollLeft = (element.scrollWidth - element.clientWidth) / 2;
    };
    const observer = new ResizeObserver(center);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  function moveFocus(event: KeyboardEvent, rowIndex: number, seatIndex: number) {
    const moves: Record<string, [number, number]> = {
      ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0],
    };
    const move = moves[event.key];
    if (!move) return;
    event.preventDefault();
    const next = section.rows[rowIndex + move[0]]?.seats[seatIndex + move[1]];
    if (!next) return;
    setFocusedSeat(next.id);
    document.getElementById(`seat-${next.id}`)?.focus();
  }

  return (
    <div ref={scroller} className="overflow-x-auto pt-2 pb-3">
      <div role="group" aria-label={`${section.name} seats. Use the arrow keys to move.`} className="mx-auto w-max pr-3">
        {section.rows.map((row, rowIndex) => (
          <div key={row.label} className="flex items-center gap-1 py-0.5">
            <span className="sticky left-0 z-10 w-8 bg-white py-2 text-center font-semibold text-soft">{row.label}</span>
            {row.seats.map((seat, seatIndex) => (
              <Seat
                key={seat.id}
                id={seat.id}
                number={seat.number}
                name={`${row.label}-${seat.number}, ${section.name}, ${money(section.price)}`}
                status={taken.get(seat.id) ?? 'AVAILABLE'}
                selected={selected.has(seat.id)}
                focusable={focusedSeat === seat.id}
                onClick={() => onToggle(seat.id)}
                onFocus={() => setFocusedSeat(seat.id)}
                onKeyDown={(event) => moveFocus(event, rowIndex, seatIndex)}
              />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

interface SeatProps {
  id: number;
  number: number;
  name: string;
  status: SeatStatus;
  selected: boolean;
  focusable: boolean;
  onClick: () => void;
  onFocus: () => void;
  onKeyDown: (event: KeyboardEvent) => void;
}

function Seat({ id, number, name, status, selected, focusable, onClick, onFocus, onKeyDown }: SeatProps) {
  const free = status === 'AVAILABLE';
  const statusText = selected ? 'selected' : { AVAILABLE: 'available', HELD: 'on hold', SOLD: 'sold' }[status];
  return (
    <button
      type="button"
      id={`seat-${id}`}
      aria-label={`${name}, ${statusText}`}
      aria-pressed={selected}
      aria-disabled={!free}
      tabIndex={focusable ? 0 : -1}
      onClick={() => free && onClick()}
      onFocus={onFocus}
      onKeyDown={onKeyDown}
      className={`${seatLook(status, selected)} ${free ? 'cursor-pointer' : 'cursor-not-allowed'}`}
    >
      <SeatContent status={status} selected={selected} number={number} />
    </button>
  );
}

// not only colour, also a sign
function seatLook(status: SeatStatus, selected: boolean) {
  const base = 'relative grid size-9 shrink-0 place-items-center rounded-t-xl rounded-b-md border text-sm font-semibold transition-colors';
  if (selected) return `${base} border-marigold bg-marigold font-extrabold`;
  if (status === 'SOLD') return `${base} border-transparent bg-[#e6ebe8] text-soft`;
  if (status === 'HELD') return `${base} stripes border-dashed border-soft`;
  return `${base} border-[#6f9a8c] bg-white hover:border-leaf hover:bg-[#e3f1ec]`;
}

function SeatContent({ status, selected, number }: { status: SeatStatus; selected: boolean; number: number | string }) {
  if (selected) {
    return (
      <>
        {number}
        <span aria-hidden className="absolute -top-1.5 -right-1.5 grid size-4 place-items-center rounded-full bg-ink text-[10px] text-white">✓</span>
      </>
    );
  }
  if (status === 'SOLD') return <span aria-hidden>✕</span>;
  if (status === 'HELD') {
    return (
      <svg aria-hidden viewBox="0 0 16 16" className="size-4 rounded-full bg-white">
        <circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor" strokeWidth="1.8" />
        <path d="M8 4.5V8l2.5 1.5" fill="none" stroke="currentColor" strokeWidth="1.8" />
      </svg>
    );
  }
  return <>{number}</>;
}

export function SeatLegend() {
  const items: { name: string; status: SeatStatus; selected: boolean }[] = [
    { name: 'Available', status: 'AVAILABLE', selected: false },
    { name: 'Your choice', status: 'AVAILABLE', selected: true },
    { name: 'On hold', status: 'HELD', selected: false },
    { name: 'Sold', status: 'SOLD', selected: false },
  ];
  return (
    <ul aria-label="What the seats mean" className="flex flex-wrap justify-center gap-x-5 gap-y-2 text-sm text-soft">
      {items.map((item) => (
        <li key={item.name} className="flex items-center gap-2">
          <span aria-hidden className={`${seatLook(item.status, item.selected)} scale-75`}>
            <SeatContent status={item.status} selected={item.selected} number="7" />
          </span>
          {item.name}
        </li>
      ))}
    </ul>
  );
}
