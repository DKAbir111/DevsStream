
// money is in poisha
export interface User {
  id: number;
  email: string;
  name: string;
  role: 'CUSTOMER' | 'ORGANIZER';
}

export interface EventSummary {
  id: number;
  name: string;
  venue: string;
  startsAt: string;
  priceFrom: number;
  holdMinutes: number;
  sections: { name: string; price: number }[];
  earlyBird: { percentBps: number; sectionNames: string[]; endsAt: string } | null;
}

export type SeatStatus = 'AVAILABLE' | 'HELD' | 'SOLD';

export interface Section {
  id: number;
  name: string;
  price: number;
  rows: { label: string; seats: { id: number; number: number }[] }[];
}

export interface Promotion {
  kind: 'EARLY_BIRD' | 'GROUP';
  percentBps: number;
  sectionNames: string[] | null;
  minSeats: number | null;
  endsAt: string | null;
}

export interface EventLayout {
  id: number;
  name: string;
  venue: string;
  startsAt: string;
  status: 'DRAFT' | 'ON_SALE' | 'CLOSED';
  maxSeats: number;
  holdMinutes: number;
  promotions: Promotion[];
  sections: Section[];
}

export interface Price {
  gross: number;
  earlyBird: number;
  subtotal: number;
  discount: number;
  discountCode: string | null;
  serviceFee: number;
  vat: number;
  payable: number;
  couponMessage?: string | null;
}

export interface BookingSeat {
  id: number;
  label: string;
  section: string;
  price: number;
  netPrice: number;
  cancelled: boolean;
  refund: number;
  refundNow: number;
  ticket: string | null;
}

export type BookingStatus = 'HELD' | 'EXPIRED' | 'PAID' | 'REFUND_DUE' | 'CANCELLED';

export interface Booking {
  id: number;
  status: BookingStatus;
  event: { id: number; name: string; venue: string; startsAt: string };
  coupon: string | null;
  price: Price;
  createdAt: string;
  expiresAt: string;
  paidAt: string | null;
  paymentStatus: 'PENDING' | 'SUCCEEDED' | 'FAILED' | 'MISMATCH' | 'REFUND_DUE' | null;
  seats: BookingSeat[];
  canCancel: boolean;
  refundPercentNow: number;
}
