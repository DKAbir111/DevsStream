import { expect, it } from 'vitest';
import { findLonelySeats } from '../src/holds/seat-rules.js';

// x = taken, . = free, ? = requested
function lonely(picture: string) {
  const row = [...picture].map((letter, index) => ({ id: index + 1, row: 'C', number: index + 1, taken: letter === 'x' }));
  const requested = new Set(row.filter((_, index) => picture[index] === '?').map((seat) => seat.id));
  return findLonelySeats(row, requested).flatMap((violation) => violation.seats);
}

it('blocks a seat left alone next to a wall or between taken seats', () => {
  expect(lonely('.?..')).toEqual(['C-1']);
  expect(lonely('x.?..')).toEqual(['C-2']);
  expect(lonely('??.??')).toEqual(['C-3']);
  expect(lonely('.??.?.....')).toEqual(['C-1', 'C-4']);
});

it('allows seats that leave nobody alone', () => {
  expect(lonely('????')).toEqual([]);
  expect(lonely('??..')).toEqual([]);
  expect(lonely('x?x.x')).toEqual([]); // already alone
});

it('D2: allows one seat of the last free pair', () => {
  expect(lonely('?.')).toEqual([]);
  expect(lonely('xx.?xx')).toEqual([]);
  expect(lonely('xx.?.xx')).toEqual(['C-3', 'C-5']);
});
