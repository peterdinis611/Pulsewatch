-- AlterTable
ALTER TABLE "Workspace" ADD COLUMN "publicHeadline" TEXT NOT NULL DEFAULT '';
ALTER TABLE "Workspace" ADD COLUMN "publicMessage" TEXT NOT NULL DEFAULT '';
ALTER TABLE "Workspace" ADD COLUMN "publicLogo" BLOB;
ALTER TABLE "Workspace" ADD COLUMN "publicLogoMime" TEXT;
