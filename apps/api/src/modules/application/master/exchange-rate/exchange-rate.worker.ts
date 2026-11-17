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

/** Bank Indonesia answers in about one second; a stalled batch must not hold a refresh or the cron job. One deadline covers all requests of the batch (S23, C04). */
export const BI_FETCH_TIMEOUT_MS = 15_000;

/** A 7-day BI answer is a few kilobytes; anything far larger is not a rate response (S23). */
export const BI_MAX_RESPONSE_BYTES = 256 * 1024;

/** Reads the body as text and stops as soon as it passes `maxBytes`. */
async function readCappedText(res: Response, maxBytes: number, currency: Currency): Promise<string> {
    if (!res.body) return "";
    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > maxBytes) {
            await reader.cancel();
            throw new Error(`BI SOAP ${currency}: response exceeds ${maxBytes} bytes`);
        }
        chunks.push(value);
    }
    return new TextDecoder().decode(Buffer.concat(chunks));
}

async function fetchOneRate(currency: Currency, signal: AbortSignal): Promise<number> {
    const url = buildRateUrl(currency);

    const res = await fetch(url, { signal });
    if (!res.ok) throw new Error(`BI SOAP ${currency} HTTP ${res.status}`);

    const xml = await readCappedText(res, BI_MAX_RESPONSE_BYTES, currency);
    return parseLatestSellRate(xml, currency);
}

export async function fetchBiRates(timeoutMs: number = BI_FETCH_TIMEOUT_MS): Promise<BiRates> {
    logger.info("Fetching BI exchange rates");

    // One deadline for the batch: every request aborts in the same event, so none outlives the rejection.
    const signal = AbortSignal.timeout(timeoutMs);
    const [usd_sell, cny_sell, eur_sell, jpy_sell] = await Promise.all([
        fetchOneRate("USD", signal),
        fetchOneRate("CNY", signal),
        fetchOneRate("EUR", signal),
        fetchOneRate("JPY", signal),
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
