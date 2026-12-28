-- AlterEnum
ALTER TYPE "ClassBookingStatus" ADD VALUE 'WAITLISTED';

-- AlterTable
ALTER TABLE "ClassSession"
ADD COLUMN "canceledAt" TIMESTAMP(3),
ADD COLUMN "cancelReason" TEXT;

-- AlterTable
ALTER TABLE "ClassBooking"
ADD COLUMN "promotedAt" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "ClassBooking_sessionId_status_createdAt_idx"
ON "ClassBooking"("sessionId", "status", "createdAt");

-- Update partial unique index: at most one non-canceled (CONFIRMED or WAITLISTED) booking per member per session
DROP INDEX "ClassBooking_one_active_per_session_user";

CREATE UNIQUE INDEX "ClassBooking_one_active_per_session_user"
ON "ClassBooking" ("sessionId", "userId")
WHERE "status" <> 'CANCELED';
