import type { NewEvent } from '../events/event-input.js';

const empty = { sectionNames: null, minSeats: null, couponCode: null, minSubtotal: null, maxDiscount: null, endsAt: null };

// prices are in poisha
export const winterConcert: NewEvent = {
  name: 'Dhaka Winter Concert',
  venue: 'Dhaka',
  startsAt: new Date('2027-01-15T19:00:00+06:00'),
  status: 'ON_SALE',
  maxSeats: 6,
  sections: [
    { name: 'VIP', price: 350_000, rows: ['A', 'B'], seatsPerRow: 10 },
    { name: 'GOLD', price: 225_000, rows: ['C', 'D', 'E', 'F'], seatsPerRow: 12 },
    { name: 'SILVER', price: 127_500, rows: ['G', 'H', 'J', 'K', 'L', 'M'], seatsPerRow: 15 },
  ],
  promotions: [
    // 12% off GOLD and SILVER
    { ...empty, code: 'P1', kind: 'EARLY_BIRD', percentBps: 1200, sectionNames: ['GOLD', 'SILVER'], endsAt: new Date('2027-01-01T00:00:00+06:00') },
    // 8% off for 4 or more seats
    { ...empty, code: 'P2', kind: 'GROUP', percentBps: 800, minSeats: 4 },
    // 15% off with coupon
    { ...empty, code: 'P3', kind: 'COUPON', percentBps: 1500, couponCode: 'STAGE15', minSubtotal: 500_000, maxDiscount: 60_000, endsAt: new Date('2027-01-10T00:00:00+06:00') },
  ],
};
