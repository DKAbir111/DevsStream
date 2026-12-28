# DevsStream: live event ticketing

Customers choose seats on a live map, hold them for 8 minutes, pay, and cancel for a refund.
Organizers manage events and read sales reports.

**Built with** NestJS, Next.js, TypeScript (strict), Prisma, PostgreSQL, Redis (sessions, cache, jobs, live updates), Docker Compose.

## Start

You need Docker with Docker Compose.

```
docker compose up
```

Open http://localhost:3000. The tables, users and the sample event are created by themselves.

| Role | Email | Password |
| --- | --- | --- |
| Customer | customer@example.com | password123 |
| Customer | customer2@example.com | password123 |
| Organizer | organizer@example.com | password123 |

`docker compose up` works without a `.env` file, because `docker-compose.yml` has default values **for local use only**.
For a real server, copy `.env.example` to `.env` and fill in your own secrets.

### Without Docker for the code

You need Node.js 24. PostgreSQL and Redis still run in Docker.

```
docker compose up -d postgres redis
cd backend
cp .env.example .env
npm ci
npx prisma migrate deploy
npm run seed
npm run start:dev       # API on port 4000
npm run start:worker    # in a second terminal
```

Then in a third terminal: `cd frontend && npm ci && npm run dev`.

## Tests and other commands

| Command | What it does |
| --- | --- |
| `docker compose run --rm tests` | Runs all backend tests with real PostgreSQL and Redis |
| `docker compose exec backend npm run generate:bookings` | Adds an event with 200,000 paid bookings to the dashboard |
| `docker compose exec backend npm run answers` | Prints every number in ANSWERS.md |
| `docker compose exec backend npm run explain` | Measures the report queries for PERFORMANCE.md |
| `cd frontend && npm ci && npm run test:browser` | Tests the running app in real Chrome (TC-21 with 30 seconds offline) and makes the screenshots |

The tests, `answers` and `explain` use their own databases. They never touch your data. The browser test uses the running app and adds test users and a closed test event.

## Architecture

```mermaid
flowchart LR
  browser[Next.js in the browser] -- REST and cookie --> api[NestJS API]
  browser <-- live seats, WebSocket --> api
  api -- all permanent data --> db[(PostgreSQL)]
  api -- sessions, cache, jobs, live updates --> redis[(Redis)]
  redis -- jobs --> worker[Worker]
  worker -- expire holds, create tickets --> db
  worker -- fake gateway: signed webhook --> api
```

PostgreSQL is the only place that decides who owns a seat. If Redis loses its data, people must sign in again, but no booking, payment or ticket is lost.

### Where is what

```
backend/
  prisma/schema.prisma        all tables
  prisma/migrations/          tables, database rules (checks, triggers) and report indexes
  src/holds/seat-rules.ts     lonely-seat rule (pure functions)
  src/holds/seat-locks.ts     row locks and the lock order
  src/holds/holds.service.ts  POST /holds
  src/pricing/                price_booking and refunds (pure functions)
  src/payments/               webhook, signature, fake gateway
  src/tickets/                creates tickets
  src/live/                   WebSocket and seat versions
  src/reports/                organizer reports
  src/worker.ts               background jobs
  test/                       tests, named after TC-01 to TC-22
frontend/
  app/                        pages
  components/                 seat map, booking panel, price table
  lib/use-live-seats.ts       keeps the seat map correct
  lib/server-time.ts          countdown with server time
```

## Database

```mermaid
erDiagram
  User ||--o{ events : organizes
  User ||--o{ bookings : makes
  events ||--o{ sections : has
  events ||--o{ promotions : has
  sections ||--o{ seat_rows : has
  seat_rows ||--o{ seats : has
  bookings ||--o{ booking_seats : contains
  seats ||--o{ booking_seats : "is booked in"
  bookings ||--o{ payments : "is paid by"
  bookings ||--o{ refunds : has
  booking_seats ||--o| tickets : gets
```

`webhook_events` stands alone, because it also stores webhooks for unknown payments.
A hold is not a separate table. It is a booking with status `HELD`.

**Rules the database protects by itself**

| Rule | How |
| --- | --- |
| A seat has only one owner | unique index `one_active_owner_per_seat` on `booking_seats (seat_id) WHERE active` |
| One hold per Idempotency-Key | unique `(user_id, idempotency_key)` |
| One ticket per seat of a booking | unique `tickets.booking_seat_id` |
| A webhook event is handled once | unique index `one_handling_per_webhook` |
| One open payment per booking | unique index `one_pending_payment_per_booking` |
| No zero or negative prices | `CHECK` rules on events, sections, seats, promotions and refunds |
| Only allowed status changes | trigger `check_booking_status` |
| Webhook history is never changed | trigger `keep_webhook_history` |

**Indexes for speed:** `holds_to_expire` and `tickets_to_create` for the worker, `bookings_by_user` for My bookings, and the report indexes explained in [PERFORMANCE.md](PERFORMANCE.md).

## Sign in: why sessions

The browser keeps a random token in a cookie. Redis keeps who the token belongs to (under a hash of the token).

- The cookie is `HttpOnly`, so JavaScript in the page cannot read it. It is `SameSite=Lax`, so other websites cannot use it to send requests.
- Signing out really ends the session. A JWT stays valid until it expires, unless you also keep a list of blocked tokens, and then you need Redis anyway.
- The WebSocket connection uses the same cookie, so there is only one way to check who you are.

Passwords are hashed with scrypt and a random salt.

## Decisions and trade-offs

The full answers are in [DECISIONS.md](DECISIONS.md).

- **Prisma, with SQL only where Prisma cannot do it.** Prisma gives us typed queries and migrations. Four things are SQL: row locks (`seat-locks.ts` and `holds.service.ts`), the three big reports (`report-queries.ts`), creating many rows at once (seats of a new event, test data), and database rules like triggers and partial unique indexes (`prisma/migrations`). The trade-off is that TypeScript does not check the columns in those queries. The tests do.
- **We lock whole seat rows.** Two customers in the same row wait for each other for a few milliseconds. In return the lonely-seat rule is always correct.
- **One version number per event.** It makes missed live updates easy to find. The trade-off is that all bookings of one event update the same database row for a moment.
- **The seat layout is cached in Redis, the seat status is not.** Old layout data is harmless. Old seat status would confuse customers.
- **Amounts in webhooks are BDT,** because the example in Appendix C has `7220` for a 7,220 BDT booking. Everything inside our system is poisha.
- **Revenue is the money received on that day.** Refunds are shown in the section report, and are not subtracted from old days.
- **Rejected webhooks are only logged.** TC-19 asks for no data changes, so only webhooks with a valid signature are saved in the history.
- **The seat map needs a sign in,** so REST and WebSocket have the same simple rule.

## Not finished

- Refunds are calculated and saved, but no money is sent. The fake gateway has no refund API.
- An organizer can change the name, venue, time and status of an event, but not its seats or prices after it is created.
- No live demo and no waiting list (both were bonus features).

## Photos

The photos in `frontend/images` were generated with AI (OpenAI Codex). They do not show a real venue or real people.

## Hours spent

TODO: write your real number of hours here.
