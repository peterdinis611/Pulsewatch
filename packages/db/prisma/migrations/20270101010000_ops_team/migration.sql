-- AlterTable
ALTER TABLE "Monitor" ADD COLUMN "groupName" TEXT;

-- AlterTable
ALTER TABLE "Incident" ADD COLUMN "resolvedByEmail" TEXT;

-- CreateTable
CREATE TABLE "MonitorTag" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "monitorId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    CONSTRAINT "MonitorTag_monitorId_fkey" FOREIGN KEY ("monitorId") REFERENCES "Monitor" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "IncidentNote" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "incidentId" TEXT NOT NULL,
    "authorEmail" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "IncidentNote_incidentId_fkey" FOREIGN KEY ("incidentId") REFERENCES "Incident" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "MonitorTag_monitorId_name_key" ON "MonitorTag"("monitorId", "name");
CREATE INDEX "MonitorTag_name_idx" ON "MonitorTag"("name");
CREATE INDEX "Monitor_groupName_idx" ON "Monitor"("groupName");
CREATE INDEX "IncidentNote_incidentId_createdAt_idx" ON "IncidentNote"("incidentId", "createdAt");
