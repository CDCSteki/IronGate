-- CreateEnum
CREATE TYPE "ClassBookingStatus" AS ENUM ('CONFIRMED', 'CANCELED');

-- CreateTable
CREATE TABLE "ClassBooking" (
    "id" SERIAL NOT NULL,
    "sessionId" INTEGER NOT NULL,
    "userId" INTEGER NOT NULL,
    "status" "ClassBookingStatus" NOT NULL DEFAULT 'CONFIRMED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "canceledAt" TIMESTAMP(3),

    CONSTRAINT "ClassBooking_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ClassBooking_sessionId_status_idx" ON "ClassBooking"("sessionId", "status");

-- CreateIndex
CREATE INDEX "ClassBooking_userId_status_idx" ON "ClassBooking"("userId", "status");

-- Partial unique index: at most one active (CONFIRMED) booking per member per session
CREATE UNIQUE INDEX "ClassBooking_one_active_per_session_user"
ON "ClassBooking" ("sessionId", "userId")
WHERE "status" = 'CONFIRMED';

-- AddForeignKey
ALTER TABLE "ClassBooking" ADD CONSTRAINT "ClassBooking_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "ClassSession"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClassBooking" ADD CONSTRAINT "ClassBooking_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
