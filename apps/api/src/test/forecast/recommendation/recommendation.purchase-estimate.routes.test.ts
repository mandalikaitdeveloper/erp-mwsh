import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { ResponseRecommendationPurchaseEstimateSchema } from "@erp/shared/forecast/recommendation/recommendation.schema";
import { useApprovalRelease } from "../../fixtures/recommendation-release.js";
import { createProdevWorkOrder, seedProjection, UNKNOWN_ID } from "../../prodev/prodev.seed.js";
import { createRmItem } from "../../prodev/prodev.fixtures.js";
import { createItemRm, createWorkOrder } from "../sign-off/sign-off.fixtures.js";
import { BASE, KEY, cleanupT27, codeOf, dataOf, get, tokenWith } from "./recommendation.fixtures.js";

// T9 (be-estimate): GET /api/app/forecast/recommendation/unit/purchase-estimate (BR1, BR10, AC2, AB1, AB2, AB4, S01, S05).
// The RM units sit in 2059 and the Prodev unit in the launch window of its Projection (2031).
const YEAR = 2059;
const ESTIMATE_KEY = "forecast:rm:purchase-estimate:read";
const PROJECTION_YEAR = 2031;

const estimateUrl = (extra: Record<string, string> = {}): string =>
  `${BASE}/unit/purchase-estimate?${new URLSearchParams({ kind: "RM_GROUP", key: "FP_LOCAL", month: "12", year: String(YEAR), ...extra }).toString()}`;

const PRICE_KEYS = ["unit_price", "estimate", "idr_value"] as const;

/** Every object key at any depth of a JSON value. */
const keysOf = (value: unknown): string[] => {
  if (Array.isArray(value)) return value.flatMap(keysOf);
  if (value !== null && typeof value === "object") return Object.entries(value).flatMap(([key, inner]) => [key, ...keysOf(inner)]);
  return [];
};

let holder: string;
beforeAll(async () => {
  await cleanupT27();
  holder = await tokenWith([ESTIMATE_KEY, KEY.read]);
});
beforeEach(cleanupT27);
afterAll(cleanupT27);

describe("GET unit/purchase-estimate: the release guard (N9)", () => {
  test("Given the release is null, then a token without the key gets 403 and a holder of the key gets 503", async () => {
    const without = await get(estimateUrl(), await tokenWith([KEY.read, KEY.submit, KEY.approve]));
    expect(without.status).toBe(403);

    const res = await get(estimateUrl(), holder);
    expect(res.status).toBe(503);
    expect(await codeOf(res)).toBe("RECOMMENDATION_NOT_RELEASED");
  });
});

describe("GET unit/purchase-estimate: access (BR1, BR10, AC2, AB1, S01, S05)", () => {
  useApprovalRelease();

  test("401 without a token", async () => {
    expect((await get(estimateUrl())).status).toBe(401);
  });

  test("AC2 AB1 Given a token with forecast:rm:read and without the key, then 403", async () => {
    const res = await get(estimateUrl(), await tokenWith([KEY.read]));

    expect(res.status).toBe(403);
    expect(await codeOf(res)).toBe("FORBIDDEN");
  });

  test("AB1 Given a token with submit, approve, or purchase:po:local:read and without the key, then 403 for each", async () => {
    for (const perms of [[KEY.read, KEY.submit], [KEY.read, KEY.approve], [KEY.read, KEY.submit, KEY.approve, "purchase:po:local:read"], ["purchase:po:local:read"]]) {
      expect((await get(estimateUrl(), await tokenWith(perms))).status).toBe(403);
    }
  });

  test("Given a token with only the key, then 200 and the body passes the shared response schema", async () => {
    const item = await createItemRm("PEA", "FP_LOCAL");
    await createWorkOrder(item.id, 5, { period: { month: 12, year: YEAR }, status: "APPROVED" });

    const res = await get(estimateUrl(), await tokenWith([ESTIMATE_KEY]));

    expect(res.status).toBe(200);
    const data = ResponseRecommendationPurchaseEstimateSchema.parse(await dataOf(res));
    expect(data.unit).toMatchObject({ kind: "RM_GROUP", key: "FP_LOCAL", month: 12, year: YEAR });
  });

  test("A read writes no activity log row", async () => {
    const mine = { email: { contains: "recommendation.t27@wosg.test" } };
    const before = await prisma.loggingActivity.count({ where: mine });

    expect((await get(estimateUrl(), holder)).status).toBe(200);

    expect(await prisma.loggingActivity.count({ where: mine })).toBe(before);
  });
});

describe("GET unit/purchase-estimate: validation (AB2, S03)", () => {
  useApprovalRelease();

  test("Given month 13, month 0, or a year outside the unit range, then 400 VALIDATION_ERROR", async () => {
    const badPeriods: Array<Record<string, string>> = [{ month: "13" }, { month: "0" }, { year: "1999" }, { year: "2101" }];
    for (const extra of badPeriods) {
      const res = await get(estimateUrl(extra), holder);
      expect(res.status).toBe(400);
      expect(await codeOf(res)).toBe("VALIDATION_ERROR");
    }
  });

  test("Given a kind outside the enum or a key that does not fit the kind, then 400 VALIDATION_ERROR", async () => {
    const badUnits: Array<Record<string, string>> = [{ kind: "OTHER" }, { key: "NOPE" }, { kind: "DISCONTINUE", key: "FP_LOCAL" }, { kind: "PRODEV", key: "not-a-guid" }];
    for (const extra of badUnits) {
      const res = await get(estimateUrl(extra), holder);
      expect(res.status).toBe(400);
      expect(await codeOf(res)).toBe("VALIDATION_ERROR");
    }
  });

  test("Given an unknown field, then 400 VALIDATION_ERROR", async () => {
    const unknownFields: Array<Record<string, string>> = [{ page: "1" }, { take: "20" }, { extra: "x" }];
    for (const extra of unknownFields) {
      const res = await get(estimateUrl(extra), holder);
      expect(res.status).toBe(400);
      expect(await codeOf(res)).toBe("VALIDATION_ERROR");
    }
  });

  test("Given an unknown Projection, then 404", async () => {
    const res = await get(estimateUrl({ kind: "PRODEV", key: UNKNOWN_ID, year: String(PROJECTION_YEAR), month: "6" }), holder);

    expect(res.status).toBe(404);
  });
});

describe("GET unit/purchase-estimate: the key reads every unit (AB4, S09)", () => {
  useApprovalRelease();

  test("Given the key alone, then an RM group, a Prodev unit, and a Discontinue unit each answer 200", async () => {
    const rm = await createRmItem("PEP");
    const seeded = await seedProjection("PE projection", [{ key: "PEPM", bom: [{ component: rm, quantity: 1 }] }]);
    await createProdevWorkOrder({ itemId: rm.id, projectionId: seeded.projection.id, quantity: 4, month: 6, year: PROJECTION_YEAR });
    const keyOnly = await tokenWith([ESTIMATE_KEY]);

    const group = await get(estimateUrl(), keyOnly);
    const prodev = await get(estimateUrl({ kind: "PRODEV", key: seeded.projection.id, month: "6", year: String(PROJECTION_YEAR) }), keyOnly);
    const discontinue = await get(estimateUrl({ kind: "DISCONTINUE", key: "DISCONTINUE" }), keyOnly);

    expect([group.status, prodev.status, discontinue.status]).toEqual([200, 200, 200]);
    expect(ResponseRecommendationPurchaseEstimateSchema.parse(await dataOf(prodev)).unit.kind).toBe("PRODEV");
  });
});

describe("The other forecast reads carry no price (AB1)", () => {
  useApprovalRelease();

  test("Given a unit with an APPROVED WO, then GET unit, units, purchase-totals, and history hold no price key", async () => {
    const item = await createItemRm("PEB", "FP_LOCAL");
    await createWorkOrder(item.id, 7, { period: { month: 12, year: YEAR }, status: "APPROVED" });
    const token = await tokenWith([ESTIMATE_KEY, KEY.read, KEY.submit, KEY.approve]);
    const unit = `kind=RM_GROUP&key=FP_LOCAL&month=12&year=${YEAR}`;

    for (const path of [`/unit?${unit}`, `/units?months=12-${YEAR}`, `/unit/purchase-totals?${unit}`, `/unit/history?${unit}`]) {
      const res = await get(`${BASE}${path}`, token);
      expect(res.status).toBe(200);
      const keys = keysOf(await res.json());
      for (const forbidden of PRICE_KEYS) expect(keys).not.toContain(forbidden);
    }
  });
});
