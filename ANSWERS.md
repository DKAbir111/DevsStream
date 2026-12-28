# Answers

Every number here is printed by one command. It books B1 to B6 with the real application code on an empty database, with the clock set to the time of each booking.

```
docker compose exec backend npm run answers
```

The code is in `backend/src/scripts/answers.ts`.

## Q1. Booking prices

| Booking | Payable |
| --- | ---: |
| B1 | 7,508 BDT |
| B2 | 7,808 BDT |
| B3 | 3,623 BDT |
| B4 | 4,117 BDT |
| B5 | 7,910 BDT |
| B6 | 20,444 BDT |
| **Total** | **51,410 BDT** |

## Q2. Daily revenue (Asia/Dhaka)

| Day | Bookings | Revenue |
| --- | --- | ---: |
| 30 December 2026 | B1 | 7,508 BDT |
| 31 December 2026 | B2, B3 | 11,431 BDT |
| 1 January 2027 | B4 | 4,117 BDT |
| 2 to 9 January 2027 | none | 0 BDT |
| 10 January 2027 | B5, B6 | 28,354 BDT |

Dhaka is 6 hours ahead of UTC, so a new day starts in Dhaka at 18:00 UTC. With UTC dates, three bookings would be on the wrong day:

- **B2** (18:15 UTC): 30 December instead of 31 December.
- **B4** (18:00 UTC): 31 December instead of 1 January.
- **B5** (18:00 UTC): 9 January instead of 10 January.

## Q3. B5, step by step

Seats D-5, D-6, D-7 (GOLD) and H-8 (SILVER), held on 10 January 2027 at 00:00:00 Dhaka time.

| Step | Calculation | Result |
| --- | --- | ---: |
| Gross price | 3 × 2,250 + 1,275 | 8,025.00 |
| Early bird | ended on 1 January | 0.00 |
| Subtotal | 8,025 − 0 | 8,025.00 |
| Group discount | 4 seats, 8% of 8,025 | 642.00 |
| Coupon | expired | 0.00 |
| After discount | 8,025 − 642 | 7,383.00 |
| Service fee | 2.5% of 7,383 = 184.575, rounded half-up to 184.58, above the maximum | 150.00 |
| VAT | 5% of (7,383 + 150) = 376.65, no rounding needed | 376.65 |
| Sum | 7,383 + 150 + 376.65 | 7,909.65 |
| **Payable** | rounded to whole BDT | **7,910.00** |

**Why no STAGE15?** The coupon works only *before* 10 January 2027, 00:00:00 Dhaka time. B5 was held at 9 January 18:00:00 UTC, which is exactly that moment. One second earlier the coupon would be valid: 15% is 1,203.75, limited to 600. Even then the group discount of 642 would win, so the price would be the same.

## Q4. Refund for B2

13:00:01 UTC is 19:00:01 in Dhaka on 12 January. The event starts on 15 January at 19:00:00, so 71 hours, 59 minutes and 59 seconds are left. That is one second less than 72 hours, so the refund is **50%**.

| Seat | Net price | Refund |
| --- | ---: | ---: |
| C-3 | 1,821.60 | 910.80 |
| C-4 | 1,821.60 | 910.80 |
| **Total** | | **1,821.60 BDT** |

## Q5. Occupancy after Q4

| Section | Sold | Seats | Occupancy |
| --- | ---: | ---: | ---: |
| VIP | 8 | 20 | 40.00% |
| GOLD | 5 | 48 | 10.42% |
| SILVER | 7 | 90 | 7.78% |

## Q6. Lonely seats in a row of 12

**At least 4 seats must be sold.** Example (X = sold, _ = free): `X__X__X__X__`

Why this row is stuck: every group of free seats has exactly 2 seats. Buying one of them leaves the other one alone.

Why fewer sold seats are not enough:

- A group of 1 free seat can be bought, because it was already alone.
- A group of 3 or more can be bought from its side.
- So in a stuck row, every free group has exactly 2 seats.
- 3 sold seats make at most 4 groups, which is at most 8 free seats. But 12 − 3 = 9 seats are free, so one group has more than 2.
- With 1 or 2 sold seats there are fewer groups and more free seats, so it is even worse.

The script also proves it by trying every possible order of single sales with the real rule function.

## Q7. Webhook signature

```
122db64ebf4ce33508c07469890222bfa31bc97269f8592d17cc77e9f5589b88
```

The same function gives the expected signature of Example 1. See `backend/test/signature.test.ts`.
