export type SupportedCurrency = "USD" | "CNY" | "EUR";

export function convertToIdr(
  amount: number,
  currency: SupportedCurrency,
  rates: Record<SupportedCurrency, number>
): number {
  return Math.round(amount * rates[currency]);
}
