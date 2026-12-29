-- AlterTable
ALTER TABLE "User" ADD COLUMN "onboardingCompletedAt" DATETIME;

-- CreateTable
CREATE TABLE "Workspace" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "companyName" TEXT NOT NULL,
    "updatedAt" DATETIME NOT NULL
);
