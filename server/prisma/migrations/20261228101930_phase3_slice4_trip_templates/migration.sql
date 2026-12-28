-- CreateTable
CREATE TABLE "trip_templates" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "routeId" TEXT NOT NULL,
    "vehicleId" TEXT NOT NULL,
    "seatLayoutId" TEXT NOT NULL,
    "departureTime" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "trip_templates_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "trip_templates_companyId_idx" ON "trip_templates"("companyId");

-- AddForeignKey
ALTER TABLE "trip_templates" ADD CONSTRAINT "trip_templates_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trip_templates" ADD CONSTRAINT "trip_templates_routeId_fkey" FOREIGN KEY ("routeId") REFERENCES "routes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trip_templates" ADD CONSTRAINT "trip_templates_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "vehicles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trip_templates" ADD CONSTRAINT "trip_templates_seatLayoutId_fkey" FOREIGN KEY ("seatLayoutId") REFERENCES "seat_layouts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
