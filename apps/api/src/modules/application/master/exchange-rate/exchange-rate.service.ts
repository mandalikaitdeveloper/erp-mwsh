import prisma from "../../../../config/prisma.js";
import { logger } from "../../../../lib/logger.js";
import { ServiceUnavailableError } from "../../../../lib/errors.js";
import type { ResponseExchangeRateDTO, BiRates } from "./exchange-rate.schema.js";

const STALE_THRESHOLD_MS = 26 * 60 * 60 * 1000;

export const getLatest = async (): Promise<ResponseExchangeRateDTO> => {
  const record = await prisma.exchangeRateHistory.findFirst({
    where: { jpy_sell: { not: null } },
    orderBy: { fetched_at: "desc" },
  });
  if (!record) {
    throw new ServiceUnavailableError("Exchange rate unavailable, please try again later");
  }
  return mapToDTO(record);
};

export const refresh = async (
  fetchFn: () => Promise<BiRates> = defaultFetch
): Promise<ResponseExchangeRateDTO> => {
  try {
    const rates = await fetchFn();
    const record = await prisma.exchangeRateHistory.create({ data: rates });
    return mapToDTO(record);
  } catch (err) {
    logger.error("Exchange rate fetch failed, using fallback", { error: err });
    const latest = await prisma.exchangeRateHistory.findFirst({
      where: { jpy_sell: { not: null } },
      orderBy: { fetched_at: "desc" },
    });
    if (!latest) {
      throw new ServiceUnavailableError("Exchange rate unavailable, please try again later");
    }
    return mapToDTO(latest);
  }
};

// --- Private Helpers ---

const isStale = (fetchedAt: Date): boolean => {
  return Date.now() - fetchedAt.getTime() > STALE_THRESHOLD_MS;
};

const mapToDTO = (record: {
  id: string;
  usd_sell: { toNumber(): number };
  cny_sell: { toNumber(): number };
  eur_sell: { toNumber(): number };
  jpy_sell: { toNumber(): number } | null;
  fetched_at: Date;
}): ResponseExchangeRateDTO => {
  if (!record.jpy_sell) {
    throw new ServiceUnavailableError("Exchange rate unavailable, please try again later");
  }
  return {
    id: record.id,
    base: "IDR",
    rates: {
      USD: record.usd_sell.toNumber(),
      CNY: record.cny_sell.toNumber(),
      EUR: record.eur_sell.toNumber(),
      JPY: record.jpy_sell.toNumber(),
    },
    fetched_at: record.fetched_at,
    stale: isStale(record.fetched_at),
  };
};

// Lazy import to avoid circular dep issues at load time
const defaultFetch = async (): Promise<BiRates> => {
  const { fetchBiRates } = await import("./exchange-rate.worker.js");
  return fetchBiRates();
};
