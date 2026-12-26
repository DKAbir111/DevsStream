-- CreateEnum
CREATE TYPE "EventStatus" AS ENUM ('DRAFT', 'ON_SALE', 'CLOSED');

-- CreateEnum
CREATE TYPE "PromotionKind" AS ENUM ('EARLY_BIRD', 'GROUP', 'COUPON');

-- CreateEnum
CREATE TYPE "BookingStatus" AS ENUM ('HELD', 'EXPIRED', 'PAID', 'REFUND_DUE', 'CANCELLED');

-- CreateEnum
CREATE TYPE "PaymentStatus" AS ENUM ('PENDING', 'SUCCEEDED', 'FAILED', 'MISMATCH', 'REFUND_DUE');

-- CreateEnum
CREATE TYPE "RefundReason" AS ENUM ('CANCELLATION', 'LATE_PAYMENT', 'DUPLICATE_PAYMENT');

-- CreateEnum
CREATE TYPE "WebhookOutcome" AS ENUM ('APPLIED', 'DUPLICATE', 'IGNORED', 'AMOUNT_MISMATCH', 'REFUND_DUE', 'UNKNOWN_PAYMENT');

-- CreateTable
CREATE TABLE "events" (
    "id" SERIAL NOT NULL,
    "organizer_id" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "venue" TEXT NOT NULL,
    "starts_at" TIMESTAMPTZ(3) NOT NULL,
    "status" "EventStatus" NOT NULL DEFAULT 'DRAFT',
    "max_seats_per_booking" INTEGER NOT NULL DEFAULT 6,
    "hold_minutes" INTEGER NOT NULL DEFAULT 8,
    "service_fee_bps" INTEGER NOT NULL DEFAULT 250,
    "service_fee_min" INTEGER NOT NULL DEFAULT 4000,
    "service_fee_max" INTEGER NOT NULL DEFAULT 15000,
    "vat_bps" INTEGER NOT NULL DEFAULT 500,
    "seat_version" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sections" (
    "id" SERIAL NOT NULL,
    "event_id" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "price_poisha" INTEGER NOT NULL,
    "sort_order" INTEGER NOT NULL,

    CONSTRAINT "sections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "seat_rows" (
    "id" SERIAL NOT NULL,
    "event_id" INTEGER NOT NULL,
    "section_id" INTEGER NOT NULL,
    "label" TEXT NOT NULL,

    CONSTRAINT "seat_rows_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "seats" (
    "id" SERIAL NOT NULL,
    "row_id" INTEGER NOT NULL,
    "number" INTEGER NOT NULL,

    CONSTRAINT "seats_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "promotions" (
    "id" SERIAL NOT NULL,
    "event_id" INTEGER NOT NULL,
    "code" TEXT NOT NULL,
    "kind" "PromotionKind" NOT NULL,
    "percent_bps" INTEGER NOT NULL,
    "section_names" TEXT[],
    "min_seats" INTEGER,
    "coupon_code" TEXT,
    "min_subtotal" INTEGER,
    "max_discount" INTEGER,
    "ends_at" TIMESTAMPTZ(3),

    CONSTRAINT "promotions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bookings" (
    "id" SERIAL NOT NULL,
    "user_id" INTEGER NOT NULL,
    "event_id" INTEGER NOT NULL,
    "status" "BookingStatus" NOT NULL DEFAULT 'HELD',
    "idempotency_key" TEXT NOT NULL,
    "request_body" TEXT NOT NULL,
    "coupon" TEXT,
    "gross" INTEGER NOT NULL,
    "early_bird" INTEGER NOT NULL,
    "subtotal" INTEGER NOT NULL,
    "discount" INTEGER NOT NULL,
    "discount_code" TEXT,
    "service_fee" INTEGER NOT NULL,
    "vat" INTEGER NOT NULL,
    "payable" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "paid_at" TIMESTAMPTZ(3),
    "tickets_issued_at" TIMESTAMPTZ(3),

    CONSTRAINT "bookings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "booking_seats" (
    "id" SERIAL NOT NULL,
    "booking_id" INTEGER NOT NULL,
    "seat_id" INTEGER NOT NULL,
    "event_id" INTEGER NOT NULL,
    "section_id" INTEGER NOT NULL,
    "price" INTEGER NOT NULL,
    "early_bird" INTEGER NOT NULL,
    "net_price" INTEGER NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "sold_at" TIMESTAMPTZ(3),
    "cancelled_at" TIMESTAMPTZ(3),
    "refund" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "booking_seats_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payments" (
    "id" SERIAL NOT NULL,
    "booking_id" INTEGER NOT NULL,
    "event_id" INTEGER NOT NULL,
    "payment_ref" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "status" "PaymentStatus" NOT NULL DEFAULT 'PENDING',
    "problem" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "refunds" (
    "id" SERIAL NOT NULL,
    "booking_id" INTEGER NOT NULL,
    "payment_id" INTEGER NOT NULL,
    "reason" "RefundReason" NOT NULL,
    "amount" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "refunds_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tickets" (
    "id" SERIAL NOT NULL,
    "booking_seat_id" INTEGER NOT NULL,
    "code" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "tickets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "webhook_events" (
    "id" SERIAL NOT NULL,
    "event_id" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "payment_ref" TEXT NOT NULL,
    "raw_body" TEXT NOT NULL,
    "outcome" "WebhookOutcome" NOT NULL,
    "received_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "webhook_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "sections_event_id_name_key" ON "sections"("event_id", "name");

-- CreateIndex
CREATE UNIQUE INDEX "seat_rows_event_id_label_key" ON "seat_rows"("event_id", "label");

-- CreateIndex
CREATE UNIQUE INDEX "seats_row_id_number_key" ON "seats"("row_id", "number");

-- CreateIndex
CREATE UNIQUE INDEX "promotions_event_id_code_key" ON "promotions"("event_id", "code");

-- CreateIndex
CREATE INDEX "bookings_by_user" ON "bookings"("user_id", "id" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "bookings_user_id_idempotency_key_key" ON "bookings"("user_id", "idempotency_key");

-- CreateIndex
CREATE UNIQUE INDEX "booking_seats_booking_id_seat_id_key" ON "booking_seats"("booking_id", "seat_id");

-- CreateIndex
CREATE UNIQUE INDEX "payments_payment_ref_key" ON "payments"("payment_ref");

-- CreateIndex
CREATE UNIQUE INDEX "tickets_booking_seat_id_key" ON "tickets"("booking_seat_id");

-- CreateIndex
CREATE UNIQUE INDEX "tickets_code_key" ON "tickets"("code");

-- AddForeignKey
ALTER TABLE "events" ADD CONSTRAINT "events_organizer_id_fkey" FOREIGN KEY ("organizer_id") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sections" ADD CONSTRAINT "sections_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "seat_rows" ADD CONSTRAINT "seat_rows_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "seat_rows" ADD CONSTRAINT "seat_rows_section_id_fkey" FOREIGN KEY ("section_id") REFERENCES "sections"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "seats" ADD CONSTRAINT "seats_row_id_fkey" FOREIGN KEY ("row_id") REFERENCES "seat_rows"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "promotions" ADD CONSTRAINT "promotions_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "booking_seats" ADD CONSTRAINT "booking_seats_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "booking_seats" ADD CONSTRAINT "booking_seats_seat_id_fkey" FOREIGN KEY ("seat_id") REFERENCES "seats"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "booking_seats" ADD CONSTRAINT "booking_seats_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "booking_seats" ADD CONSTRAINT "booking_seats_section_id_fkey" FOREIGN KEY ("section_id") REFERENCES "sections"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_payment_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "payments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tickets" ADD CONSTRAINT "tickets_booking_seat_id_fkey" FOREIGN KEY ("booking_seat_id") REFERENCES "booking_seats"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- one owner per seat
CREATE UNIQUE INDEX one_active_owner_per_seat ON booking_seats (seat_id) WHERE active;

CREATE UNIQUE INDEX one_pending_payment_per_booking ON payments (booking_id) WHERE status = 'PENDING';

CREATE UNIQUE INDEX one_handling_per_webhook ON webhook_events (event_id)
  WHERE outcome NOT IN ('DUPLICATE', 'UNKNOWN_PAYMENT');

ALTER TABLE events     ADD CHECK (max_seats_per_booking > 0), ADD CHECK (hold_minutes > 0);
ALTER TABLE sections   ADD CHECK (price_poisha > 0);
ALTER TABLE seats      ADD CHECK (number > 0);
ALTER TABLE promotions ADD CHECK (percent_bps BETWEEN 1 AND 10000);
ALTER TABLE refunds    ADD CHECK (amount >= 0);

-- history cannot change
CREATE FUNCTION keep_webhook_history() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'webhook history cannot be changed or deleted';
END $$;
CREATE TRIGGER keep_webhook_history BEFORE UPDATE OR DELETE ON webhook_events
  FOR EACH ROW EXECUTE FUNCTION keep_webhook_history();

-- allowed status changes
CREATE FUNCTION check_booking_status() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.status = OLD.status
    OR (OLD.status = 'HELD'    AND NEW.status IN ('PAID', 'EXPIRED'))
    OR (OLD.status = 'EXPIRED' AND NEW.status IN ('PAID', 'REFUND_DUE'))
    OR (OLD.status = 'PAID'    AND NEW.status = 'CANCELLED')
  THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'booking % cannot change from % to %', OLD.id, OLD.status, NEW.status;
END $$;
CREATE TRIGGER check_booking_status BEFORE UPDATE OF status ON bookings
  FOR EACH ROW EXECUTE FUNCTION check_booking_status();

CREATE INDEX holds_to_expire   ON bookings (expires_at) WHERE status = 'HELD';
CREATE INDEX tickets_to_create ON bookings (id) WHERE status = 'PAID' AND tickets_issued_at IS NULL;
