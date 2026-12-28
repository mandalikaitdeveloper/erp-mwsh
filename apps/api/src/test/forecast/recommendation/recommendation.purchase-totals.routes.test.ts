import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { ResponseRecommendationPurchaseTotalsSchema } from "@erp/shared/forecast/recommendation/recommendation.schema";
import { useApprovalRelease } from "../../fixtures/recommendation-release.js";
import { UNKNOWN_ID } from "../../prodev/prodev.seed.js";
import { createItemRm, createWorkOrder } from "../sign-off/sign-off.fixtures.js";
import { BASE, KEY, cleanupT27, codeOf, dataOf, get, tokenWith } from "./recommendation.fixtures.js";

// T33 (be-totals): GET /api/app/forecast/recommendation/unit/purchase-totals (BR18, AC33, S01, S05). The periods of this file are in 2058.
const YEAR = 2058;

const totalsUrl = (extra: Record<string, string> = {}): string =>
  `${BASE}/unit/purchase-totals?${new URLSearchParams({ kind: "RM_GROUP", key: "FP_LOCAL", month: "12", year: String(YEAR), ...extra }).toString()}`;

let submit: string;
beforeAll(async () => {
  await cleanupT27();
  submit = await tokenWith([KEY.submit, KEY.read]);
});
beforeEach(cleanupT27);
afterAll(cleanupT27);

useApprovalRelease();

describe("GET unit/purchase-totals: access (S01, S05)", () => {
  test("401 without a token", async () => {
    expect((await get(totalsUrl())).status).toBe(401);
  });

  test("Given a token with only forecast:rm:read, then 403", async () => {
    const res = await get(totalsUrl(), await tokenWith([KEY.read]));

    expect(res.status).toBe(403);
    expect(await codeOf(res)).toBe("FORBIDDEN");
  });

  test("Given a token with only forecast:rm:approve, then 200", async () => {
    expect((await get(totalsUrl(), await tokenWith([KEY.approve]))).status).toBe(200);
  });

  test("Given an unknown Projection, then 404 for a holder of forecast:rm:submit", async () => {
    const res = await get(totalsUrl({ kind: "PRODEV", key: UNKNOWN_ID }), submit);

    expect(res.status).toBe(404);
  });
});

describe("GET unit/purchase-totals: the answer (AC33)", () => {
  test("AC33 Given unit FP_LOCAL December with 3 APPROVED WOs, then the envelope holds 3 rows and the summary", async () => {
    for (const [index, quantity] of [10, 20, 30].entries()) {
      const item = await createItemRm(`PTR${index}`, "FP_LOCAL");
      await createWorkOrder(item.id, quantity, { period: { month: 12, year: YEAR }, status: "APPROVED" });
    }

    const res = await get(totalsUrl(), submit);

    expect(res.status).toBe(200);
    const data = ResponseRecommendationPurchaseTotalsSchema.parse(await dataOf(res));
    expect(data).toMatchObject({ total: 3, page: 1, take: 20, summary: { wo_count: 3, fully_allocated_count: 0, open_count: 3 } });
    expect(data.items.map((row) => row.quantity)).toEqual([10, 20, 30]);
  });
});

describe("GET unit/purchase-totals: validation", () => {
  test("Given take above 100, then 400", async () => {
    expect((await get(totalsUrl({ take: "101" }), submit)).status).toBe(400);
  });

  test("Given page 0 or a bad key for the kind, then 400", async () => {
    expect((await get(totalsUrl({ page: "0" }), submit)).status).toBe(400);
    expect((await get(totalsUrl({ key: "NOPE" }), submit)).status).toBe(400);
  });
});
