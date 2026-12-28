# Review of the code in Appendix D

Line numbers start at 1 in each function, at its first decorator. The most serious problems are first.

### 1. Two customers can get the same seat (`create_hold`, lines 6 to 8)

- **Wrong:** The code checks if a hold exists and creates one later. There is no transaction, no lock and no database constraint.
- **Example:** A and B click at the same time. Both checks find nothing. Both holds are saved, and two people pay for seat C-1.
- **Fix:** Lock the seat rows in a transaction before the check, and add a unique index for the active owner of a seat.

### 2. Everyone can read and change the report SQL (`sales_report`, lines 5 and 6)

- **Wrong:** `date` comes from the URL and is put directly into the SQL text. This is SQL injection.
- **Example:** `?date=' OR '1'='1` returns the bookings of all events. With other input an attacker can read any table, bit by bit.
- **Fix:** Use parameters: `cur.execute("... WHERE event_id = %s AND ...", [event_id, day])`, and check that the date is a date.

### 3. The report has no permission check (`sales_report`, line 2)

- **Wrong:** The code never checks who is asking.
- **Example:** Any visitor opens `/events/5/sales` and gets the email addresses and spending of all customers.
- **Fix:** Require a signed-in organizer who owns the event. Return 403 for customers and 404 for other organizers.

### 4. The customer can act as another user (`create_hold`, line 3)

- **Wrong:** The user id comes from the request body.
- **Example:** I send `"user_id": 7` and block seats in the name of user 7. A script can fill all their bookings.
- **Fix:** Take the user from the session: `request.user`.

### 5. A late "failed" event removes a paid booking (`payment_webhook`, line 7)

- **Wrong:** Every event overwrites the status. The old status and the order of events are ignored. Every type except `payment.succeeded` means FAILED.
- **Example:** The payment succeeds. Then an old `payment.failed` arrives. The customer has paid, but the booking is FAILED.
- **Fix:** Lock the booking and allow only valid status changes. A success is final.

### 6. The paid amount is never checked (`payment_webhook`, line 7)

- **Wrong:** The code does not compare `amount` with the price of the booking.
- **Example:** A payment of 1 BDT for a 7,220 BDT booking still makes it PAID.
- **Fix:** Compare the amounts. If they differ, do not confirm, save the problem and show it to the organizer.

### 7. An expired hold can still be paid, although the seat is sold (`payment_webhook`, lines 6 to 8)

- **Wrong:** The webhook does not check if the hold is still valid, or if another customer has the seats.
- **Example:** A pays after 9 minutes. B already bought the seats. Now both bookings are PAID.
- **Fix:** For a late payment, lock the seats and check them. If they are free, confirm. If not, mark the payment for a refund.

### 8. A part of the seats can stay reserved (`create_hold`, lines 5 to 10)

- **Wrong:** The holds are created one by one without a transaction. The function returns in the middle of the loop.
- **Example:** I ask for C-1, C-2 and C-3. C-3 is taken. I get an error, but C-1 and C-2 are blocked for 8 minutes. Other browsers also received a message about them.
- **Fix:** Check all seats first, save all of them in one transaction, and send the live message after the commit.

### 9. The signature is not calculated from the original body (`payment_webhook`, lines 3 and 4)

- **Wrong:** The body is parsed and written again with `json.dumps`. Python adds spaces after `:` and `,`, so the bytes are different. The timestamp is also missing in the signed text.
- **Example:** The gateway sends `{"amount":7220}`. We sign `{"amount": 7220}`. The signature never matches, and no payment is ever confirmed.
- **Fix:** Calculate the HMAC of `timestamp + "." + request.body` before parsing.

### 10. A rejected webhook gets the answer "ok" (`payment_webhook`, lines 5 and 10)

- **Wrong:** With a wrong signature the code does nothing, but still answers 200.
- **Example:** Together with problem 9, every real payment is rejected, and the gateway thinks everything is fine. It never tries again, and nobody notices the lost payments.
- **Fix:** Return 401 for a wrong signature, and write a log line.

### 11. An old webhook can be sent again (`payment_webhook`, line 2)

- **Wrong:** The timestamp is not checked and the event id is not saved.
- **Example:** Someone copies a valid request and sends it again weeks later, after the booking was cancelled. The booking is PAID again.
- **Fix:** Reject timestamps that are more than 5 minutes away. Save event ids with a unique index.

### 12. Tickets are sent for failed payments, and more than once (`payment_webhook`, line 9)

- **Wrong:** `send_ticket_email` runs for every event, also after FAILED. It also runs inside the request.
- **Example:** The card is declined, but the customer gets a ticket. Or the mail server is slow, the gateway waits too long and sends the webhook again, and the customer gets five emails.
- **Fix:** Create tickets only for PAID bookings, in a background job, with a unique ticket per seat.

### 13. The booking rules are missing (`create_hold`, lines 4 to 8)

- **Wrong:** There is no limit of 6 seats and no lonely-seat rule. The code also does not check that the seats belong to `event_id`, and it silently ignores unknown seat ids.
- **Example:** One person holds all 158 seats, or sends seats of another event and the live message goes to the wrong seat map.
- **Fix:** Check the limit from the database, the event of every seat, and the lonely-seat rule for the whole row.

### 14. The price is wrong and uses float (`create_hold`, lines 11 and 12)

- **Wrong:** Only 5% is added. The discounts and the service fee are missing, and the price is calculated with float. It is also not saved.
- **Example:** After the early bird has ended, four GOLD seats cost 9,450 BDT here instead of 8,852 BDT. The customer can see one price and pay another later.
- **Fix:** Use integer poisha and one pricing function, and save the result with the hold.

### 15. Sales are shown on the wrong day (`sales_report`, line 6)

- **Wrong:** `created_at::date` uses the time zone of the database connection, usually UTC. It also uses the time of creation, and does not check that the booking is paid.
- **Example:** A sale at 1:00 at night on 1 January in Dhaka is shown on 31 December. Unpaid holds count as sales.
- **Fix:** Use `paid_at` with the start and end of the Dhaka day, and only paid bookings.

### 16. The report sends thousands of queries (`sales_report`, lines 9 to 11)

- **Wrong:** For every booking, the code loads the user, the seats, and each seat again. There is also no pagination.
- **Example:** A day with 2,500 bookings of 2 seats needs more than 10,000 queries. The page takes many seconds or never opens.
- **Fix:** `select_related("user")` and `prefetch_related("seats__seat")`, or one query with joins, and pages of 25 rows.

### 17. The date filter cannot use an index (`sales_report`, line 6)

- **Wrong:** `created_at::date = ...` changes the column for every row, so a normal index on `created_at` does not help.
- **Example:** With 200,000 bookings PostgreSQL reads the whole table for one day.
- **Fix:** Compare with a range: `paid_at >= start AND paid_at < end`.

### 18. Errors are sent as success (`create_hold`, line 7)

- **Wrong:** "Seat taken" has HTTP status 200 and does not say which seat.
- **Example:** The frontend thinks the hold worked and opens the payment page.
- **Fix:** Return 409 with the list of unavailable seats.
