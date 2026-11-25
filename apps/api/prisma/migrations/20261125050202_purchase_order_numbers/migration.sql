-- [table] Registry of every PO number ever given (BR10, BR11, D13). Prisma generated this block.
-- CreateTable
CREATE TABLE "purchase_order_numbers" (
    "po_number" VARCHAR(20) NOT NULL,
    "po_id" TEXT NOT NULL,
    "current_po_id" TEXT,
    "assigned_at" TIMESTAMP(3) NOT NULL,
    "assigned_by" VARCHAR(100) NOT NULL,
    "retired_at" TIMESTAMP(3),
    "retired_by" VARCHAR(100),

    CONSTRAINT "purchase_order_numbers_pkey" PRIMARY KEY ("po_number")
);

-- CreateIndex
CREATE UNIQUE INDEX "purchase_order_numbers_current_po_id_key" ON "purchase_order_numbers"("current_po_id");

-- CreateIndex
CREATE INDEX "purchase_order_numbers_po_id_idx" ON "purchase_order_numbers"("po_id");

-- AddForeignKey
ALTER TABLE "purchase_order_numbers" ADD CONSTRAINT "purchase_order_numbers_po_id_fkey" FOREIGN KEY ("po_id") REFERENCES "purchase_orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- [checks] D13: one current number per PO, backed by the database. Prisma cannot model a CHECK.
-- The primary key already makes a number single-use, ever (BR10, BR11). The unique current_po_id
-- allows one current number per PO (nulls do not collide). These two CHECKs tie current_po_id to
-- the retired state and to the owner PO.
ALTER TABLE "purchase_order_numbers"
  ADD CONSTRAINT "purchase_order_numbers_current_matches_retired"
  CHECK (("retired_at" IS NULL) = ("current_po_id" IS NOT NULL));

ALTER TABLE "purchase_order_numbers"
  ADD CONSTRAINT "purchase_order_numbers_current_is_owner"
  CHECK ("current_po_id" IS NULL OR "current_po_id" = "po_id");

-- [backfill] BR11: one current row for every PO that already has a number. Insert only; no existing
-- row changes. It runs before the trigger exists, so the trigger does not fire for these rows.
INSERT INTO "purchase_order_numbers" ("po_number", "po_id", "current_po_id", "assigned_at", "assigned_by")
SELECT "po_number", "id", "id", COALESCE("ordered_at", "updated_at"), COALESCE("ordered_by", 'migration')
FROM "purchase_orders"
WHERE "po_number" IS NOT NULL;

-- [trigger] Every writer of purchase_orders.po_number goes through the registry (design r2 F1, D13).
-- The trigger acts only when the number changes. It retires the old number, then registers the new
-- one as current. A number that the registry already holds, current or retired, fails on the primary
-- key (SQLSTATE 23505) and rolls back the whole write (BR10, BR11). The actor is
-- purchase_orders.updated_by (NOT NULL); the time is UTC, like purchase_document_sequences.
CREATE OR REPLACE FUNCTION "purchase_orders_number_registry"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF OLD."po_number" IS NOT DISTINCT FROM NEW."po_number" THEN
      RETURN NEW;
    END IF;
    IF OLD."po_number" IS NOT NULL THEN
      UPDATE "purchase_order_numbers"
      SET "retired_at" = NOW() AT TIME ZONE 'UTC',
          "retired_by" = NEW."updated_by",
          "current_po_id" = NULL
      WHERE "po_number" = OLD."po_number";
    END IF;
  END IF;

  IF NEW."po_number" IS NOT NULL THEN
    INSERT INTO "purchase_order_numbers" ("po_number", "po_id", "current_po_id", "assigned_at", "assigned_by")
    VALUES (NEW."po_number", NEW."id", NEW."id", NOW() AT TIME ZONE 'UTC', NEW."updated_by");
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER "purchase_orders_number_registry"
AFTER INSERT OR UPDATE OF "po_number" ON "purchase_orders"
FOR EACH ROW EXECUTE FUNCTION "purchase_orders_number_registry"();
