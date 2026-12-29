import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { ResponseRecommendationPurchaseEstimateSchema } from "@erp/shared/forecast/recommendation/recommendation.schema";
import { setRecommendationStage } from "../../fixtures/recommendation-units.js";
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

  /** The 400 body: the code and the zod issues; each issue names its field in `path` (`unrecognized_keys` lists the keys). */
  async function invalidFields(extra: Record<string, string>): Promise<string[]> {
    const res = await get(estimateUrl(extra), holder);
    expect(res.status).toBe(400);
    const body = (await res.json()) as { code?: string; details?: Array<{ path: Array<string | number>; keys?: string[] }> };
    expect(body.code).toBe("VALIDATION_ERROR");
    return (body.details ?? []).flatMap((issue) => [...issue.path.map(String), ...(issue.keys ?? [])]);
  }

  test("Given month 13, month 0, or a year outside the unit range, then 400 VALIDATION_ERROR naming month or year", async () => {
    const badPeriods: Array<[Record<string, string>, string]> = [[{ month: "13" }, "month"], [{ month: "0" }, "month"], [{ year: "1999" }, "year"], [{ year: "2101" }, "year"]];
    for (const [extra, field] of badPeriods) {
      expect(await invalidFields(extra)).toContain(field);
    }
  });

  test("Given a kind outside the enum or a key that does not fit the kind, then 400 VALIDATION_ERROR naming kind or key", async () => {
    const badUnits: Array<[Record<string, string>, string]> = [
      [{ kind: "OTHER" }, "kind"], [{ key: "NOPE" }, "key"], [{ kind: "DISCONTINUE", key: "FP_LOCAL" }, "key"], [{ kind: "PRODEV", key: "not-a-guid" }, "key"],
    ];
    for (const [extra, field] of badUnits) {
      expect(await invalidFields(extra)).toContain(field);
    }
  });

  test("Given an unknown field, then 400 VALIDATION_ERROR naming the unknown field", async () => {
    const unknownFields: Array<[Record<string, string>, string]> = [[{ page: "1" }, "page"], [{ take: "20" }, "take"], [{ extra: "x" }, "extra"]];
    for (const [extra, field] of unknownFields) {
      expect(await invalidFields(extra)).toContain(field);
    }
  });

  test("Given an unknown Projection, then 404", async () => {
    const res = await get(estimateUrl({ kind: "PRODEV", key: UNKNOWN_ID, year: String(PROJECTION_YEAR), month: "6" }), holder);

    expect(res.status).toBe(404);
  });
});

describe("GET unit/purchase-estimate: the row bound (S22, D10)", () => {
  useApprovalRelease();

  test("Given 2,001 APPROVED WOs in the unit, then 422 PURCHASE_ESTIMATE_TOO_LARGE; with 2,000 the read passes", async () => {
    // A WO is unique per item and period: 1,999 more items come from one createMany of copies of the first item, then one WO each.
    const item = await createItemRm("PEB", "FP_LOCAL");
    const first = await createWorkOrder(item.id, 1, { period: { month: 12, year: YEAR }, status: "APPROVED", source: "DISCONTINUE" });
    const { id: _id, ...template } = first;
    const { id: _itemId, ...itemTemplate } = await prisma.item.findUniqueOrThrow({ where: { id: item.id } });
    const copies = Array.from({ length: 1_999 }, (_, index) => ({ ...itemTemplate, id: randomUUID(), sku: `${itemTemplate.sku}-${index}` }));
    await prisma.item.createMany({ data: copies });
    await prisma.rMWorkOrder.createMany({ data: copies.map((copy) => ({ ...template, item_id: copy.id })) });
    const url = estimateUrl({ kind: "DISCONTINUE", key: "DISCONTINUE" });
    await setRecommendationStage({ scope: "DISCONTINUE", month: 12, year: YEAR }, "APPROVED");

    const atBound = await get(url, holder);
    expect(atBound.status).toBe(200);
    expect(ResponseRecommendationPurchaseEstimateSchema.parse(await dataOf(atBound)).totals.row_count).toBe(2_000);

    const extra = await createItemRm("PEC", "FP_LOCAL");
    await prisma.rMWorkOrder.create({ data: { ...template, item_id: extra.id } });
    const res = await get(url, holder);

    expect(res.status).toBe(422);
    expect(await codeOf(res)).toBe("PURCHASE_ESTIMATE_TOO_LARGE");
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
