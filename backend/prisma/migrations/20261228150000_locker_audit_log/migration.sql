-- CreateEnum
CREATE TYPE "LockerAuditAction" AS ENUM ('RESERVE', 'OPEN', 'CLOSE', 'RELEASE', 'FORCE_OPEN', 'FORCE_RELEASE', 'MARK_FAULTY', 'MARK_REPAIRED');

-- CreateTable
CREATE TABLE "LockerAuditLog" (
    "id" SERIAL NOT NULL,
    "lockerId" INTEGER NOT NULL,
    "actorId" INTEGER NOT NULL,
    "targetUserId" INTEGER,
    "action" "LockerAuditAction" NOT NULL,
    "fromStatus" "LockerStatus",
    "toStatus" "LockerStatus",
    "success" BOOLEAN NOT NULL DEFAULT true,
    "reason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LockerAuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "LockerAuditLog_lockerId_createdAt_idx" ON "LockerAuditLog"("lockerId", "createdAt");

-- CreateIndex
CREATE INDEX "LockerAuditLog_actorId_createdAt_idx" ON "LockerAuditLog"("actorId", "createdAt");

-- CreateIndex
CREATE INDEX "LockerAuditLog_createdAt_idx" ON "LockerAuditLog"("createdAt");

-- AddForeignKey
ALTER TABLE "LockerAuditLog" ADD CONSTRAINT "LockerAuditLog_lockerId_fkey" FOREIGN KEY ("lockerId") REFERENCES "Locker"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LockerAuditLog" ADD CONSTRAINT "LockerAuditLog_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LockerAuditLog" ADD CONSTRAINT "LockerAuditLog_targetUserId_fkey" FOREIGN KEY ("targetUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
