-- CreateEnum
CREATE TYPE "LockerStatus" AS ENUM ('FREE', 'RESERVED', 'OCCUPIED', 'OPEN', 'FAULTY');

-- CreateTable
CREATE TABLE "Locker" (
    "id" SERIAL NOT NULL,
    "code" TEXT NOT NULL,
    "status" "LockerStatus" NOT NULL DEFAULT 'FREE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Locker_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LockerReservation" (
    "id" SERIAL NOT NULL,
    "lockerId" INTEGER NOT NULL,
    "userId" INTEGER NOT NULL,
    "reservedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "releasedAt" TIMESTAMP(3),

    CONSTRAINT "LockerReservation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Locker_code_key" ON "Locker"("code");

-- CreateIndex
CREATE INDEX "Locker_status_idx" ON "Locker"("status");

-- CreateIndex
CREATE INDEX "LockerReservation_userId_reservedAt_idx" ON "LockerReservation"("userId", "reservedAt");

-- CreateIndex
CREATE INDEX "LockerReservation_lockerId_reservedAt_idx" ON "LockerReservation"("lockerId", "reservedAt");

-- One active reservation per locker and per user (concurrency guards)
CREATE UNIQUE INDEX "LockerReservation_one_active_per_locker" ON "LockerReservation"("lockerId") WHERE "releasedAt" IS NULL;
CREATE UNIQUE INDEX "LockerReservation_one_active_per_user" ON "LockerReservation"("userId") WHERE "releasedAt" IS NULL;

-- AddForeignKey
ALTER TABLE "LockerReservation" ADD CONSTRAINT "LockerReservation_lockerId_fkey" FOREIGN KEY ("lockerId") REFERENCES "Locker"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LockerReservation" ADD CONSTRAINT "LockerReservation_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
