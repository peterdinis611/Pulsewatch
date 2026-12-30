-- AlterTable
ALTER TABLE "Workspace" ADD COLUMN "quietHoursEnabled" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Workspace" ADD COLUMN "quietHoursStart" TEXT NOT NULL DEFAULT '22:00';
ALTER TABLE "Workspace" ADD COLUMN "quietHoursEnd" TEXT NOT NULL DEFAULT '07:00';
ALTER TABLE "Workspace" ADD COLUMN "publicStatusEnabled" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "Monitor" ADD COLUMN "showOnStatusPage" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "Monitor" ADD COLUMN "incidentHold" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "Incident" ADD COLUMN "acknowledgedAt" DATETIME;
ALTER TABLE "Incident" ADD COLUMN "acknowledgedByEmail" TEXT;
ALTER TABLE "Incident" ADD COLUMN "lastReminderAt" DATETIME;

-- CreateTable
CREATE TABLE "MaintenanceWindow" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "monitorId" TEXT,
    "title" TEXT NOT NULL,
    "startsAt" DATETIME NOT NULL,
    "endsAt" DATETIME NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "MaintenanceWindow_monitorId_fkey" FOREIGN KEY ("monitorId") REFERENCES "Monitor" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "MaintenanceWindow_startsAt_endsAt_idx" ON "MaintenanceWindow"("startsAt", "endsAt");
CREATE INDEX "MaintenanceWindow_monitorId_idx" ON "MaintenanceWindow"("monitorId");
