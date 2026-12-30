-- DropIndex (allow multiple payment attempts per booking; only one pending at a time)
DROP INDEX IF EXISTS "payments_bookingId_key";

-- CreateIndex (partial: at most one pending/initiated payment per booking)
CREATE UNIQUE INDEX "payments_one_pending_per_booking"
  ON "payments"("bookingId")
  WHERE "status" IN ('INITIATED', 'PENDING');

-- CreateIndex (one ticket per leg and passenger)
CREATE UNIQUE INDEX "tickets_bookingLegId_bookingPassengerId_key"
  ON "tickets"("bookingLegId", "bookingPassengerId");

-- CreateIndex (one seat allocation per leg and passenger)
CREATE UNIQUE INDEX "seat_allocations_bookingLegId_bookingPassengerId_key"
  ON "seat_allocations"("bookingLegId", "bookingPassengerId");

-- AddForeignKey not needed; indexes only.
