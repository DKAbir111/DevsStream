import { dayAndMonth } from '@/lib/format';

export function DateBlock({ iso }: { iso: string }) {
  const { day, month } = dayAndMonth(iso);
  return (
    <span aria-hidden className="grid size-16 shrink-0 content-center rounded-2xl bg-ink text-center text-white">
      <span className="text-2xl leading-none font-bold">{day}</span>
      <span className="text-sm leading-tight text-mist">{month}</span>
    </span>
  );
}
