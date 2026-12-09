export * from "@erp/shared/master/exchange-rate/exchange-rate.schema";

// Shared type for BI SOAP fetch result — used by service + worker. It lives in src/lib/exchange-rate.ts.
export type { BiRates } from "../../../../lib/exchange-rate.js";
