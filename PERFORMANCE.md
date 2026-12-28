# Performance

Measured with 200,000 paid bookings (300,000 booked seats, 20,000 customers) in PostgreSQL 17 in Docker (4 CPUs, 3 GB memory) on an Apple Silicon laptop. Every query runs twice and we use the second run, so the data is already cached by PostgreSQL or the operating system in both cases.

Repeat it with `docker compose exec backend npm run explain`. The complete output is in [docs/explain-output.txt](docs/explain-output.txt). Your numbers will be a little different.

## Result

| Query | Before | After |
| --- | ---: | ---: |
| Daily sales, 92 days | 146 ms | 36 ms |
| Daily sales, 7 days | 31 ms | 2.9 ms |
| Sections, 92 days | 235 ms | 137 ms |
| Sections, 7 days | 143 ms | 80 ms |
| Booking list, page 1 | 122 ms | 0.9 ms |
| Booking list, search by email | 55 ms | 14 ms |
| Booking list, page 5,000 | 262 ms (`OFFSET`, no index) | 1.1 ms (cursor and index) |

TC-22 also measures the complete API answers. Every report must answer in less than 300 ms, five times in a row (`backend/test/reports-speed.test.ts`).

## Which query was slowest

**The booking list at page 5,000 with `OFFSET`**, with 262 ms. PostgreSQL sorted the bookings and then threw 124,975 of them away. The app never uses it. Page 5,000 with our cursor takes 1.1 ms.

Of the reports the organizer really opens, **sections for all 92 days** was the slowest: 235 ms before and 137 ms after.

## What we changed

**1. An index in the order of the booking list.** `report_bookings (event_id, created_at DESC, id DESC)`. Before, PostgreSQL read and sorted all bookings to find the newest 25. Now it reads the first 25 entries of the index and stops.

**2. A cursor instead of `OFFSET`.** The next page starts after the last booking of this page, so page 5,000 is as fast as page 1. See C4 in DECISIONS.md.

**3. Indexes that contain the whole answer.** `report_daily_sales (event_id, paid_at) INCLUDE (payable)` and the two section indexes. PostgreSQL reads only the index and not the table.

**4. Daily sales, one day at a time.** The index alone did not help the first version, because it still had to convert and group every booking. Now each day reads only its own part of the index and adds it up. 92 days went from 146 ms to 36 ms.

**5. Text search for emails.** A normal index cannot find text in the middle of a word. `report_email_search` is a trigram index, which can.

**6. Copied columns instead of joins.** `booking_seats` has its own `event_id`, `section_id` and `sold_at`, so the section report does not join 300,000 seats with 200,000 bookings.

**7. A fixed number of SQL queries.** The booking list uses 2 queries: one checks the owner of the event and one loads the rows with their seats. It is the same for 10 and for 100 rows. TC-22 counts them.

**What is still not perfect:** the section report counts all 320,000 seats of the event every time. That is most of its time. If it became a problem, I would save the number of seats in the `sections` table, because it never changes.

## Before

### Booking list, page 5,000 with OFFSET

```
Subquery Scan on page (actual time=250.753..259.829 rows=25 loops=1)
  Buffers: shared hit=4481, temp read=1146 written=1415
  ->  Limit (actual time=250.479..259.288 rows=25 loops=1)
        Buffers: shared hit=4146, temp read=1146 written=1415
        ->  Gather Merge (actual time=215.365..251.976 rows=125000 loops=1)
              Workers Planned: 2
              Workers Launched: 2
              Buffers: shared hit=4146, temp read=1146 written=1415
              ->  Sort (actual time=157.940..163.771 rows=42161 loops=3)
                    Sort Key: b.created_at DESC, b.id DESC
                    Sort Method: external merge  Disk: 4944kB
                    Buffers: shared hit=4146, temp read=1146 written=1415
                    Worker 0:  Sort Method: external merge  Disk: 2960kB
                    Worker 1:  Sort Method: external merge  Disk: 3384kB
                    ->  Hash Join (actual time=10.800..68.467 rows=66667 loops=3)
                          Hash Cond: (b.user_id = u.id)
                          Buffers: shared hit=4058
                          ->  Parallel Seq Scan on bookings b (actual time=0.013..20.988 rows=66667 loops=3)
                                Filter: ((created_at >= '2026-09-30 18:00:00+00'::timestamp with time zone) AND (created_at < '2026-12-31 18:00:00+00'::timestamp with time zone) AND (event_id = 1))
                                Buffers: shared hit=3278
                          ->  Hash (actual time=10.534..10.535 rows=20001 loops=3)
                                Buckets: 32768  Batches: 1  Memory Usage: 1425kB
                                Buffers: shared hit=684
                                ->  Seq Scan on "User" u (actual time=0.018..3.789 rows=20001 loops=3)
                                      Buffers: shared hit=684
  SubPlan 1
    ->  Aggregate (actual time=0.020..0.020 rows=1 loops=25)
          Buffers: shared hit=335
          ->  Sort (actual time=0.017..0.017 rows=1 loops=25)
                Sort Key: r.label, s.number
                Sort Method: quicksort  Memory: 25kB
                Buffers: shared hit=335
                ->  Nested Loop (actual time=0.012..0.014 rows=1 loops=25)
                      Buffers: shared hit=335
                      ->  Nested Loop (actual time=0.009..0.011 rows=1 loops=25)
                            Buffers: shared hit=224
                            ->  Index Only Scan using booking_seats_booking_id_seat_id_key on booking_seats bs (actual time=0.006..0.006 rows=1 loops=25)
                                  Index Cond: (booking_id = page.id)
                                  Heap Fetches: 0
                                  Buffers: shared hit=76
                            ->  Index Scan using seats_pkey on seats s (actual time=0.002..0.002 rows=1 loops=37)
                                  Index Cond: (id = bs.seat_id)
                                  Buffers: shared hit=148
                      ->  Index Scan using seat_rows_pkey on seat_rows r (actual time=0.001..0.001 rows=1 loops=37)
                            Index Cond: (id = s.row_id)
                            Buffers: shared hit=111
Planning:
  Buffers: shared hit=38
Planning Time: 0.684 ms
Execution Time: 261.601 ms
```

### Sections, 92 days

```
Sort (actual time=226.819..234.850 rows=3 loops=1)
  Sort Key: c.sort_order
  Sort Method: quicksort  Memory: 25kB
  Buffers: shared hit=8603
  ->  Merge Left Join (actual time=226.737..234.826 rows=3 loops=1)
        Merge Cond: (c.id = booking_seats_1.section_id)
        Buffers: shared hit=8603
        ->  Merge Left Join (actual time=181.784..181.981 rows=3 loops=1)
              Merge Cond: (c.id = booking_seats.section_id)
              Buffers: shared hit=5179
              ->  Merge Join (actual time=110.262..110.399 rows=3 loops=1)
                    Merge Cond: (c.id = r.section_id)
                    Buffers: shared hit=1755
                    ->  Sort (actual time=0.041..0.043 rows=3 loops=1)
                          Sort Key: c.id
                          Sort Method: quicksort  Memory: 25kB
                          Buffers: shared hit=1
                          ->  Seq Scan on sections c (actual time=0.020..0.022 rows=3 loops=1)
                                Filter: (event_id = 1)
                                Buffers: shared hit=1
                    ->  Finalize GroupAggregate (actual time=110.216..110.347 rows=3 loops=1)
                          Group Key: r.section_id
                          Buffers: shared hit=1754
                          ->  Gather Merge (actual time=110.209..110.335 rows=5 loops=1)
                                Workers Planned: 1
                                Workers Launched: 1
                                Buffers: shared hit=1754
                                ->  Sort (actual time=92.135..92.139 rows=2 loops=2)
                                      Sort Key: r.section_id
                                      Sort Method: quicksort  Memory: 25kB
                                      Buffers: shared hit=1754
                                      Worker 0:  Sort Method: quicksort  Memory: 25kB
                                      ->  Partial HashAggregate (actual time=92.072..92.075 rows=2 loops=2)
                                            Group Key: r.section_id
                                            Batches: 1  Memory Usage: 24kB
                                            Buffers: shared hit=1747
                                            Worker 0:  Batches: 1  Memory Usage: 24kB
                                            ->  Hash Join (actual time=0.447..61.801 rows=160000 loops=2)
                                                  Hash Cond: (s.row_id = r.id)
                                                  Buffers: shared hit=1747
                                                  ->  Parallel Seq Scan on seats s (actual time=0.014..20.479 rows=160000 loops=2)
                                                        Buffers: shared hit=1730
                                                  ->  Hash (actual time=0.395..0.396 rows=1000 loops=2)
                                                        Buckets: 1024  Batches: 1  Memory Usage: 48kB
                                                        Buffers: shared hit=14
                                                        ->  Seq Scan on seat_rows r (actual time=0.018..0.167 rows=1000 loops=2)
                                                              Filter: (event_id = 1)
                                                              Buffers: shared hit=14
              ->  Finalize GroupAggregate (actual time=71.516..71.573 rows=3 loops=1)
                    Group Key: booking_seats.section_id
                    Buffers: shared hit=3424
                    ->  Gather Merge (actual time=71.501..71.557 rows=9 loops=1)
                          Workers Planned: 2
                          Workers Launched: 2
                          Buffers: shared hit=3424
                          ->  Sort (actual time=44.038..44.040 rows=3 loops=3)
                                Sort Key: booking_seats.section_id
                                Sort Method: quicksort  Memory: 25kB
                                Buffers: shared hit=3424
                                Worker 0:  Sort Method: quicksort  Memory: 25kB
                                Worker 1:  Sort Method: quicksort  Memory: 25kB
                                ->  Partial HashAggregate (actual time=43.970..43.971 rows=3 loops=3)
                                      Group Key: booking_seats.section_id
                                      Batches: 1  Memory Usage: 24kB
                                      Buffers: shared hit=3410
                                      Worker 0:  Batches: 1  Memory Usage: 24kB
                                      Worker 1:  Batches: 1  Memory Usage: 24kB
                                      ->  Parallel Seq Scan on booking_seats (actual time=0.016..25.283 rows=96970 loops=3)
                                            Filter: (active AND (sold_at >= '2026-09-30 18:00:00+00'::timestamp with time zone) AND (sold_at < '2026-12-31 18:00:00+00'::timestamp with time zone) AND (event_id = 1))
                                            Rows Removed by Filter: 3030
                                            Buffers: shared hit=3410
        ->  Finalize GroupAggregate (actual time=44.901..52.760 rows=3 loops=1)
              Group Key: booking_seats_1.section_id
              Buffers: shared hit=3424
              ->  Gather Merge (actual time=44.887..52.740 rows=3 loops=1)
                    Workers Planned: 2
                    Workers Launched: 2
                    Buffers: shared hit=3424
                    ->  Sort (actual time=13.338..13.340 rows=1 loops=3)
                          Sort Key: booking_seats_1.section_id
                          Sort Method: quicksort  Memory: 25kB
                          Buffers: shared hit=3424
                          Worker 0:  Sort Method: quicksort  Memory: 25kB
                          Worker 1:  Sort Method: quicksort  Memory: 25kB
                          ->  Partial HashAggregate (actual time=13.287..13.289 rows=1 loops=3)
                                Group Key: booking_seats_1.section_id
                                Batches: 1  Memory Usage: 24kB
                                Buffers: shared hit=3410
                                Worker 0:  Batches: 1  Memory Usage: 24kB
                                Worker 1:  Batches: 1  Memory Usage: 24kB
                                ->  Parallel Seq Scan on booking_seats booking_seats_1 (actual time=0.006..12.524 rows=3030 loops=3)
                                      Filter: ((cancelled_at >= '2026-09-30 18:00:00+00'::timestamp with time zone) AND (cancelled_at < '2026-12-31 18:00:00+00'::timestamp with time zone) AND (event_id = 1))
                                      Rows Removed by Filter: 96970
                                      Buffers: shared hit=3410
Planning:
  Buffers: shared hit=14
Planning Time: 0.779 ms
Execution Time: 235.138 ms
```

### Daily sales, 92 days (first version of the query)

```
Sort (actual time=143.473..143.479 rows=92 loops=1)
  Sort Key: (to_char(day.day, 'YYYY-MM-DD'::text))
  Sort Method: quicksort  Memory: 29kB
  Buffers: shared hit=3278, temp read=2 written=2
  ->  Hash Left Join (actual time=142.884..143.390 rows=92 loops=1)
        Hash Cond: (day.day = sales.paid_day)
        Buffers: shared hit=3278, temp read=2 written=2
        ->  Function Scan on generate_series day (actual time=13.740..13.747 rows=92 loops=1)
        ->  Hash (actual time=128.881..128.882 rows=80 loops=1)
              Buckets: 131072  Batches: 2  Memory Usage: 1027kB
              Buffers: shared hit=3278
              ->  Subquery Scan on sales (actual time=128.174..128.659 rows=80 loops=1)
                    Buffers: shared hit=3278
                    ->  HashAggregate (actual time=128.169..128.645 rows=80 loops=1)
                          Group Key: date_trunc('day'::text, (bookings.paid_at AT TIME ZONE 'Asia/Dhaka'::text))
                          Batches: 1  Memory Usage: 3097kB
                          Buffers: shared hit=3278
                          ->  Seq Scan on bookings (actual time=0.045..97.316 rows=200000 loops=1)
                                Filter: ((paid_at >= '2026-09-30 18:00:00+00'::timestamp with time zone) AND (paid_at < '2026-12-31 18:00:00+00'::timestamp with time zone) AND (event_id = 1))
                                Buffers: shared hit=3278
Planning:
  Buffers: shared hit=2
Planning Time: 0.366 ms
Execution Time: 145.675 ms
```

### Booking list, page 1

```
Subquery Scan on page (actual time=112.508..121.020 rows=25 loops=1)
  Buffers: shared hit=4488
  ->  Limit (actual time=112.357..120.176 rows=25 loops=1)
        Buffers: shared hit=4146
        ->  Gather Merge (actual time=112.355..120.165 rows=25 loops=1)
              Workers Planned: 2
              Workers Launched: 2
              Buffers: shared hit=4146
              ->  Sort (actual time=89.661..89.665 rows=17 loops=3)
                    Sort Key: b.created_at DESC, b.id DESC
                    Sort Method: top-N heapsort  Memory: 28kB
                    Buffers: shared hit=4146
                    Worker 0:  Sort Method: top-N heapsort  Memory: 28kB
                    Worker 1:  Sort Method: top-N heapsort  Memory: 28kB
                    ->  Hash Join (actual time=11.760..62.884 rows=66667 loops=3)
                          Hash Cond: (b.user_id = u.id)
                          Buffers: shared hit=4058
                          ->  Parallel Seq Scan on bookings b (actual time=0.024..20.665 rows=66667 loops=3)
                                Filter: ((created_at >= '2026-09-30 18:00:00+00'::timestamp with time zone) AND (created_at < '2026-12-31 18:00:00+00'::timestamp with time zone) AND (event_id = 1))
                                Buffers: shared hit=3278
                          ->  Hash (actual time=11.354..11.355 rows=20001 loops=3)
                                Buckets: 32768  Batches: 1  Memory Usage: 1425kB
                                Buffers: shared hit=684
                                ->  Seq Scan on "User" u (actual time=0.033..3.952 rows=20001 loops=3)
                                      Buffers: shared hit=684
  SubPlan 1
    ->  Aggregate (actual time=0.032..0.032 rows=1 loops=25)
          Buffers: shared hit=342
          ->  Sort (actual time=0.022..0.023 rows=2 loops=25)
                Sort Key: r.label, s.number
                Sort Method: quicksort  Memory: 25kB
                Buffers: shared hit=342
                ->  Nested Loop (actual time=0.010..0.014 rows=2 loops=25)
                      Buffers: shared hit=342
                      ->  Nested Loop (actual time=0.007..0.009 rows=2 loops=25)
                            Buffers: shared hit=228
                            ->  Index Only Scan using booking_seats_booking_id_seat_id_key on booking_seats bs (actual time=0.003..0.004 rows=2 loops=25)
                                  Index Cond: (booking_id = page.id)
                                  Heap Fetches: 0
                                  Buffers: shared hit=76
                            ->  Index Scan using seats_pkey on seats s (actual time=0.002..0.002 rows=1 loops=38)
                                  Index Cond: (id = bs.seat_id)
                                  Buffers: shared hit=152
                      ->  Index Scan using seat_rows_pkey on seat_rows r (actual time=0.002..0.002 rows=1 loops=38)
                            Index Cond: (id = s.row_id)
                            Buffers: shared hit=114
Planning:
  Buffers: shared hit=38
Planning Time: 1.195 ms
Execution Time: 121.633 ms
```

## After

### Booking list, page 5,000 with our cursor

```
Subquery Scan on page (actual time=0.501..0.822 rows=25 loops=1)
  Buffers: shared hit=414
  ->  Limit (actual time=0.372..0.490 rows=25 loops=1)
        Buffers: shared hit=79
        ->  Nested Loop (actual time=0.371..0.486 rows=25 loops=1)
              Buffers: shared hit=79
              ->  Index Scan using report_bookings on bookings b (actual time=0.018..0.021 rows=25 loops=1)
                    Index Cond: ((event_id = 1) AND (created_at >= '2026-09-30 18:00:00+00'::timestamp with time zone) AND (created_at < '2026-12-31 18:00:00+00'::timestamp with time zone) AND (ROW(created_at, id) < ROW('2026-10-30 18:14:24+00'::timestamp with time zone, 75026)))
                    Buffers: shared hit=4
              ->  Memoize (actual time=0.018..0.018 rows=1 loops=25)
                    Cache Key: b.user_id
                    Cache Mode: logical
                    Hits: 0  Misses: 25  Evictions: 0  Overflows: 0  Memory Usage: 4kB
                    Buffers: shared hit=75
                    ->  Index Scan using "User_pkey" on "User" u (actual time=0.006..0.006 rows=1 loops=25)
                          Index Cond: (id = b.user_id)
                          Buffers: shared hit=75
  SubPlan 1
    ->  Aggregate (actual time=0.012..0.013 rows=1 loops=25)
          Buffers: shared hit=335
          ->  Sort (actual time=0.011..0.011 rows=1 loops=25)
                Sort Key: r.label, s.number
                Sort Method: quicksort  Memory: 25kB
                Buffers: shared hit=335
                ->  Nested Loop (actual time=0.007..0.009 rows=1 loops=25)
                      Buffers: shared hit=335
                      ->  Nested Loop (actual time=0.006..0.007 rows=1 loops=25)
                            Buffers: shared hit=224
                            ->  Index Only Scan using booking_seats_booking_id_seat_id_key on booking_seats bs (actual time=0.003..0.003 rows=1 loops=25)
                                  Index Cond: (booking_id = page.id)
                                  Heap Fetches: 0
                                  Buffers: shared hit=76
                            ->  Index Scan using seats_pkey on seats s (actual time=0.002..0.002 rows=1 loops=37)
                                  Index Cond: (id = bs.seat_id)
                                  Buffers: shared hit=148
                      ->  Index Scan using seat_rows_pkey on seat_rows r (actual time=0.001..0.001 rows=1 loops=37)
                            Index Cond: (id = s.row_id)
                            Buffers: shared hit=111
Planning:
  Buffers: shared hit=38
Planning Time: 0.556 ms
Execution Time: 1.055 ms
```

### Sections, 92 days

```
Sort (actual time=131.639..136.433 rows=3 loops=1)
  Sort Key: c.sort_order
  Sort Method: quicksort  Memory: 25kB
  Buffers: shared hit=5226
  ->  Hash Left Join (actual time=131.599..136.421 rows=3 loops=1)
        Hash Cond: (c.id = refunds.section_id)
        Buffers: shared hit=5226
        ->  Merge Left Join (actual time=127.822..132.635 rows=3 loops=1)
              Merge Cond: (c.id = booking_seats.section_id)
              Buffers: shared hit=5179
              ->  Merge Join (actual time=78.195..78.342 rows=3 loops=1)
                    Merge Cond: (c.id = r.section_id)
                    Buffers: shared hit=1755
                    ->  Sort (actual time=0.023..0.025 rows=3 loops=1)
                          Sort Key: c.id
                          Sort Method: quicksort  Memory: 25kB
                          Buffers: shared hit=1
                          ->  Seq Scan on sections c (actual time=0.012..0.013 rows=3 loops=1)
                                Filter: (event_id = 1)
                                Buffers: shared hit=1
                    ->  Finalize GroupAggregate (actual time=78.168..78.308 rows=3 loops=1)
                          Group Key: r.section_id
                          Buffers: shared hit=1754
                          ->  Gather Merge (actual time=78.162..78.298 rows=5 loops=1)
                                Workers Planned: 1
                                Workers Launched: 1
                                Buffers: shared hit=1754
                                ->  Sort (actual time=66.516..66.519 rows=2 loops=2)
                                      Sort Key: r.section_id
                                      Sort Method: quicksort  Memory: 25kB
                                      Buffers: shared hit=1754
                                      Worker 0:  Sort Method: quicksort  Memory: 25kB
                                      ->  Partial HashAggregate (actual time=66.487..66.491 rows=2 loops=2)
                                            Group Key: r.section_id
                                            Batches: 1  Memory Usage: 24kB
                                            Buffers: shared hit=1747
                                            Worker 0:  Batches: 1  Memory Usage: 24kB
                                            ->  Hash Join (actual time=0.386..44.956 rows=160000 loops=2)
                                                  Hash Cond: (s.row_id = r.id)
                                                  Buffers: shared hit=1747
                                                  ->  Parallel Seq Scan on seats s (actual time=0.007..14.979 rows=160000 loops=2)
                                                        Buffers: shared hit=1730
                                                  ->  Hash (actual time=0.328..0.329 rows=1000 loops=2)
                                                        Buckets: 1024  Batches: 1  Memory Usage: 48kB
                                                        Buffers: shared hit=14
                                                        ->  Seq Scan on seat_rows r (actual time=0.014..0.140 rows=1000 loops=2)
                                                              Filter: (event_id = 1)
                                                              Buffers: shared hit=14
              ->  Finalize GroupAggregate (actual time=49.621..54.283 rows=3 loops=1)
                    Group Key: booking_seats.section_id
                    Buffers: shared hit=3424
                    ->  Gather Merge (actual time=49.613..54.273 rows=9 loops=1)
                          Workers Planned: 2
                          Workers Launched: 2
                          Buffers: shared hit=3424
                          ->  Sort (actual time=33.089..33.091 rows=3 loops=3)
                                Sort Key: booking_seats.section_id
                                Sort Method: quicksort  Memory: 25kB
                                Buffers: shared hit=3424
                                Worker 0:  Sort Method: quicksort  Memory: 25kB
                                Worker 1:  Sort Method: quicksort  Memory: 25kB
                                ->  Partial HashAggregate (actual time=33.040..33.041 rows=3 loops=3)
                                      Group Key: booking_seats.section_id
                                      Batches: 1  Memory Usage: 24kB
                                      Buffers: shared hit=3410
                                      Worker 0:  Batches: 1  Memory Usage: 24kB
                                      Worker 1:  Batches: 1  Memory Usage: 24kB
                                      ->  Parallel Seq Scan on booking_seats (actual time=0.010..19.091 rows=96970 loops=3)
                                            Filter: (active AND (sold_at >= '2026-09-30 18:00:00+00'::timestamp with time zone) AND (sold_at < '2026-12-31 18:00:00+00'::timestamp with time zone) AND (event_id = 1))
                                            Rows Removed by Filter: 3030
                                            Buffers: shared hit=3410
        ->  Hash (actual time=3.719..3.722 rows=3 loops=1)
              Buckets: 1024  Batches: 1  Memory Usage: 9kB
              Buffers: shared hit=47
              ->  Subquery Scan on refunds (actual time=3.667..3.671 rows=3 loops=1)
                    Buffers: shared hit=47
                    ->  HashAggregate (actual time=3.665..3.668 rows=3 loops=1)
                          Group Key: booking_seats_1.section_id
                          Batches: 1  Memory Usage: 24kB
                          Buffers: shared hit=47
                          ->  Index Only Scan using report_sections_refund on booking_seats booking_seats_1 (actual time=0.107..1.682 rows=9091 loops=1)
                                Index Cond: ((event_id = 1) AND (cancelled_at >= '2026-09-30 18:00:00+00'::timestamp with time zone) AND (cancelled_at < '2026-12-31 18:00:00+00'::timestamp with time zone))
                                Heap Fetches: 0
                                Buffers: shared hit=47
Planning:
  Buffers: shared hit=14
Planning Time: 0.637 ms
Execution Time: 136.648 ms
```

### Daily sales, 92 days

```
Sort (actual time=36.234..36.240 rows=92 loops=1)
  Sort Key: (to_char(day.day, 'YYYY-MM-DD'::text))
  Sort Method: quicksort  Memory: 28kB
  Buffers: shared hit=1262
  ->  Nested Loop (actual time=0.524..36.189 rows=92 loops=1)
        Buffers: shared hit=1262
        ->  Function Scan on generate_series day (actual time=0.034..0.053 rows=92 loops=1)
        ->  Aggregate (actual time=0.391..0.391 rows=1 loops=92)
              Buffers: shared hit=1262
              ->  Index Only Scan using report_daily_sales on bookings (actual time=0.005..0.225 rows=2174 loops=92)
                    Index Cond: ((event_id = 1) AND (paid_at >= (day.day AT TIME ZONE 'Asia/Dhaka'::text)) AND (paid_at < ((day.day + '1 day'::interval) AT TIME ZONE 'Asia/Dhaka'::text)))
                    Heap Fetches: 0
                    Buffers: shared hit=1262
Planning:
  Buffers: shared hit=2
Planning Time: 0.252 ms
Execution Time: 36.331 ms
```

### Booking list, page 1

```
Subquery Scan on page (actual time=0.378..0.735 rows=25 loops=1)
  Buffers: shared hit=421
  ->  Limit (actual time=0.255..0.387 rows=25 loops=1)
        Buffers: shared hit=79
        ->  Nested Loop (actual time=0.254..0.383 rows=25 loops=1)
              Buffers: shared hit=79
              ->  Index Scan using report_bookings on bookings b (actual time=0.025..0.029 rows=25 loops=1)
                    Index Cond: ((event_id = 1) AND (created_at >= '2026-09-30 18:00:00+00'::timestamp with time zone) AND (created_at < '2026-12-31 18:00:00+00'::timestamp with time zone))
                    Buffers: shared hit=4
              ->  Memoize (actual time=0.014..0.014 rows=1 loops=25)
                    Cache Key: b.user_id
                    Cache Mode: logical
                    Hits: 0  Misses: 25  Evictions: 0  Overflows: 0  Memory Usage: 4kB
                    Buffers: shared hit=75
                    ->  Index Scan using "User_pkey" on "User" u (actual time=0.005..0.005 rows=1 loops=25)
                          Index Cond: (id = b.user_id)
                          Buffers: shared hit=75
  SubPlan 1
    ->  Aggregate (actual time=0.013..0.013 rows=1 loops=25)
          Buffers: shared hit=342
          ->  Sort (actual time=0.012..0.012 rows=2 loops=25)
                Sort Key: r.label, s.number
                Sort Method: quicksort  Memory: 25kB
                Buffers: shared hit=342
                ->  Nested Loop (actual time=0.008..0.010 rows=2 loops=25)
                      Buffers: shared hit=342
                      ->  Nested Loop (actual time=0.004..0.005 rows=2 loops=25)
                            Buffers: shared hit=228
                            ->  Index Only Scan using booking_seats_booking_id_seat_id_key on booking_seats bs (actual time=0.002..0.002 rows=2 loops=25)
                                  Index Cond: (booking_id = page.id)
                                  Heap Fetches: 0
                                  Buffers: shared hit=76
                            ->  Index Scan using seats_pkey on seats s (actual time=0.002..0.002 rows=1 loops=38)
                                  Index Cond: (id = bs.seat_id)
                                  Buffers: shared hit=152
                      ->  Index Scan using seat_rows_pkey on seat_rows r (actual time=0.003..0.003 rows=1 loops=38)
                            Index Cond: (id = s.row_id)
                            Buffers: shared hit=114
Planning:
  Buffers: shared hit=38
Planning Time: 0.858 ms
Execution Time: 0.877 ms
```
