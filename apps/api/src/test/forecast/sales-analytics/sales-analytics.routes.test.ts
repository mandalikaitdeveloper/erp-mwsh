import { afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import app from "../../../app.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { TEST_STAFF_ID } from "../../setup.js";
import {
  ResponseSalesAnalyticsChannelListSchema,
  ResponseSalesAnalyticsListSchema,
  ResponseSalesAnalyticsSummarySchema,
} from "@erp/shared/forecast/sales-analytics/sales-analytics.schema";
import { ACTOR, cleanupSalesAnalytics, createChannel, createFg, setIssuance } from "./sales-analytics.fixtures.js";

const BASE = "/api/app/forecast/sales-analytics";
// Closed months in the past, so the real clock accepts them.
const PERIOD = "start_year=2026&start_month=1&end_year=2026&end_month=2";

let noPermToken: string;
let readToken: string;

beforeAll(async () => {
  const token = (perms: string[]) => encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms, is_system: false, email: ACTOR });
  noPermToken = await token([]);
  readToken = await token(["forecast:read"]);
});
beforeEach(cleanupSalesAnalytics);
afterEach(cleanupSalesAnalytics);

const get = (path: string, token?: string) =>
  app.request(`${BASE}${path}`, { method: "GET", headers: token ? { Authorization: `Bearer ${token}` } : {} });

describe("401 and 403 (BR13, AB1)", () => {
  test("list, summary, and channels return 401 without a token", async () => {
    const responses = await Promise.all([get(""), get("/summary"), get("/channels")]);

    expect(responses.map((response) => response.status)).toEqual([401, 401, 401]);
  });

  test("list, summary, and channels return 403 without forecast:read", async () => {
    const responses = await Promise.all([get("", noPermToken), get("/summary", noPermToken), get("/channels", noPermToken)]);

    expect(responses.map((response) => response.status)).toEqual([403, 403, 403]);
  });
});

describe("list", () => {
  test("returns the shared list shape for forecast:read", async () => {
    const fg = await createFg("A");
    const x = await createChannel("X");
    await setIssuance(fg.id, x.id, 2026, 2, 40);

    const response = await get(`?${PERIOD}&search=FSA`, readToken);

    expect(response.status).toBe(200);
    const body = (await response.json()) as { status: string; data: unknown };
    const data = ResponseSalesAnalyticsListSchema.parse(body.data);
    expect(data.items[0]).toMatchObject({ fg_code: "FSA-A", total_quantity: 40 });
    expect(data.periods).toEqual([{ year: 2026, month: 1 }, { year: 2026, month: 2 }]);
  });

  test("AC5: an end after the latest closed period is 422", async () => {
    const response = await get("?start_year=2099&start_month=11&end_year=2099&end_month=12", readToken);

    expect(response.status).toBe(422);
    expect(((await response.json()) as { code?: string }).code).toBe("VALIDATION_ERROR");
  });

  test("AC6: 25 months is 422; 24 months is 200", async () => {
    const tooLong = await get("?start_year=2024&start_month=1&end_year=2026&end_month=1", readToken);
    const ok = await get("?start_year=2024&start_month=2&end_year=2026&end_month=1", readToken);

    expect(tooLong.status).toBe(422);
    expect(ok.status).toBe(200);
  });

  test("AC8: an unknown channel code is 422", async () => {
    const response = await get("?channel_codes=NOPE", readToken);

    expect(response.status).toBe(422);
  });

  test("AC14: sort_by outside the whitelist is 422", async () => {
    expect((await get("?sort_by=price", readToken)).status).toBe(422);
    expect((await get("?sort_by=fg_name;DROP", readToken)).status).toBe(422);
  });

  test("a bad tab, a take over 100, a partial period, and an unknown key are 422", async () => {
    const responses = await Promise.all([
      get("?tab=other", readToken),
      get("?take=101", readToken),
      get("?start_year=2026", readToken),
      get("?unknown=1", readToken),
    ]);

    expect(responses.map((response) => response.status)).toEqual([422, 422, 422, 422]);
  });
});

describe("summary", () => {
  test("returns the monthly totals for forecast:read", async () => {
    const fg = await createFg("A");
    const x = await createChannel("X");
    await setIssuance(fg.id, x.id, 2026, 1, 10);
    await setIssuance(fg.id, x.id, 2026, 2, 15);

    const response = await get(`/summary?${PERIOD}`, readToken);

    expect(response.status).toBe(200);
    const data = ResponseSalesAnalyticsSummarySchema.parse(((await response.json()) as { data: unknown }).data);
    expect(data.summary.map((item) => item.quantity)).toContain(15);
    expect(data.periods).toHaveLength(2);
  });

  test("search, sort, and paging keys are 422", async () => {
    const responses = await Promise.all([get("/summary?search=a", readToken), get("/summary?sort_by=fg_name", readToken), get("/summary?page=2", readToken)]);

    expect(responses.map((response) => response.status)).toEqual([422, 422, 422]);
  });

  test("AC5 and AC8 apply to the summary", async () => {
    expect((await get("/summary?start_year=2099&start_month=11&end_year=2099&end_month=12", readToken)).status).toBe(422);
    expect((await get("/summary?channel_codes=NOPE", readToken)).status).toBe(422);
  });
});

describe("channels", () => {
  test("lists every channel for forecast:read", async () => {
    await createChannel("X");
    await createChannel("OFF", { is_active: false });

    const response = await get("/channels", readToken);

    expect(response.status).toBe(200);
    const data = ResponseSalesAnalyticsChannelListSchema.parse(((await response.json()) as { data: unknown }).data);
    expect(data.map((channel) => channel.code)).toEqual(expect.arrayContaining(["FSA_X", "FSA_OFF"]));
  });
});
