-- Lock the exchange-rate snapshot on RM Work Order approval.
ALTER TABLE "rm_work_orders" ADD COLUMN "exchange_rate_history_id" TEXT;

ALTER TABLE "rm_work_orders"
  ADD CONSTRAINT "rm_work_orders_exchange_rate_history_id_fkey"
  FOREIGN KEY ("exchange_rate_history_id") REFERENCES "exchange_rate_history"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE INDEX "rm_work_orders_exchange_rate_history_id_idx" ON "rm_work_orders"("exchange_rate_history_id");

-- Backfill already-approved Work Orders with the snapshot in force at approval time.
UPDATE "rm_work_orders" wo
SET "exchange_rate_history_id" = (
  SELECT h."id" FROM "exchange_rate_history" h
  WHERE h."usd_sell" > 0 AND h."cny_sell" > 0 AND h."eur_sell" > 0 AND h."jpy_sell" > 0
    AND h."fetched_at" <= wo."approved_at"
  ORDER BY h."fetched_at" DESC
  LIMIT 1
)
WHERE wo."status" = 'APPROVED' AND wo."approved_at" IS NOT NULL AND wo."exchange_rate_history_id" IS NULL;
