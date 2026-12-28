# Decisions

## C1. Why locking only the requested seats is not enough

Row E is empty. A wants E-1 and E-2. B wants E-4 and E-5.

If we lock only the requested seats, A and B lock different seats, so nobody waits. Both read the row and see that E-3 still has a free neighbour. Both save. Now E-3 is alone, although each request was correct by itself.

The lonely-seat rule depends on the **whole row**, so we lock the whole row: `SELECT ... FROM seat_rows ... FOR UPDATE` in `seat-locks.ts`. Prisma has no function for row locks, so this is a small SQL query inside a Prisma transaction. The second customer waits, then reads the new state of the row, and gets a clear error. TC-06 tests this 20 times.

## D1. How we prevent selling a seat twice

We use two protections together:

1. **Row lock.** Before reading any seat status, a request locks the seat rows it needs. Requests for the same row run one after another.
2. **Unique index.** `one_active_owner_per_seat` allows only one active booking per seat. If somebody writes new code later and forgets the lock, PostgreSQL still refuses the second owner.

The lock gives good answers ("these seats are taken"). The index is the final guarantee.

To avoid deadlocks, all code takes its locks in the same order: seat rows by id, then bookings by id, then the event.

**Rejected: `SERIALIZABLE` transactions.** They would also be correct, but PostgreSQL stops conflicting transactions with an error, and we would have to retry them. When 50 people want the same seats, most of the work would be retries. Waiting for a short lock is simpler to understand.

## D2. One seat of the last pair

**We allow it.** If a group has exactly 2 free seats, a customer may buy one of them.

Blocking would mean that nobody who comes alone can buy these seats, and both could stay empty. One empty seat is better than two.

The exception is small. With 3 or more free seats, the customer can always take a seat at the side, so there the rule stays. That is why TC-02 and TC-03 still pass. The rule is in `seat-rules.ts` (`allowLastPair`).

## C2. Money

**Why not float?** Computers store decimals like 0.1 in binary, and most of them do not fit exactly. In JavaScript `0.1 + 0.2` is `0.30000000000000004`. A value that should be exactly half can be a tiny bit lower and round down. After many bookings the totals do not match. We use integer poisha and integer basis points, so nothing gets lost.

**TC-11 by hand** (in poisha):

- After discount: 448,800 − 35,904 = 412,896
- Service fee: 412,896 × 2.5% = 10,322.4, rounded to **10,322** (103.22 BDT). It is between the minimum of 4,000 and the maximum of 15,000.
- VAT: (412,896 + 10,322) × 5% = 21,160.9, rounded to **21,161** (211.61 BDT)
- Payable: 412,896 + 10,322 + 21,161 = 444,379, which is 4,443.79 BDT, rounded to **4,444 BDT**

## C3. The server crashes after saving the payment

1. The webhook saves the payment, the `PAID` status and the webhook history in **one transaction**. So the crash cannot leave half of it.
2. The gateway gets no answer and sends the same event again.
3. The new webhook finds the event id in the history. It saves a `DUPLICATE` line, changes nothing else, and answers 200.
4. The ticket job was never queued, but that is not a problem. The booking is `PAID` and its `tickets_issued_at` is empty. This is saved in PostgreSQL, so it cannot get lost.
5. Every 5 seconds the worker looks for exactly these bookings and creates the tickets.
6. If the job runs twice, `UNIQUE (booking_seat_id)` with `ON CONFLICT DO NOTHING` prevents double tickets.

The queue only makes tickets faster. It is not needed for correctness.

## D3. The payment comes one minute after the hold expired

**A. The seats are still free.** The customer gets them. The booking goes from `EXPIRED` to `PAID` and tickets are created. The customer wanted these seats and paid for them, so a refund would help nobody. The page shows "You are going!".

**B. Another customer has a seat now.** The new customer keeps it. The first booking becomes `REFUND_DUE`, a refund for the full amount is saved, and the organizer sees it on the dashboard. The page says that the payment came too late, that all the money comes back, and offers to choose other seats. If only some of the seats are taken, we also refund everything, because people want to sit together.

While we wait, the expired page says: "Did you already pay? Please do not pay again."

## D4. Booking statuses

| Status | Meaning | Can change to |
| --- | --- | --- |
| `HELD` | reserved, waiting for payment | `PAID`, `EXPIRED` |
| `EXPIRED` | time is over, or the customer gave the seats back | `PAID` (D3 A), `REFUND_DUE` (D3 B) |
| `PAID` | paid, some seats may be cancelled | `CANCELLED` |
| `REFUND_DUE` | paid too late, all money goes back | nothing |
| `CANCELLED` | all seats are cancelled | nothing |

The database trigger `check_booking_status` refuses every other change, no matter which code tries it. The services also lock the booking and check its status first, so the customer gets a clear message.

## D5. Seat map design

**Finding good seats on a small phone.** Three buttons at the top show each section with its price and the number of free seats. One section is open at a time. "Find best seats" picks free seats together that are closest to the stage and the middle, and never breaks the lonely-seat rule. By hand, the seats are 36 px and the row scrolls sideways. It starts in the middle, because the best seats are there. The row letter stays visible.

**What comes first.** Price and free seats, because most people choose by budget. Then the map. The chosen seats, the total and the Hold button always stay at the bottom of the screen.

**Not only colour.** Available seats show their number, your seats have a check mark, held seats have stripes and a clock, sold seats have a cross. Screen readers hear the same information.

**An idea we rejected: the full row without scrolling.** We measured it. With 15 seats on a 360 px screen, each seat is only 17.6 px wide. That is below the 24 px minimum of WCAG 2.2 and too small for a finger.

| Phone | Desktop |
| --- | --- |
| ![Seat map on a phone](docs/screenshots/seat-map-mobile.png) | ![Seat map on a desktop](docs/screenshots/seat-map-desktop.png) |

## D6. The browser misses 20 messages

1. **It notices.** Every change of an event has a version number: 41, 42, 43. If the browser has 41 and the next message is 62, something is missing. The server also repeats the newest version every 5 seconds, in case the last message was lost. After a reconnect the browser always assumes that it missed something.
2. **It loads.** The browser does not ask for the 20 messages. It asks for all taken seats with `GET /events/:id/seats`. That is one small answer, whether it missed 1 message or 1,000.
3. **It corrects the map.** The answer has the seats and the version of the same moment, because one `RepeatableRead` transaction reads both. The browser replaces its data and continues from that version. Older messages that arrive late are ignored. If a selected seat is gone, the customer sees which one.

The code is in `frontend/lib/use-live-seats.ts`.

## C4. Why page 5,000 is slow

`OFFSET 124975 LIMIT 25` does not jump to page 5,000. PostgreSQL must walk through 124,975 rows, throw them away, and return the next 25. An index gives the right order, but it does not know which entry is number 124,975. So every page is slower than the one before.

We remember the last booking of the page and ask for the next ones after it: `WHERE (created_at, id) < (last created_at, last id)`. The index goes directly to that place. In our measurement, page 5,000 took 125 ms with `OFFSET`, even with the index, and 1.1 ms with the cursor.

The trade-off is that you can only go to the next or the previous page, not directly to page 3,000. For that, the organizer has the date filter and the email search.

## D7. 20,000 customers in one minute

**What fails first: the single API process, because of the live updates.** Every seat change goes to every open seat map. With 20,000 viewers and 50 changes per second, that is 1,000,000 messages per second from one Node.js process. It uses only one CPU core, so it gets slow, and then normal requests become slow too.

**Second: the database connections.** Every new visitor loads the seat status from PostgreSQL. One API process has 20 connections. When many visitors come at once, requests wait in line.

**What I would do, in this order:**

1. **Send updates in groups.** Collect the changes of an event for 250 ms and send one message. This is a small change and has the biggest effect. Updates still arrive within 1 second.
2. **Cache the seat status in Redis for 1 second.** Then 20,000 visitors cause about one query per second. `POST /holds` still checks PostgreSQL, so nobody can buy a taken seat.
3. **Run several API processes** behind a load balancer. This already works, because sessions and live updates go through Redis.
4. **Add a waiting room** that lets in a limited number of people. It protects the seat locks when everyone wants the same rows.
5. **Add PgBouncer** when the API processes together need more connections than PostgreSQL allows.

Cheap changes come first. More servers come later, because they cost money every day.
