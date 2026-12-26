import { describe, expect, it } from 'vitest';
import { priceBooking, type SeatToPrice } from '../src/pricing/price-booking.js';
import { winterConcert } from '../src/scripts/sample-event.js';

const charges = { serviceFeeBps: 250, serviceFeeMin: 4000, serviceFeeMax: 15000, vatBps: 500 };
const lastSecondOf2026 = new Date('2026-12-31T23:59:59+06:00');
const newYear = new Date('2027-01-01T00:00:00+06:00');

const X = 'C-1 C-2 G-1 G-2 G-3';
const Y = 'A-1 A-2 A-3 A-4 A-5 A-6';
const Z = 'H-1 H-2 H-3 H-4';

function price(labels: string, at: Date, coupon: string | null = 'STAGE15') {
  const seats = labels.split(' ').map((label, id): SeatToPrice => {
    const [row = '', number] = label.split('-');
    const section = winterConcert.sections.find((item) => item.rows.includes(row));
    if (!section) throw new Error(`Unknown row ${row}`);
    return { id, row, number: Number(number), section: section.name, price: section.price };
  });
  return priceBooking(seats, winterConcert.promotions, coupon, at, charges);
}

describe('pricing (amounts are in poisha)', () => {
  it('TC-08: X just before the new year, the coupon wins', () => {
    expect(price(X, lastSecondOf2026)).toMatchObject({
      earlyBird: 99_900, subtotal: 732_600, couponDiscount: 60_000, groupDiscount: 58_608,
      discount: 60_000, discountCode: 'P3', serviceFee: 15_000, vat: 34_380, payable: 722_000,
    });
  });

  it('TC-09: X at midnight, the group discount wins', () => {
    expect(price(X, newYear)).toMatchObject({
      earlyBird: 0, subtotal: 832_500, discount: 66_600, discountCode: 'P2',
      serviceFee: 15_000, vat: 39_045, payable: 819_900,
    });
  });

  it('TC-10: Y at midnight', () => {
    expect(price(Y, newYear)).toMatchObject({ discount: 168_000, discountCode: 'P2', vat: 97_350, payable: 2_044_400 });
  });

  it('TC-11: Z is too cheap for the coupon', () => {
    const result = price(Z, lastSecondOf2026);
    expect(result).toMatchObject({
      subtotal: 448_800, couponDiscount: 0, discount: 35_904, discountCode: 'P2',
      serviceFee: 10_322, vat: 21_161, payable: 444_400,
    });
    expect(result.couponMessage).toContain('at least 5000 BDT');
  });

  it('TC-12: net prices of TC-08', () => {
    const { seats, subtotal, discount } = price(X, lastSecondOf2026);
    expect(seats.map((seat) => seat.netPrice)).toEqual([181_783, 181_784, 103_011, 103_011, 103_011]);
    expect(seats.reduce((sum, seat) => sum + seat.netPrice, 0)).toBe(subtotal - discount);
  });

  it('gives the same result when the seats come in another order', () => {
    expect(price('G-3 C-2 G-1 C-1 G-2', newYear)).toMatchObject({ payable: 819_900 });
  });

  it('uses the coupon until its last second only', () => {
    expect(price('A-1 A-2', new Date('2027-01-09T23:59:59+06:00')).discountCode).toBe('P3');
    expect(price('A-1 A-2', new Date('2027-01-10T00:00:00+06:00')).discountCode).toBeNull();
  });

  it('prefers the group discount when both discounts are equal', () => {
    const promotions = winterConcert.promotions.map((rule) => (rule.kind === 'COUPON' ? { ...rule, percentBps: 800 } : rule));
    const seats = [1, 2, 3, 4].map((id) => ({ id, row: 'G', number: id, section: 'SILVER', price: 127_500 }));
    const result = priceBooking(seats, promotions, 'STAGE15', newYear, charges);
    expect(result.couponDiscount).toBe(result.groupDiscount);
    expect(result.discountCode).toBe('P2');
  });
});
