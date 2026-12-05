// The date window of a condition document (docs/modules/warehouse/item-stock/api.md → Request rules; README BR15, AC98).
// The server and the date picker use this one pure function. `today` is the Asia/Jakarta date, `YYYY-MM-DD`.
// The window counts calendar months: `min` is the first day of the month six months before the month of `today`.
export const CONDITION_DATE_WINDOW_MONTHS = 6;

export type ConditionDateBounds = { min: string; max: string };

export function conditionDateBounds(today: string): ConditionDateBounds {
  const [yearText, monthText] = today.split("-");
  const total = Number(yearText) * 12 + (Number(monthText) - 1) - CONDITION_DATE_WINDOW_MONTHS;
  const year = Math.floor(total / 12);
  const month = (total % 12) + 1;
  return { min: `${year}-${String(month).padStart(2, "0")}-01`, max: today };
}
