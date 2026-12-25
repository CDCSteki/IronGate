-- CreateTable
CREATE TABLE "Visit" (
    "id" SERIAL NOT NULL,
    "userId" INTEGER NOT NULL,
    "checkInAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "checkOutAt" TIMESTAMP(3),
    "checkInById" INTEGER,
    "checkOutById" INTEGER,

    CONSTRAINT "Visit_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Visit_userId_checkInAt_idx" ON "Visit"("userId", "checkInAt");

-- CreateIndex
CREATE INDEX "Visit_checkOutAt_idx" ON "Visit"("checkOutAt");

-- One open visit per user (concurrency guard)
CREATE UNIQUE INDEX "Visit_one_open_per_user" ON "Visit"("userId") WHERE "checkOutAt" IS NULL;

-- AddForeignKey
ALTER TABLE "Visit" ADD CONSTRAINT "Visit_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;