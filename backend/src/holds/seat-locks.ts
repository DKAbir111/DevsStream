import type { Transaction } from '../prisma/prisma.service.js';
import { Prisma } from '../generated/prisma/client.js';


// lock order: rows, booking, event
export async function lockRowsOfSeats(tx: Transaction, seatIds: number[]): Promise<number[]> {
  const rows = await tx.$queryRaw<{ id: number }[]>`
    SELECT id FROM seat_rows
    WHERE id IN (SELECT row_id FROM seats WHERE id IN (${Prisma.join(seatIds)}))
    ORDER BY id FOR UPDATE`;
  return rows.map((row) => row.id);
}

export async function lockBooking(tx: Transaction, bookingId: number): Promise<void> {
  await tx.$queryRaw`SELECT id FROM bookings WHERE id = ${bookingId} FOR UPDATE`;
}

// free seats of old holds
export async function releaseExpiredHolds(tx: Transaction, rowIds: number[], now: Date): Promise<number[]> {
  const expired = await tx.$queryRaw<{ id: number }[]>`
    SELECT id FROM bookings
    WHERE status = 'HELD' AND expires_at <= ${now} AND id IN (
      SELECT bs.booking_id FROM booking_seats bs JOIN seats s ON s.id = bs.seat_id
      WHERE s.row_id IN (${Prisma.join(rowIds)}) AND bs.active)
    ORDER BY id FOR UPDATE`;
  return expireBookings(
    tx,
    expired.map((booking) => booking.id),
  );
}

// returns the freed seat ids
export async function expireBookings(tx: Transaction, bookingIds: number[]): Promise<number[]> {
  if (bookingIds.length === 0) return [];
  await tx.booking.updateMany({ where: { id: { in: bookingIds } }, data: { status: 'EXPIRED' } });
  const seats = await tx.bookingSeat.updateManyAndReturn({
    where: { bookingId: { in: bookingIds }, active: true },
    data: { active: false },
    select: { seatId: true },
  });
  return seats.map((seat) => seat.seatId);
}
