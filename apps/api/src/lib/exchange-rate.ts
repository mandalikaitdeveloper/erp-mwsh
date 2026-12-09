import type { Prisma } from "@prisma/client";
import type { ResponseExchangeRateDTO } from "@erp/shared/master/exchange-rate/exchange-rate.schema";
import prisma from "../config/prisma.js";
import { ServiceUnavailableError } from "./errors.js";

/** Shared type for the BI SOAP fetch result: used by the exchange rate service and worker. */
export type BiRates = {
  usd_sell: number;
  cny_sell: number;
  eur_sell: number;
  jpy_sell: number;
  fetched_at: Date;
};

/** A rate older than this is stale: 26 hours, so one missed weekday fetch does not flag it at once. */
export const RATE_STALE_MS = 26 * 60 * 60 * 1000;

/** Defaults to the app client; tests pass a transaction client to exercise an empty table without deleting shared rows. */
export type ExchangeRateClient = Pick<Prisma.TransactionClient, "exchangeRateHistory">;

const isStale = (fetchedAt: Date): boolean => Date.now() - fetchedAt.getTime() > RATE_STALE_MS;

export const mapExchangeRateToDTO = (record: {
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

/** Latest stored rate with a JPY value. Answers 503 when no row exists. */
export const getLatest = async (client: ExchangeRateClient = prisma): Promise<ResponseExchangeRateDTO> => {
  const record = await client.exchangeRateHistory.findFirst({
    where: { jpy_sell: { not: null } },
    orderBy: { fetched_at: "desc" },
  });
  if (!record) {
    throw new ServiceUnavailableError("Exchange rate unavailable, please try again later");
  }
  return mapExchangeRateToDTO(record);
};
