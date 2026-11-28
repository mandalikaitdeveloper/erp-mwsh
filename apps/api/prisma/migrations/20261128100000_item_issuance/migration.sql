-- CreateTable
CREATE TABLE "item_issuances" (
    "id" SERIAL NOT NULL,
    "item_id" TEXT NOT NULL,
    "item_type" "ItemType" NOT NULL,
    "channel_id" INTEGER NOT NULL,
    "year" SMALLINT NOT NULL,
    "month" SMALLINT NOT NULL,
    "qty" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "locked_at" TIMESTAMP(3),
    "locked_by" VARCHAR(100),
    "created_by" VARCHAR(100) NOT NULL,
    "updated_by" VARCHAR(100),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "item_issuances_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "item_issuances_item_type_year_month_idx" ON "item_issuances"("item_type", "year", "month");

-- CreateIndex
CREATE INDEX "item_issuances_item_id_year_month_idx" ON "item_issuances"("item_id", "year", "month");

-- CreateIndex
CREATE INDEX "item_issuances_channel_id_year_month_idx" ON "item_issuances"("channel_id", "year", "month");

-- CreateIndex
CREATE UNIQUE INDEX "item_issuances_item_id_channel_id_year_month_key" ON "item_issuances"("item_id", "channel_id", "year", "month");

-- CreateIndex
CREATE UNIQUE INDEX "items_id_type_key" ON "items"("id", "type");

-- AddForeignKey
ALTER TABLE "item_issuances" ADD CONSTRAINT "item_issuances_item_id_item_type_fkey" FOREIGN KEY ("item_id", "item_type") REFERENCES "items"("id", "type") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "item_issuances" ADD CONSTRAINT "item_issuances_channel_id_fkey" FOREIGN KEY ("channel_id") REFERENCES "issuance_channels"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Hand-written SQL (D13): invariants that schema.prisma cannot show (data.md, BR5).
ALTER TABLE "item_issuances" ADD CONSTRAINT "item_issuances_qty_check" CHECK ("qty" >= 0);

ALTER TABLE "item_issuances" ADD CONSTRAINT "item_issuances_fg_whole_qty_check" CHECK ("item_type" = 'RM' OR "qty" = trunc("qty"));

ALTER TABLE "item_issuances" ADD CONSTRAINT "item_issuances_period_check" CHECK ("month" BETWEEN 1 AND 12 AND "year" BETWEEN 2020 AND 2099);

-- Hand-written SQL: a role that holds an inventory issuance key also gets the matching item issuance key (BR15, AC24).
-- Idempotent: a role that already holds the new key is skipped.

UPDATE "roles" SET "permissions" = array_append("permissions", 'item:fg-issuance:read')
WHERE 'inventory:fg-issuance:read' = ANY("permissions") AND NOT 'item:fg-issuance:read' = ANY("permissions");

UPDATE "roles" SET "permissions" = array_append("permissions", 'item:fg-issuance:write')
WHERE 'inventory:fg-issuance:write' = ANY("permissions") AND NOT 'item:fg-issuance:write' = ANY("permissions");

UPDATE "roles" SET "permissions" = array_append("permissions", 'item:fg-issuance:lock')
WHERE 'inventory:fg-issuance:lock' = ANY("permissions") AND NOT 'item:fg-issuance:lock' = ANY("permissions");

UPDATE "roles" SET "permissions" = array_append("permissions", 'item:fg-issuance:export')
WHERE 'inventory:fg-issuance:export' = ANY("permissions") AND NOT 'item:fg-issuance:export' = ANY("permissions");

UPDATE "roles" SET "permissions" = array_append("permissions", 'item:fg-issuance:import')
WHERE 'inventory:fg-issuance:import' = ANY("permissions") AND NOT 'item:fg-issuance:import' = ANY("permissions");

UPDATE "roles" SET "permissions" = array_append("permissions", 'item:rm-issuance:read')
WHERE 'inventory:rm-issuance:read' = ANY("permissions") AND NOT 'item:rm-issuance:read' = ANY("permissions");

UPDATE "roles" SET "permissions" = array_append("permissions", 'item:rm-issuance:write')
WHERE 'inventory:rm-issuance:write' = ANY("permissions") AND NOT 'item:rm-issuance:write' = ANY("permissions");

UPDATE "roles" SET "permissions" = array_append("permissions", 'item:rm-issuance:lock')
WHERE 'inventory:rm-issuance:lock' = ANY("permissions") AND NOT 'item:rm-issuance:lock' = ANY("permissions");

UPDATE "roles" SET "permissions" = array_append("permissions", 'item:rm-issuance:export')
WHERE 'inventory:rm-issuance:export' = ANY("permissions") AND NOT 'item:rm-issuance:export' = ANY("permissions");

UPDATE "roles" SET "permissions" = array_append("permissions", 'item:rm-issuance:import')
WHERE 'inventory:rm-issuance:import' = ANY("permissions") AND NOT 'item:rm-issuance:import' = ANY("permissions");
