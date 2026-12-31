-- CreateEnum
CREATE TYPE "ManifestStatus" AS ENUM ('ACTIVE', 'REVOKED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "BoardingScanResult" AS ENUM ('BOARDED', 'ALREADY_BOARDED', 'DUPLICATE_CONFLICT', 'INVALID_TOKEN', 'TICKET_NOT_FOUND', 'WRONG_TRIP', 'CANCELLED', 'REVOKED', 'EXPIRED_MANIFEST', 'NOT_IN_MANIFEST', 'UNAUTHORIZED', 'MANUAL_ENTRY_REJECTED');

-- CreateEnum
CREATE TYPE "BoardingEventSource" AS ENUM ('ONLINE', 'OFFLINE_SYNC');

-- AlterTable

-- CreateTable
CREATE TABLE "boarding_devices" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "devicePublicId" TEXT NOT NULL,
    "label" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "lastSeenAt" TIMESTAMP(3),
    "disabledAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "boarding_devices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "trip_assignments" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "tripId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "assignedByUserId" TEXT,
    "disabledAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "trip_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "boarding_manifests" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "tripId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "status" "ManifestStatus" NOT NULL DEFAULT 'ACTIVE',
    "isAuthoritative" BOOLEAN NOT NULL DEFAULT false,
    "issuedToUserId" TEXT NOT NULL,
    "issuedByUserId" TEXT NOT NULL,
    "deviceId" TEXT,
    "payload" JSONB NOT NULL,
    "payloadHash" TEXT NOT NULL,
    "signature" TEXT NOT NULL,
    "publicKey" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "revokedByUserId" TEXT,
    "revokeReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "boarding_manifests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "boarding_events" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "tripId" TEXT NOT NULL,
    "manifestId" TEXT,
    "ticketId" TEXT,
    "bookingId" TEXT,
    "bookingLegId" TEXT,
    "localEventId" TEXT,
    "deviceId" TEXT,
    "staffUserId" TEXT NOT NULL,
    "ticketReference" TEXT,
    "seatLabel" TEXT,
    "passengerName" TEXT,
    "result" "BoardingScanResult" NOT NULL,
    "reasonCode" TEXT,
    "source" "BoardingEventSource" NOT NULL DEFAULT 'ONLINE',
    "scannedAt" TIMESTAMP(3) NOT NULL,
    "syncedAt" TIMESTAMP(3),
    "conflictResolvedAt" TIMESTAMP(3),
    "conflictResolvedByUserId" TEXT,
    "resolutionNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "boarding_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "boarding_devices_companyId_idx" ON "boarding_devices"("companyId");

-- CreateIndex
CREATE INDEX "boarding_devices_userId_idx" ON "boarding_devices"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "boarding_devices_userId_devicePublicId_key" ON "boarding_devices"("userId", "devicePublicId");

-- CreateIndex
CREATE INDEX "trip_assignments_companyId_idx" ON "trip_assignments"("companyId");

-- CreateIndex
CREATE INDEX "trip_assignments_tripId_active_idx" ON "trip_assignments"("tripId", "active");

-- CreateIndex
CREATE INDEX "trip_assignments_userId_active_idx" ON "trip_assignments"("userId", "active");

-- CreateIndex
CREATE UNIQUE INDEX "trip_assignments_tripId_userId_role_key" ON "trip_assignments"("tripId", "userId", "role");

-- CreateIndex
CREATE INDEX "boarding_manifests_tripId_status_idx" ON "boarding_manifests"("tripId", "status");

-- CreateIndex
CREATE INDEX "boarding_manifests_companyId_idx" ON "boarding_manifests"("companyId");

-- CreateIndex
CREATE INDEX "boarding_manifests_issuedToUserId_idx" ON "boarding_manifests"("issuedToUserId");

-- CreateIndex
CREATE INDEX "boarding_manifests_deviceId_idx" ON "boarding_manifests"("deviceId");

-- CreateIndex
CREATE UNIQUE INDEX "boarding_manifests_tripId_version_key" ON "boarding_manifests"("tripId", "version");

-- CreateIndex
CREATE INDEX "boarding_events_tripId_scannedAt_idx" ON "boarding_events"("tripId", "scannedAt");

-- CreateIndex
CREATE INDEX "boarding_events_ticketId_idx" ON "boarding_events"("ticketId");

-- CreateIndex
CREATE INDEX "boarding_events_companyId_idx" ON "boarding_events"("companyId");

-- CreateIndex
CREATE INDEX "boarding_events_manifestId_idx" ON "boarding_events"("manifestId");

-- CreateIndex
CREATE INDEX "boarding_events_staffUserId_idx" ON "boarding_events"("staffUserId");

-- CreateIndex
CREATE UNIQUE INDEX "boarding_events_deviceId_localEventId_key" ON "boarding_events"("deviceId", "localEventId");

-- CreateIndex

-- AddForeignKey
ALTER TABLE "boarding_devices" ADD CONSTRAINT "boarding_devices_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "boarding_devices" ADD CONSTRAINT "boarding_devices_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trip_assignments" ADD CONSTRAINT "trip_assignments_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trip_assignments" ADD CONSTRAINT "trip_assignments_tripId_fkey" FOREIGN KEY ("tripId") REFERENCES "trips"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trip_assignments" ADD CONSTRAINT "trip_assignments_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trip_assignments" ADD CONSTRAINT "trip_assignments_assignedByUserId_fkey" FOREIGN KEY ("assignedByUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "boarding_manifests" ADD CONSTRAINT "boarding_manifests_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "boarding_manifests" ADD CONSTRAINT "boarding_manifests_tripId_fkey" FOREIGN KEY ("tripId") REFERENCES "trips"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "boarding_manifests" ADD CONSTRAINT "boarding_manifests_issuedToUserId_fkey" FOREIGN KEY ("issuedToUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "boarding_manifests" ADD CONSTRAINT "boarding_manifests_issuedByUserId_fkey" FOREIGN KEY ("issuedByUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "boarding_manifests" ADD CONSTRAINT "boarding_manifests_revokedByUserId_fkey" FOREIGN KEY ("revokedByUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "boarding_manifests" ADD CONSTRAINT "boarding_manifests_deviceId_fkey" FOREIGN KEY ("deviceId") REFERENCES "boarding_devices"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "boarding_events" ADD CONSTRAINT "boarding_events_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "boarding_events" ADD CONSTRAINT "boarding_events_tripId_fkey" FOREIGN KEY ("tripId") REFERENCES "trips"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "boarding_events" ADD CONSTRAINT "boarding_events_manifestId_fkey" FOREIGN KEY ("manifestId") REFERENCES "boarding_manifests"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "boarding_events" ADD CONSTRAINT "boarding_events_ticketId_fkey" FOREIGN KEY ("ticketId") REFERENCES "tickets"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "boarding_events" ADD CONSTRAINT "boarding_events_deviceId_fkey" FOREIGN KEY ("deviceId") REFERENCES "boarding_devices"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "boarding_events" ADD CONSTRAINT "boarding_events_staffUserId_fkey" FOREIGN KEY ("staffUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "boarding_events" ADD CONSTRAINT "boarding_events_conflictResolvedByUserId_fkey" FOREIGN KEY ("conflictResolvedByUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;


