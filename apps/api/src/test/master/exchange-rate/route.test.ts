import { describe, test, expect, beforeAll, afterAll, mock } from "bun:test";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { getAllPermissions } from "../../../lib/permissions.js";
import { TEST_SUPERADMIN_ID, TEST_STAFF_ID } from "../../setup.js";

const ALL_PERMS = getAllPermissions().map((p) => p.key);
let superToken: string;
let noPermToken: string;

// Mock fetch for BI SOAP calls in POST /refresh tests
const originalFetch = globalThis.fetch;
const mockFetch = mock(async (input: RequestInfo | URL) => {
  const url = String(input);
  if (url.includes("bi.go.id")) {
    const currency = new URL(url).searchParams.get("mts") ?? "USD";
    const xml = `<?xml version="1.0" encoding="utf-8"?>
<DataSet xmlns="http://www.bi.go.id/">
  <diffgr:diffgram xmlns:diffgr="urn:schemas-microsoft-com:xml-diffgram-v1">
    <NewDataSet>
      <Table><mts_kode>${currency}</mts_kode><nil_subkurslokal>1</nil_subkurslokal><jual_subkurslokal>16250</jual_subkurslokal><tgl_subkurslokal>2026-08-14T00:00:00+07:00</tgl_subkurslokal></Table>
    </NewDataSet>
  </diffgr:diffgram>
</DataSet>`;
    return new Response(xml, { status: 200, headers: { "Content-Type": "text/xml" } });
  }
  return originalFetch(input);
}) as unknown as typeof fetch;

beforeAll(async () => {
  superToken = await encryptAccess({ sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: ALL_PERMS, is_system: true, email: "superadmin@test.local" });
  noPermToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: [], is_system: false, email: "staff@test.local" });

  // Seed one exchange rate record for GET / tests
  await prisma.exchangeRateHistory.create({
    data: {
      usd_sell: 16000,
      cny_sell: 2200,
      eur_sell: 17500,
      jpy_sell: 108,
      fetched_at: new Date(),
    },
  });
});

afterAll(async () => {
  globalThis.fetch = originalFetch;
  await prisma.exchangeRateHistory.deleteMany({
    where: { fetched_at: { gte: new Date(Date.now() - 48 * 60 * 60 * 1000) } },
  });
});

const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

describe("GET /api/app/master/exchange-rates", () => {
  test("200 returns exchange rate DTO", async () => {
    const res = await app.request("/api/app/master/exchange-rates", {
      headers: auth(superToken),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      data: { id: string; base: string; rates: { USD: number; CNY: number; EUR: number; JPY: number }; stale: boolean };
    };
    expect(body.data.base).toBe("IDR");
    expect(body.data.rates).toHaveProperty("USD");
    expect(body.data.rates).toHaveProperty("CNY");
    expect(body.data.rates).toHaveProperty("EUR");
    expect(body.data.rates).toHaveProperty("JPY");
    expect(typeof body.data.stale).toBe("boolean");
  });

  test("401 without token", async () => {
    const res = await app.request("/api/app/master/exchange-rates");
    expect(res.status).toBe(401);
  });
});

describe("POST /api/app/master/exchange-rates/refresh", () => {
  test("403 without permission", async () => {
    const res = await app.request("/api/app/master/exchange-rates/refresh", {
      method: "POST",
      headers: auth(noPermToken),
    });
    expect(res.status).toBe(403);
  });

  test("401 without token", async () => {
    const res = await app.request("/api/app/master/exchange-rates/refresh", {
      method: "POST",
    });
    expect(res.status).toBe(401);
  });

  test("200 with permission — returns fresh rate", async () => {
    globalThis.fetch = mockFetch;

    const res = await app.request("/api/app/master/exchange-rates/refresh", {
      method: "POST",
      headers: auth(superToken),
    });

    globalThis.fetch = originalFetch;

    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      data: { base: string; stale: boolean; rates: { USD: number } };
    };
    expect(body.data.base).toBe("IDR");
    expect(body.data.stale).toBe(false);
    expect(body.data.rates.USD).toBe(16250);
  });
});
