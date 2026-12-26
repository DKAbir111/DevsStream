export interface SeatInRow {
  id: number;
  row: string;
  number: number;
  taken: boolean;
}

export interface Violation {
  rule: 'MAX_SEATS' | 'LONELY_SEAT';
  seats: string[];
  message: string;
}

export const seatLabel = (seat: { row: string; number: number }) => `${seat.row}-${seat.number}`;

export function checkMaxSeats(seatCount: number, max: number): Violation[] {
  if (seatCount <= max) return [];
  return [{ rule: 'MAX_SEATS', seats: [], message: `You can book at most ${max} seats at a time. You selected ${seatCount}.` }];
}

// no single empty seat left
export function findLonelySeats(row: SeatInRow[], requested: Set<number>, allowLastPair = true): Violation[] {
  const takenBefore = row.map((seat) => seat.taken);
  const takenAfter = row.map((seat) => seat.taken || requested.has(seat.id));

  const violations: Violation[] = [];
  row.forEach((seat, index) => {
    const becomesLonely = isLonely(takenAfter, index) && !isLonely(takenBefore, index);
    if (!becomesLonely) return;
    if (allowLastPair && freeBlockSize(takenBefore, index) === 2) return;

    const label = seatLabel(seat);
    violations.push({
      rule: 'LONELY_SEAT',
      seats: [label],
      message: `Seat ${label} would be left alone with no free seat beside it.`,
    });
  });
  return violations;
}

// wall = taken
const isTaken = (taken: boolean[], index: number) => taken[index] ?? true;

function isLonely(taken: boolean[], index: number) {
  return !isTaken(taken, index) && isTaken(taken, index - 1) && isTaken(taken, index + 1);
}

// count free seats together
function freeBlockSize(taken: boolean[], index: number) {
  let start = index;
  let end = index;
  while (!isTaken(taken, start - 1)) start--;
  while (!isTaken(taken, end + 1)) end++;
  return end - start + 1;
}
