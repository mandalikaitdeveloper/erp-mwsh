-- prisma migrate diff also proposed DROP INDEX for "prqc_reject_replace_one_per_followup",
-- "prqc_reject_replace_reversal_one_per_followup", and "stock_opnames_one_active_per_warehouse".
-- They are raw-SQL partial indexes of earlier migrations that schema.prisma does not show (L014); kept.

-- A MAPE has no upper bound: a forecast far above a small actual exceeds DECIMAL(9,2) (9999999.99).
-- The named CHECK "rm_forecast_model_decisions_mape_check" (not negative) stays on the columns.
-- AlterTable
ALTER TABLE "rm_forecast_model_decisions" ALTER COLUMN "previous_mape" SET DATA TYPE DECIMAL(14,2),
ALTER COLUMN "best_mape" SET DATA TYPE DECIMAL(14,2),
ALTER COLUMN "chosen_mape" SET DATA TYPE DECIMAL(14,2);
