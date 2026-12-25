-- AlterTable
ALTER TABLE "Visit"
ADD COLUMN "overrideReason" TEXT,
ADD COLUMN "autoCheckedOut" BOOLEAN NOT NULL DEFAULT false;
