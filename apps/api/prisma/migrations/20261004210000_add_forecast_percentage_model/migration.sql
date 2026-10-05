-- Persist a result marker for rows produced by the FG percentage engine.
-- Additive only: existing statistical model values and all rows are preserved.
ALTER TYPE "ForecastModel" ADD VALUE 'PERCENTAGE';
