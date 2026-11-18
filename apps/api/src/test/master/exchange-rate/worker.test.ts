import { describe, expect, test } from "bun:test";
import {
  BI_MAX_RESPONSE_BYTES,
  buildRateUrl,
  fetchBiRates,
  parseLatestSellRate,
} from "../../../modules/application/master/exchange-rate/exchange-rate.worker.js";

describe("BI exchange-rate worker", () => {
  test("requests the previous seven days to survive weekends and holidays", () => {
    const url = new URL(buildRateUrl("USD", new Date("2026-08-15T08:00:00+07:00")));

    expect(url.searchParams.get("mts")).toBe("USD");
    expect(url.searchParams.get("startdate")).toBe("2026-08-08");
    expect(url.searchParams.get("enddate")).toBe("2026-08-15");
  });

  test("builds a BI request for Japanese yen", () => {
    const url = new URL(buildRateUrl("JPY", new Date("2026-08-15T08:00:00+07:00")));

    expect(url.searchParams.get("mts")).toBe("JPY");
  });

  test("uses the newest selling rate from a multi-day BI response", () => {
    const xml = `<?xml version="1.0" encoding="utf-8"?>
      <DataSet xmlns="http://tempuri.org/">
        <diffgr:diffgram xmlns:diffgr="urn:schemas-microsoft-com:xml-diffgram-v1">
          <NewDataSet xmlns="">
            <Table>
              <nil_subkurslokal>1.00</nil_subkurslokal>
              <jual_subkurslokal>17971.41</jual_subkurslokal>
              <tgl_subkurslokal>2026-08-14T00:00:00+07:00</tgl_subkurslokal>
            </Table>
            <Table>
              <nil_subkurslokal>1.00</nil_subkurslokal>
              <jual_subkurslokal>17965.38</jual_subkurslokal>
              <tgl_subkurslokal>2026-08-13T00:00:00+07:00</tgl_subkurslokal>
            </Table>
          </NewDataSet>
        </diffgr:diffgram>
      </DataSet>`;

    expect(parseLatestSellRate(xml, "USD")).toBe(17971.41);
  });

  test("normalizes JPY quoted per 100 yen to a one-yen rate", () => {
    const xml = `<DataSet>
      <diffgram>
        <NewDataSet>
          <Table>
            <nil_subkurslokal>100.00</nil_subkurslokal>
            <jual_subkurslokal>11277.95</jual_subkurslokal>
            <tgl_subkurslokal>2026-08-14T00:00:00+07:00</tgl_subkurslokal>
          </Table>
        </NewDataSet>
      </diffgram>
    </DataSet>`;

    expect(parseLatestSellRate(xml, "JPY")).toBeCloseTo(112.7795);
  });
});

describe("BI exchange-rate fetch timeout (S23, C04)", () => {
  test("aborts a BI request that does not answer within the timeout", async () => {
    const originalFetch = globalThis.fetch;
    const signals: AbortSignal[] = [];
    // A BI endpoint that never answers: the request ends only when its signal aborts.
    globalThis.fetch = ((_input: RequestInfo | URL, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        const signal = init?.signal;
        if (!signal) {
          setTimeout(() => reject(new Error("fetch called without an abort signal")), 100);
          return;
        }
        signals.push(signal);
        signal.addEventListener("abort", () => reject(signal.reason));
        // The OS can pause the process between two signal creations: model it with a 3 ms pause.
        const pauseUntil = Date.now() + 3;
        while (Date.now() < pauseUntil) {
          // busy wait
        }
      })) as typeof fetch;
    try {
      await expect(fetchBiRates(50)).rejects.not.toThrow("fetch called without an abort signal");
      expect(signals).toHaveLength(4);
      expect(signals.every((signal) => signal.aborted)).toBe(true);
    } finally {
      globalThis.fetch = originalFetch;
    }
  }, 2000);
});

describe("BI exchange-rate response size cap (S23, API10)", () => {
  test("rejects a BI response larger than the cap without buffering it all", async () => {
    const originalFetch = globalThis.fetch;
    const chunk = new Uint8Array(64 * 1024).fill(0x20);
    let pulled = 0;
    // A body that never ends: the reader must stop once the cap is passed.
    globalThis.fetch = (async () =>
      new Response(new ReadableStream<Uint8Array>({
        pull(controller) {
          pulled += 1;
          controller.enqueue(chunk);
        },
      }), { status: 200 })) as unknown as typeof fetch;
    try {
      await expect(fetchBiRates()).rejects.toThrow(/exceeds/);
      // Four currencies run in parallel; each may read the cap plus the stream's prefetched chunks.
      expect(pulled * chunk.byteLength).toBeLessThanOrEqual(4 * (BI_MAX_RESPONSE_BYTES + 2 * chunk.byteLength));
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
