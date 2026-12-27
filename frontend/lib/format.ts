// 100 poisha = 1 BDT
export function money(poisha: number) {
  const digits = poisha % 100 === 0 ? 0 : 2;
  return `BDT ${(poisha / 100).toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
}

const dateTime = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Dhaka', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true,
});
export const formatDate = (iso: string) => dateTime.format(new Date(iso));

export const formatDay = (iso: string) =>
  new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Dhaka', day: 'numeric', month: 'long' }).format(new Date(iso));

export const minutesAndSeconds = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

// 2026-12-31, for date inputs
export const dhakaDay = (date: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka' }).format(date);

// Dhaka is always UTC+6
export const fromDhakaInput = (text: string) => `${text.slice(0, 16)}:00+06:00`;
export const toDhakaInput = (iso: string) => new Date(Date.parse(iso) + 6 * 60 * 60 * 1000).toISOString().slice(0, 16);

export const dayAndMonth = (iso: string) => {
  const part = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Dhaka', ...options }).format(new Date(iso));
  return { day: part({ day: 'numeric' }), month: part({ month: 'short' }) };
};
