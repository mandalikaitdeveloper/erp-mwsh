import { XMLParser } from "fast-xml-parser";
import { logger } from "../../../../lib/logger.js";
import type { BiRates } from "./exchange-rate.schema.js";

const BI_BASE =
    "https://www.bi.go.id/biwebservice/wskursbi.asmx/getSubKursLokal3";
const parser = new XMLParser({ ignoreAttributes: true, removeNSPrefix: true });

type Currency = "USD" | "CNY" | "EUR" | "JPY";

function dateStr(date: Date): string {
    return date.toISOString().slice(0, 10);
}

export function buildRateUrl(currency: Currency, now = new Date()): string {
    const start = new Date(now);
    // ponytail: Seven days covers weekends and short BI holidays; increase the
    // window if BI begins observing longer publication gaps.
    start.setUTCDate(start.getUTCDate() - 7);

    const params = new URLSearchParams({
        mts: currency,
        startdate: dateStr(start),
        enddate: dateStr(now),
    });
    return `${BI_BASE}?${params}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null;
}

export function parseLatestSellRate(xml: string, currency: Currency): number {
    const parsed: unknown = parser.parse(xml);
    if (!isRecord(parsed) || !isRecord(parsed.DataSet)) {
        throw new Error(`BI SOAP ${currency}: invalid DataSet response`);
    }

    const diffgram = parsed.DataSet.diffgram;
    if (!isRecord(diffgram) || !isRecord(diffgram.NewDataSet)) {
        throw new Error(`BI SOAP ${currency}: response contains no rate data`);
    }

    const tableData = diffgram.NewDataSet.Table;
    const tables = (Array.isArray(tableData) ? tableData : [tableData]).filter(isRecord);
    const latest = tables
        .map((table) => ({
            rate: Number(table.jual_subkurslokal) / Number(table.nil_subkurslokal ?? 1),
            timestamp: Date.parse(String(table.tgl_subkurslokal)),
        }))
        .filter(({ rate, timestamp }) => Number.isFinite(rate) && rate > 0 && Number.isFinite(timestamp))
        .sort((a, b) => b.timestamp - a.timestamp)[0];

    if (!latest) {
        throw new Error(`BI SOAP ${currency}: could not parse a valid selling rate`);
    }
    return latest.rate;
}

async function fetchOneRate(currency: Currency): Promise<number> {
    const url = buildRateUrl(currency);

    const res = await fetch(url);
    if (!res.ok) throw new Error(`BI SOAP ${currency} HTTP ${res.status}`);

    const xml = await res.text();
    return parseLatestSellRate(xml, currency);
}

export async function fetchBiRates(): Promise<BiRates> {
    logger.info("Fetching BI exchange rates");

    const [usd_sell, cny_sell, eur_sell, jpy_sell] = await Promise.all([
        fetchOneRate("USD"),
        fetchOneRate("CNY"),
        fetchOneRate("EUR"),
        fetchOneRate("JPY"),
    ]);

    logger.info("BI exchange rates fetched", { usd_sell, cny_sell, eur_sell, jpy_sell });

    return {
        usd_sell,
        cny_sell,
        eur_sell,
        jpy_sell,
        fetched_at: new Date(),
    };
}
