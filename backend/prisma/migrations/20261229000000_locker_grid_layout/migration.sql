-- Add physical grid coordinates (row, col) to Locker and backfill existing rows (8 columns per row).
ALTER TABLE "Locker" ADD COLUMN "row" INTEGER;
ALTER TABLE "Locker" ADD COLUMN "col" INTEGER;

WITH numbered AS (
  SELECT "id", (ROW_NUMBER() OVER (ORDER BY "code" ASC, "id" ASC) - 1) AS rn
  FROM "Locker"
)
UPDATE "Locker" l
SET "row" = (n.rn / 8)::INTEGER,
    "col" = (n.rn % 8)::INTEGER
FROM numbered n
WHERE l."id" = n."id";

ALTER TABLE "Locker" ALTER COLUMN "row" SET NOT NULL;
ALTER TABLE "Locker" ALTER COLUMN "col" SET NOT NULL;

CREATE UNIQUE INDEX "Locker_row_col_key" ON "Locker"("row", "col");
