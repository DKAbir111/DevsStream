'use client';
import { ErrorMessage, Loading } from '@/components/messages';
import { formatDate, money } from '@/lib/format';
import { useLoad } from '@/lib/use-load';

interface Props {
  eventId: number;
  range: string;
}

export function DailySales({ eventId, range }: Props) {
  const { data: days, error, reload } = useLoad<{ day: string; bookings: number; revenue: number }[]>(
    `/organizer/events/${eventId}/reports/daily-sales?${range}`,
  );
  const bookings = days?.reduce((total, day) => total + day.bookings, 0) ?? 0;
  const revenue = days?.reduce((total, day) => total + day.revenue, 0) ?? 0;

  return (
    <section className="card" aria-labelledby="daily-sales">
      <h2 id="daily-sales" className="text-xl font-bold">Daily sales</h2>
      {error && <ErrorMessage message={error} onRetry={reload} />}
      {!days && !error && <Loading text="Loading sales" />}
      {days && (
        <>
          <p className="mt-1 text-4xl font-extrabold tabular-nums">{money(revenue)}</p>
          <p className="mb-3 text-soft">From {bookings.toLocaleString('en-US')} {bookings === 1 ? 'booking' : 'bookings'}. Days are Dhaka days, newest first.</p>
          <div className="max-h-96 overflow-auto" tabIndex={0} role="region" aria-label="Sales of each day">
            <table className="table w-full tabular-nums">
              <thead className="sticky top-0 bg-white"><tr><th>Day</th><th className="!text-right">Bookings</th><th className="!text-right">Revenue</th></tr></thead>
              <tbody>
                {days.toReversed().map((day) => (
                  <tr key={day.day}>
                    <td className="whitespace-nowrap">{day.day}</td>
                    <td className="text-right">{day.bookings.toLocaleString('en-US')}</td>
                    <td className="text-right">{money(day.revenue)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}

export function Sections({ eventId, range }: Props) {
  const { data: sections, error, reload } = useLoad<
    { name: string; totalSeats: number; soldSeats: number; occupancy: number; refunds: number }[]
  >(`/organizer/events/${eventId}/reports/sections?${range}`);

  return (
    <section className="card" aria-labelledby="sections">
      <h2 id="sections" className="text-xl font-bold">Sections</h2>
      {error && <ErrorMessage message={error} onRetry={reload} />}
      {!sections && !error && <Loading text="Loading sections" />}
      {sections && (
        <div className="overflow-x-auto">
          <table className="table w-full tabular-nums">
            <thead><tr><th>Section</th><th className="!text-right">Sold</th><th className="!text-right">Occupancy</th><th className="!text-right">Refunds</th></tr></thead>
            <tbody>
              {sections.map((section) => (
                <tr key={section.name}>
                  <td className="font-semibold">{section.name}</td>
                  <td className="text-right">{section.soldSeats.toLocaleString('en-US')} of {section.totalSeats.toLocaleString('en-US')}</td>
                  <td className="text-right">{section.occupancy.toFixed(2)}%</td>
                  <td className="text-right">{money(section.refunds)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

// wrong or late payments
export function PaymentProblems({ eventId }: { eventId: number }) {
  const { data: problems, error, reload } = useLoad<
    { id: number; bookingId: number; email: string; amount: number; problem: string; createdAt: string }[]
  >(`/organizer/events/${eventId}/reports/payment-problems`);

  if (error) return <ErrorMessage message={error} onRetry={reload} />;
  if (!problems || problems.length === 0) return null;
  return (
    <section className="card border-alert" aria-labelledby="problems">
      <h2 id="problems" className="text-xl font-bold">Payments that need your attention</h2>
      <ul className="mt-2 grid gap-3">
        {problems.map((item) => (
          <li key={item.id}>
            <strong>Booking {item.bookingId}, {item.email}, {money(item.amount)}</strong>
            <span className="block">{item.problem}</span>
            <span className="block text-sm text-soft">{formatDate(item.createdAt)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
