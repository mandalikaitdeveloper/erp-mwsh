import { apiFetch } from "@/lib/api";
import { ResponseExchangeRateSchema, type ResponseExchangeRateDTO } from "./exchange-rate.schema";

// BE mounts exchange-rate under master: /api/app/master/exchange-rates
const BASE = "/master/exchange-rates";

// parse runs z.coerce.date() so fetched_at is a real Date, not the ISO string from API
export const getRates = async (): Promise<ResponseExchangeRateDTO> =>
    ResponseExchangeRateSchema.parse(await apiFetch(BASE));
export const refreshRates = async (): Promise<ResponseExchangeRateDTO> =>
    ResponseExchangeRateSchema.parse(await apiFetch(`${BASE}/refresh`, { method: "POST" }));
