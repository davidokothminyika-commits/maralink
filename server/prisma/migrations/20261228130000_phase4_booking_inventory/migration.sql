-- Phase 4: booking, booking legs, passengers and database-enforced seat inventory.
-- Approved hold duration is 10 minutes and maximum active holds per user is 2 bookings.

CREATE EXTENSION IF NOT EXISTS btree_gist;

-- CreateEnum
CREATE TYPE "BookingStatus" AS ENUM ('PENDING_PAYMENT', 'CONFIRMED', 'EXPIRED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "BookingLegStatus" AS ENUM ('PENDING_PAYMENT', 'CONFIRMED', 'EXPIRED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "BookingLinkType" AS ENUM ('RETURN');

-- CreateEnum
CREATE TYPE "AllocationStatus" AS ENUM ('HELD', 'CONFIRMED', 'RELEASED', 'EXPIRED');

-- CreateTable
CREATE TABLE "bookings" (
    "id" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "status" "BookingStatus" NOT NULL DEFAULT 'PENDING_PAYMENT',
    "idempotencyKey" TEXT NOT NULL,
    "holdExpiresAt" TIMESTAMP(3) NOT NULL,
    "totalAmount" DECIMAL(12,2) NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'KES',
    "expiredAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "bookings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "booking_links" (
    "id" TEXT NOT NULL,
    "fromBookingId" TEXT NOT NULL,
    "toBookingId" TEXT NOT NULL,
    "type" "BookingLinkType" NOT NULL DEFAULT 'RETURN',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "booking_links_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "booking_legs" (
    "id" TEXT NOT NULL,
    "bookingId" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "tripId" TEXT NOT NULL,
    "seatLayoutId" TEXT NOT NULL,
    "boardingLocationId" TEXT NOT NULL,
    "alightingLocationId" TEXT NOT NULL,
    "boardingSequence" INTEGER NOT NULL,
    "alightingSequence" INTEGER NOT NULL,
    "departureAt" TIMESTAMP(3) NOT NULL,
    "fareId" TEXT NOT NULL,
    "operatorFare" DECIMAL(12,2) NOT NULL,
    "totalAmount" DECIMAL(12,2) NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'KES',
    "fareSnapshot" JSONB NOT NULL,
    "status" "BookingLegStatus" NOT NULL DEFAULT 'PENDING_PAYMENT',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "booking_legs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "booking_passengers" (
    "id" TEXT NOT NULL,
    "bookingId" TEXT NOT NULL,
    "fullName" TEXT NOT NULL,
    "phone" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "booking_passengers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "seat_allocations" (
    "id" TEXT NOT NULL,
    "bookingId" TEXT NOT NULL,
    "bookingLegId" TEXT NOT NULL,
    "bookingPassengerId" TEXT,
    "tripId" TEXT NOT NULL,
    "seatLayoutId" TEXT NOT NULL,
    "seatId" TEXT NOT NULL,
    "seatLabel" TEXT NOT NULL,
    "boardingSequence" INTEGER NOT NULL,
    "alightingSequence" INTEGER NOT NULL,
    "rangeStart" INTEGER NOT NULL,
    "rangeEnd" INTEGER NOT NULL,
    "status" "AllocationStatus" NOT NULL DEFAULT 'HELD',
    "expiresAt" TIMESTAMP(3),
    "releasedAt" TIMESTAMP(3),
    "confirmedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "seat_allocations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "bookings_reference_key" ON "bookings"("reference");
CREATE UNIQUE INDEX "bookings_userId_idempotencyKey_key" ON "bookings"("userId", "idempotencyKey");
CREATE INDEX "bookings_userId_status_idx" ON "bookings"("userId", "status");
CREATE INDEX "bookings_status_holdExpiresAt_idx" ON "bookings"("status", "holdExpiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "booking_links_fromBookingId_toBookingId_key" ON "booking_links"("fromBookingId", "toBookingId");
CREATE INDEX "booking_links_toBookingId_idx" ON "booking_links"("toBookingId");

-- CreateIndex
CREATE INDEX "booking_legs_bookingId_idx" ON "booking_legs"("bookingId");
CREATE INDEX "booking_legs_tripId_idx" ON "booking_legs"("tripId");
CREATE INDEX "booking_legs_companyId_idx" ON "booking_legs"("companyId");

-- CreateIndex
CREATE INDEX "booking_passengers_bookingId_idx" ON "booking_passengers"("bookingId");

-- CreateIndex
CREATE UNIQUE INDEX "seat_allocations_bookingPassengerId_key" ON "seat_allocations"("bookingPassengerId");
CREATE INDEX "seat_allocations_bookingId_idx" ON "seat_allocations"("bookingId");
CREATE INDEX "seat_allocations_bookingId_status_idx" ON "seat_allocations"("bookingId", "status");
CREATE INDEX "seat_allocations_tripId_seatId_status_idx" ON "seat_allocations"("tripId", "seatId", "status");
CREATE INDEX "seat_allocations_expiresAt_idx" ON "seat_allocations"("expiresAt");

-- AddForeignKey
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "booking_links" ADD CONSTRAINT "booking_links_fromBookingId_fkey" FOREIGN KEY ("fromBookingId") REFERENCES "bookings"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "booking_links" ADD CONSTRAINT "booking_links_toBookingId_fkey" FOREIGN KEY ("toBookingId") REFERENCES "bookings"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "booking_legs" ADD CONSTRAINT "booking_legs_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "bookings"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "booking_legs" ADD CONSTRAINT "booking_legs_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "booking_legs" ADD CONSTRAINT "booking_legs_tripId_fkey" FOREIGN KEY ("tripId") REFERENCES "trips"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "booking_legs" ADD CONSTRAINT "booking_legs_seatLayoutId_fkey" FOREIGN KEY ("seatLayoutId") REFERENCES "seat_layouts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "booking_legs" ADD CONSTRAINT "booking_legs_boardingLocationId_fkey" FOREIGN KEY ("boardingLocationId") REFERENCES "locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "booking_legs" ADD CONSTRAINT "booking_legs_alightingLocationId_fkey" FOREIGN KEY ("alightingLocationId") REFERENCES "locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "booking_legs" ADD CONSTRAINT "booking_legs_fareId_fkey" FOREIGN KEY ("fareId") REFERENCES "fares"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "booking_passengers" ADD CONSTRAINT "booking_passengers_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "bookings"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "seat_allocations" ADD CONSTRAINT "seat_allocations_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "bookings"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "seat_allocations" ADD CONSTRAINT "seat_allocations_bookingLegId_fkey" FOREIGN KEY ("bookingLegId") REFERENCES "booking_legs"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "seat_allocations" ADD CONSTRAINT "seat_allocations_bookingPassengerId_fkey" FOREIGN KEY ("bookingPassengerId") REFERENCES "booking_passengers"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "seat_allocations" ADD CONSTRAINT "seat_allocations_tripId_fkey" FOREIGN KEY ("tripId") REFERENCES "trips"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "seat_allocations" ADD CONSTRAINT "seat_allocations_seatLayoutId_fkey" FOREIGN KEY ("seatLayoutId") REFERENCES "seat_layouts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Range column and exclusion constraint enforce non-overlap for active inventory.
-- Adjacent half-open ranges such as [1,3) and [3,5) do not overlap.
ALTER TABLE "seat_allocations"
  ADD COLUMN "journey_range" int4range
  GENERATED ALWAYS AS (int4range("rangeStart", "rangeEnd", '[)')) STORED;

ALTER TABLE "seat_allocations"
  ADD CONSTRAINT "seat_allocations_no_active_overlap"
  EXCLUDE USING gist (
    "tripId" WITH =,
    "seatId" WITH =,
    "journey_range" WITH &&
  )
  WHERE ("status" IN ('HELD'::"AllocationStatus", 'CONFIRMED'::"AllocationStatus"));

-- Approved Phase 4 configuration defaults (owner approved 10 minutes and 2 bookings).
INSERT INTO "system_configuration" ("key", "value", "description", "createdAt", "updatedAt")
VALUES
  ('booking.holdDurationSeconds', '{"value": 600}'::jsonb, 'Seat hold duration in seconds. Owner approved default: 10 minutes.', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('booking.maxActiveHoldsPerUser', '{"value": 2}'::jsonb, 'Maximum active held bookings per user. Owner approved default: 2 bookings.', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT ("key") DO NOTHING;
