-- Step 1: Tambah kolom nullable dulu (agar tidak break data existing)
ALTER TABLE "suppliers" ADD COLUMN "code" VARCHAR(15);

-- Step 2: Backfill semua row existing dengan kode auto-generate
-- Format: SUP-{5char prefix dari name}-{4-digit seq per prefix}
WITH ranked AS (
  SELECT
    id,
    LPAD(UPPER(LEFT(REGEXP_REPLACE(name, '[^A-Za-z0-9]', '', 'g'), 5)), 5, 'X') AS prefix,
    ROW_NUMBER() OVER (
      PARTITION BY LPAD(UPPER(LEFT(REGEXP_REPLACE(name, '[^A-Za-z0-9]', '', 'g'), 5)), 5, 'X')
      ORDER BY created_at
    ) AS seq
  FROM "suppliers"
)
UPDATE "suppliers" s
SET code = 'SUP-' || r.prefix || '-' || LPAD(r.seq::text, 4, '0')
FROM ranked r
WHERE s.id = r.id;

-- Step 3: Enforce NOT NULL + UNIQUE (semua row sudah punya code dari backfill)
ALTER TABLE "suppliers" ALTER COLUMN "code" SET NOT NULL;
ALTER TABLE "suppliers" ADD CONSTRAINT "suppliers_code_key" UNIQUE ("code");
