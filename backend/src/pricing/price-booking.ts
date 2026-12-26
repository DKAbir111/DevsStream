import { percentOf, roundToTaka } from './money.js';

export interface SeatToPrice {
  id: number;
  row: string;
  number: number;
  section: string;
  price: number;
}

export interface Promotion {
  code: string;
  kind: 'EARLY_BIRD' | 'GROUP' | 'COUPON';
  percentBps: number;
  sectionNames: string[] | null;
  minSeats: number | null;
  couponCode: string | null;
  minSubtotal: number | null;
  maxDiscount: number | null;
  endsAt: Date | null;
}

export interface Charges {
  serviceFeeBps: number;
  serviceFeeMin: number;
  serviceFeeMax: number;
  vatBps: number;
}

export interface PricedSeat extends SeatToPrice {
  earlyBird: number;
  netPrice: number;
}

export interface Price {
  gross: number;
  earlyBird: number;
  subtotal: number;
  groupDiscount: number;
  couponDiscount: number;
  discount: number; // the bigger one
  discountCode: string | null;
  couponMessage: string | null;
  serviceFee: number;
  vat: number;
  payable: number;
  seats: PricedSeat[];
}

// same input = same price
export function priceBooking(
  seats: SeatToPrice[],
  promotions: Promotion[],
  coupon: string | null,
  at: Date,
  charges: Charges,
): Price {
  const active = promotions.filter((promotion) => !promotion.endsAt || at < promotion.endsAt);

  const earlyBirdRule = active.find((promotion) => promotion.kind === 'EARLY_BIRD');
  const seatsAfterEarlyBird = [...seats].sort(byRowAndNumber).map((seat) => {
    const hasEarlyBird = earlyBirdRule?.sectionNames?.includes(seat.section) ?? false;
    const earlyBird = earlyBirdRule && hasEarlyBird ? percentOf(seat.price, earlyBirdRule.percentBps) : 0;
    return { ...seat, earlyBird, subtotal: seat.price - earlyBird };
  });
  const gross = sum(seats.map((seat) => seat.price));
  const earlyBird = sum(seatsAfterEarlyBird.map((seat) => seat.earlyBird));
  const subtotal = gross - earlyBird;

  const groupRule = active.find((promotion) => promotion.kind === 'GROUP');
  const groupDiscount =
    groupRule && seats.length >= (groupRule.minSeats ?? 0) ? percentOf(subtotal, groupRule.percentBps) : 0;

  const couponResult = checkCoupon(coupon, promotions, subtotal, at);
  const couponDiscount = couponResult.discount;

  const couponWins = couponDiscount > groupDiscount;
  const discount = couponWins ? couponDiscount : groupDiscount;
  let discountCode: string | null = null;
  if (couponWins) discountCode = couponResult.code;
  else if (groupDiscount > 0) discountCode = groupRule?.code ?? null;

  let couponMessage = couponResult.message;
  if (couponDiscount > 0 && !couponWins) couponMessage = 'The group discount is better, so we used that instead';

  const afterDiscount = subtotal - discount;
  const fee = percentOf(afterDiscount, charges.serviceFeeBps);
  const serviceFee = Math.min(Math.max(fee, charges.serviceFeeMin), charges.serviceFeeMax);
  const vat = percentOf(afterDiscount + serviceFee, charges.vatBps);
  const payable = roundToTaka(afterDiscount + serviceFee + vat);

  const shares = splitDiscount(
    discount,
    seatsAfterEarlyBird.map((seat) => seat.subtotal),
  );
  const pricedSeats = seatsAfterEarlyBird.map(({ subtotal: seatSubtotal, ...seat }, index) => ({
    ...seat,
    netPrice: seatSubtotal - (shares[index] ?? 0),
  }));

  return {
    gross,
    earlyBird,
    subtotal,
    groupDiscount,
    couponDiscount,
    discount,
    discountCode,
    couponMessage,
    serviceFee,
    vat,
    payable,
    seats: pricedSeats,
  };
}

function checkCoupon(coupon: string | null, promotions: Promotion[], subtotal: number, at: Date) {
  const refuse = (message: string | null) => ({ discount: 0, code: null, message });
  if (!coupon) return refuse(null);

  const rule = promotions.find((promotion) => promotion.kind === 'COUPON' && promotion.couponCode === coupon);
  if (!rule) return refuse('This coupon code does not exist');
  if (rule.endsAt && at >= rule.endsAt) return refuse('This coupon has expired');

  const minSubtotal = rule.minSubtotal ?? 0;
  if (subtotal < minSubtotal) return refuse(`This coupon needs a subtotal of at least ${minSubtotal / 100} BDT`);

  const discount = Math.min(percentOf(subtotal, rule.percentBps), rule.maxDiscount ?? Infinity);
  return { discount, code: rule.code, message: 'Coupon applied' };
}

function splitDiscount(discount: number, prices: number[]): number[] {
  const total = sum(prices);
  const shares = prices.map((price) => Math.floor((discount * price) / total));
  let left = discount - sum(shares);

  const order = prices
    .map((price, index) => ({ index, remainder: (discount * price) % total }))
    .sort((a, b) => b.remainder - a.remainder);
  for (const { index } of order) {
    if (left === 0) break;
    shares[index] = (shares[index] ?? 0) + 1;
    left--;
  }
  return shares;
}

function byRowAndNumber(a: SeatToPrice, b: SeatToPrice) {
  if (a.row !== b.row) return a.row < b.row ? -1 : 1;
  return a.number - b.number;
}

function sum(numbers: number[]) {
  return numbers.reduce((total, number) => total + number, 0);
}
