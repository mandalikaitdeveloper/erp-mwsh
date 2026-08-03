-- The unique (year, month) index already supports year-prefix filtering and
-- ordered month retrieval, so the identical non-unique index is redundant.
DROP INDEX "forecast_percentages_year_month_idx";
