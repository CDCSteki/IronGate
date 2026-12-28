-- AlterEnum
ALTER TYPE "LockerAuditAction" ADD VALUE 'AUTO_RELEASE';

-- AlterTable: system actions (scheduled jobs) have no acting user
ALTER TABLE "LockerAuditLog" ALTER COLUMN "actorId" DROP NOT NULL;
