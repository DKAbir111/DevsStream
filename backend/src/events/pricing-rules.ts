import type { Transaction } from '../prisma/prisma.service.js';

export type EventRules = NonNullable<Awaited<ReturnType<typeof loadEventRules>>>;

export function loadEventRules(db: Transaction, eventId: number) {
  return db.event.findUnique({ where: { id: eventId }, include: { promotions: { orderBy: { code: 'asc' } } } });
}
