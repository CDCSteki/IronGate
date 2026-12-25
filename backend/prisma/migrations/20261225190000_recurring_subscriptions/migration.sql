-- AlterEnum
ALTER TYPE "PaymentStatus" ADD VALUE 'CANCELED';

-- AlterTable
ALTER TABLE "SubscriptionPlan" ADD COLUMN "recurring" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "recurringFloorCents" INTEGER,
ADD COLUMN "recurringStepCents" INTEGER;

-- AlterTable
ALTER TABLE "Subscription" ADD COLUMN "autoRenew" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "cycles" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "canceledAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Payment" ADD COLUMN "description" TEXT;

-- Existing active subscriptions have completed one billing cycle
UPDATE "Subscription" SET "cycles" = 1 WHERE "status" IN ('ACTIVE', 'EXPIRED');
