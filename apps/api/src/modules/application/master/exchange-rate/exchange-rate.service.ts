import prisma from "../../../../config/prisma.js";
import { logger } from "../../../../lib/logger.js";
import { getLatest, mapExchangeRateToDTO, type BiRates, type ExchangeRateClient } from "../../../../lib/exchange-rate.js";
import type { ResponseExchangeRateDTO } from "./exchange-rate.schema.js";

export const refresh = async (
  fetchFn: () => Promise<BiRates> = defaultFetch,
  client: ExchangeRateClient = prisma,
): Promise<ResponseExchangeRateDTO> => {
  try {
    const rates = await fetchFn();
    const record = await client.exchangeRateHistory.create({ data: rates });
    return mapExchangeRateToDTO(record);
  } catch (err) {
    logger.error("Exchange rate fetch failed, using fallback", { error: err });
    return getLatest(client);
  }
};

// Lazy import to avoid circular dep issues at load time
const defaultFetch = async (): Promise<BiRates> => {
  const { fetchBiRates } = await import("./exchange-rate.worker.js");
  return fetchBiRates();
};
