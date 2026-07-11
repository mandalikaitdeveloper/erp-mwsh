import { XMLParser } from "fast-xml-parser";
import { logger } from "../../../../lib/logger.js";
import type { BiRates } from "./exchange-rate.schema.js";

const BI_BASE = "https://www.bi.go.id/biwebservice/wskursbi.asmx/getSubKursLokal3";
const parser = new XMLParser({ ignoreAttributes: true, removeNSPrefix: true });

function todayStr(): string {
  return new Date().toISOString().slice(0, 10);
}

async function fetchOneRate(currency: "USD" | "CNY" | "EUR"): Promise<number> {
  const today = todayStr();
  const url = `${BI_BASE}?mts=${currency}&startdate=${today}&enddate=${today}`;

  const res = await fetch(url);
  if (!res.ok) throw new Error(`BI SOAP ${currency} HTTP ${res.status}`);

  const xml = await res.text();
  const parsed = parser.parse(xml) as Record<string, unknown>;

  const newDataSet = (parsed?.DataSet as Record<string, unknown>)?.diffgram as Record<string, unknown>;
  const tableData = (newDataSet?.NewDataSet as Record<string, unknown>)?.Table as Record<string, unknown>;
  const table = Array.isArray(tableData) ? tableData[0] : tableData;

  const rate = Number(table?.jual_subkurslokal);
  if (!rate || isNaN(rate)) {
    throw new Error(`BI SOAP ${currency}: could not parse jual_subkurslokal from response: ${JSON.stringify(table)}`);
  }
  return rate;
}

export async function fetchBiRates(): Promise<BiRates> {
  logger.info("Fetching BI exchange rates");

  const [usd_sell, cny_sell, eur_sell] = await Promise.all([
    fetchOneRate("USD"),
    fetchOneRate("CNY"),
    fetchOneRate("EUR"),
  ]);

  logger.info("BI exchange rates fetched", { usd_sell, cny_sell, eur_sell });

  return {
    usd_sell,
    cny_sell,
    eur_sell,
    fetched_at: new Date(),
  };
}
