-- DropTable: replace year/month index with year/month/status composite for rm-candidates query
DROP INDEX "rm_work_orders_year_month_idx";

CREATE INDEX "rm_work_orders_year_month_status_idx"
ON "rm_work_orders"("year", "month", "status");
