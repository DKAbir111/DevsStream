import { Prisma } from '../generated/prisma/client.js';


// Dhaka time, not UTC
const startOf = (day: string) => Prisma.sql`(${day}::date::timestamp AT TIME ZONE 'Asia/Dhaka')`;
const endOf = (day: string) => Prisma.sql`((${day}::date + 1)::timestamp AT TIME ZONE 'Asia/Dhaka')`;

// days with no sales show 0
export const dailySales = (eventId: number, from: string, to: string) => Prisma.sql`
  SELECT to_char(day, 'YYYY-MM-DD') AS day, sales.bookings, sales.revenue
  FROM generate_series(${from}::date::timestamp, ${to}::date::timestamp, interval '1 day') AS day
  CROSS JOIN LATERAL (
    SELECT count(*)::int AS bookings, COALESCE(sum(payable), 0)::float8 AS revenue
    FROM bookings
    WHERE event_id = ${eventId}
      AND paid_at >= day AT TIME ZONE 'Asia/Dhaka'
      AND paid_at < (day + interval '1 day') AT TIME ZONE 'Asia/Dhaka'
  ) sales
  ORDER BY day`;

// seats sold and refunds per section
export const sectionSales = (eventId: number, from: string, to: string) => Prisma.sql`
  SELECT c.name, seats.total AS "totalSeats",
         COALESCE(sold.seats, 0) AS "soldSeats",
         round(COALESCE(sold.seats, 0) * 100.0 / seats.total, 2)::float8 AS occupancy,
         COALESCE(refunds.amount, 0) AS refunds
  FROM sections c
  JOIN (SELECT r.section_id, count(*)::int AS total FROM seat_rows r JOIN seats s ON s.row_id = r.id
        WHERE r.event_id = ${eventId} GROUP BY r.section_id) seats ON seats.section_id = c.id
  LEFT JOIN (SELECT section_id, count(*)::int AS seats FROM booking_seats
             WHERE event_id = ${eventId} AND active AND sold_at >= ${startOf(from)} AND sold_at < ${endOf(to)}
             GROUP BY section_id) sold ON sold.section_id = c.id
  LEFT JOIN (SELECT section_id, sum(refund)::float8 AS amount FROM booking_seats
             WHERE event_id = ${eventId} AND cancelled_at >= ${startOf(from)} AND cancelled_at < ${endOf(to)}
             GROUP BY section_id) refunds ON refunds.section_id = c.id
  WHERE c.event_id = ${eventId}
  ORDER BY c.sort_order`;

export interface BookingFilters {
  email?: string;
  status?: string;
  before?: { createdAt: string; id: number };
}

// newest first, next page starts after the last row
export function bookingList(eventId: number, from: string, to: string, filters: BookingFilters, limit: number) {
  const { email, status, before } = filters;
  const conditions = [
    Prisma.sql`b.event_id = ${eventId} AND b.created_at >= ${startOf(from)} AND b.created_at < ${endOf(to)}`,
  ];
  if (status) conditions.push(Prisma.sql`b.status = ${status}::"BookingStatus"`);
  if (email) conditions.push(Prisma.sql`u.email LIKE ${`%${escapeLike(email.toLowerCase())}%`}`);
  if (before) conditions.push(Prisma.sql`(b.created_at, b.id) < (${before.createdAt}::timestamptz, ${before.id}::int)`);

  return Prisma.sql`
    SELECT page.*, (
      SELECT string_agg(r.label || '-' || s.number, ', ' ORDER BY r.label, s.number)
      FROM booking_seats bs JOIN seats s ON s.id = bs.seat_id JOIN seat_rows r ON r.id = s.row_id
      WHERE bs.booking_id = page.id) AS seats
    FROM (
      SELECT b.id, u.email, b.status, b.payable, b.created_at AS "createdAt"
      FROM bookings b JOIN "User" u ON u.id = b.user_id
      WHERE ${Prisma.join(conditions, ' AND ')}
      ORDER BY b.created_at DESC, b.id DESC LIMIT ${limit}
    ) page
    ORDER BY page."createdAt" DESC, page.id DESC`;
}

// % and _ are special in LIKE
function escapeLike(text: string) {
  return text.replace(/[\\%_]/g, '\\$&');
}
