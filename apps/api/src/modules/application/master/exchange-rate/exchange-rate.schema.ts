export * from "@erp/shared/master/exchange-rate/exchange-rate.schema";

// Shared type for BI SOAP fetch result — used by service + worker
export type BiRates = {
  usd_sell: number;
  cny_sell: number;
  eur_sell: number;
  jpy_sell: number;
  fetched_at: Date;
};
