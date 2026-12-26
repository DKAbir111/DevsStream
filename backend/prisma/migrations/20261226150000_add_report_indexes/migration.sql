-- makes reports fast
CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE INDEX report_daily_sales ON bookings (event_id, paid_at) INCLUDE (payable)
  WHERE paid_at IS NOT NULL;

CREATE INDEX report_sections_sold ON booking_seats (event_id, sold_at) INCLUDE (section_id)
  WHERE active AND sold_at IS NOT NULL;
CREATE INDEX report_sections_refund ON booking_seats (event_id, cancelled_at) INCLUDE (section_id, refund)
  WHERE cancelled_at IS NOT NULL;

CREATE INDEX report_bookings ON bookings (event_id, created_at DESC, id DESC);
CREATE INDEX report_bookings_by_status ON bookings (event_id, status, created_at DESC, id DESC);
CREATE INDEX report_email_search ON "User" USING gin (email gin_trgm_ops);

CREATE INDEX report_payment_problems ON payments (event_id, id DESC) WHERE problem IS NOT NULL;
