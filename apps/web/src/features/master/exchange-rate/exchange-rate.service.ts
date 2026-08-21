import { apiFetch } from "@/lib/api";
import { ResponseExchangeRateSchema, type ResponseExchangeRateDTO } from "./exchange-rate.schema";

// BE mounts exchange-rate under master: /api/app/master/exchange-rates
const BASE = "/master/exchange-rates";

// Explicit response parsing revives fetched_at into a real Date from the wire string.
export const getRates = async (): Promise<ResponseExchangeRateDTO> =>
    ResponseExchangeRateSchema.parse(await apiFetch(BASE));
export const refreshRates = async (): Promise<ResponseExchangeRateDTO> =>
    ResponseExchangeRateSchema.parse(await apiFetch(`${BASE}/refresh`, { method: "POST" }));
