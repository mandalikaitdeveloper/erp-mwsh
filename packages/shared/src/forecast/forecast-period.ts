export const FORECAST_PERIOD_RANGE_ERROR = "Periode forecast harus berada antara tahun 2000 dan 2100";

/** Validate the entire generated horizon, including the final month. */
export function isForecastPeriodRangeValid(year: number, month: number, horizon: number): boolean {
  if (![year, month, horizon].every(Number.isInteger)) return false;
  const finalPeriod = year * 12 + month - 1 + horizon - 1;
  return year >= 2000 && month >= 1 && month <= 12 && horizon >= 1 &&
    horizon <= 12 && finalPeriod <= 2100 * 12 + 11;
}
