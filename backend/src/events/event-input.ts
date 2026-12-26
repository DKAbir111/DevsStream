import { z } from 'zod';

const money = z.number().int().positive().max(40_000_000); // poisha
const date = z.iso.datetime({ offset: true }).transform((text) => new Date(text));
const status = z.enum(['DRAFT', 'ON_SALE', 'CLOSED']);

const promotionSchema = z.object({
  code: z.string().trim().min(1).max(20),
  kind: z.enum(['EARLY_BIRD', 'GROUP', 'COUPON']),
  percentBps: z.number().int().min(1).max(10000),
  sectionNames: z.array(z.string()).nullable().default(null),
  minSeats: z.number().int().positive().nullable().default(null),
  couponCode: z.string().trim().toUpperCase().min(1).max(50).nullable().default(null),
  minSubtotal: money.nullable().default(null),
  maxDiscount: money.nullable().default(null),
  endsAt: date.nullable().default(null),
});

export const newEventSchema = z.object({
  name: z.string().trim().min(1).max(200),
  venue: z.string().trim().min(1).max(200),
  startsAt: date,
  status: status.default('DRAFT'),
  maxSeats: z.number().int().min(1).max(50).default(6),
  sections: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(50),
        price: money,
        rows: z.array(z.string().trim().toUpperCase().min(1).max(10)).min(1).max(1000),
        seatsPerRow: z.number().int().min(1).max(500),
      }),
    )
    .min(1)
    .max(20),
  promotions: z.array(promotionSchema).max(10).default([]),
});
export type NewEvent = z.infer<typeof newEventSchema>;

export const updateEventSchema = newEventSchema.pick({ name: true, venue: true, startsAt: true }).extend({ status });
