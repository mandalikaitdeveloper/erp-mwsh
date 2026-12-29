import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import app from "../../../app.js";
import type { SignOffUnit } from "../../../modules/application/forecast/internal/sign-off/sign-off-content.shared.js";
import { useApprovalRelease } from "../../fixtures/recommendation-release.js";
import { createPoLine, createSupplier } from "../../fixtures/legacy-move.fixture.js";
import { cleanupProdev, createRmItem } from "../../prodev/prodev.fixtures.js";
import { seedProjection } from "../../prodev/prodev.seed.js";
import { cleanupT27, KEY, dataOf, get, legacyFingerprintOf, tokenWith, unitUrl } from "../recommendation/recommendation.fixtures.js";
import { signLegacyUnit } from "./recommendation-flow.fixtures.js";
import { createItemRm, createWorkOrder } from "./sign-off.fixtures.js";

// Take-down of the forecast and Prodev legacy endpoints (purchase-estimate BR14, AC20, AB6, BR12).
// api.md → Removed endpoints, the forecast and Prodev rows, and → Kept (the three GET sign-off views).
// The Purchase rows belong to `purchase/po/candidates-removed.routes.test.ts`.
const YEAR = 2054;
const ITEM_ID = "b0c4e7a1-0000-4000-8000-0000000000bb";
const CANDIDATE_APPROVE = ["purchase:po:fragrance:candidate-approve", "purchase:po:local:candidate-approve", "purchase:po:import:candidate-approve"];
const CANDIDATE_CORRECTION = ["purchase:po:fragrance:candidate-correction", "purchase:po:local:candidate-correction", "purchase:po:import:candidate-correction"];
const ALL_OLD_KEYS = ["forecast:rm:finalize", "prodev:manage", ...CANDIDATE_APPROVE, ...CANDIDATE_CORRECTION];
const BODY = { month: 1, year: YEAR, fingerprint: "0".repeat(64) };

useApprovalRelease();

// A real Projection: an old Prodev route would answer 200 or 409 for it, never 404.
let projectionId: string;
beforeAll(async () => {
  await cleanupProdev();
  const component = await createRmItem("lk1");
  const { projection } = await seedProjection("LK1", [{ key: "LK1", bom: [{ component, quantity: 1 }] }]);
  projectionId = projection.id;
});
afterAll(cleanupProdev);

const send = async (method: string, path: string, token?: string): Promise<Response> =>
  app.request(path, {
    method,
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), "Content-Type": "application/json" },
    body: method === "GET" ? undefined : JSON.stringify(BODY),
  });

describe("removed forecast and Prodev endpoints (BR14, AB6)", () => {
  const requests: Array<{ method: string; path: string }> = [
    { method: "POST", path: `/api/app/forecast/rm/workorder/${ITEM_ID}/approve` },
    { method: "PUT", path: `/api/app/forecast/rm/workorder/${ITEM_ID}/correction` },
    { method: "DELETE", path: `/api/app/forecast/rm/workorder/${ITEM_ID}/correction` },
    { method: "POST", path: "/api/app/forecast/rm/sign-off" },
    { method: "POST", path: "/api/app/forecast/rm/sign-off/revoke" },
    { method: "POST", path: "/api/app/forecast/rm/sign-off/approver" },
    { method: "POST", path: "/api/app/forecast/rm/sign-off/approver/revoke" },
    { method: "POST", path: `/api/app/prodev/projections/:id/sign-off` },
    { method: "POST", path: `/api/app/prodev/projections/:id/sign-off/revoke` },
    { method: "POST", path: `/api/app/prodev/projections/:id/sign-off/approver` },
    { method: "POST", path: `/api/app/prodev/projections/:id/sign-off/approver/revoke` },
    { method: "POST", path: "/api/app/forecast/discontinue/sign-off" },
    { method: "POST", path: "/api/app/forecast/discontinue/sign-off/revoke" },
    { method: "POST", path: "/api/app/forecast/discontinue/sign-off/approver" },
    { method: "POST", path: "/api/app/forecast/discontinue/sign-off/approver/revoke" },
  ];
  for (const request of requests) {
    test(`AB6: ${request.method} ${request.path.slice("/api/app".length)} answers 404 for a token with the old keys`, async () => {
      const token = await tokenWith(ALL_OLD_KEYS);

      const response = await send(request.method, request.path.replace(":id", projectionId), token);

      expect(response.status).toBe(404);
    });
  }
});

describe("kept sign-off views (api.md → Kept)", () => {
  const views = () => [
    { name: "GET /forecast/rm/sign-off", path: `/api/app/forecast/rm/sign-off?group=FFO&month=1&year=${YEAR}`, key: "forecast:rm:read" },
    { name: "GET /forecast/discontinue/sign-off", path: `/api/app/forecast/discontinue/sign-off?month=1&year=${YEAR}`, key: "forecast:rm:read" },
    { name: "GET /prodev/projections/:id/sign-off", path: `/api/app/prodev/projections/${projectionId}/sign-off?month=1&year=${YEAR}`, key: "prodev:read" },
  ];
  for (const index of [0, 1, 2]) {
    test(`view ${index + 1}: 200 with its read key and 401 without a token`, async () => {
      const view = views()[index]!;

      expect((await get(view.path, await tokenWith([view.key]))).status).toBe(200);
      expect((await get(view.path)).status).toBe(401);
    });
  }
});

describe("BR12: a finished legacy unit stays read-only history", () => {
  beforeEach(cleanupT27);
  afterEach(cleanupT27);

  test("GET unit answers flow LEGACY and legacy_finished true", async () => {
    const unit: SignOffUnit = { scope: "RM_GROUP", group: "FFO", month: 2, year: YEAR };
    const item = await createItemRm("LK2", "FFO");
    const order = await createWorkOrder(item.id, 10, { period: { month: 2, year: YEAR } });
    const supplier = await createSupplier("lk2", "LOCAL");
    await createPoLine({ key: "lk2", supplierId: supplier.id, currency: "IDR", itemId: item.id, allocations: [{ workOrderId: order.id, qty: 10 }] });
    await signLegacyUnit(unit, legacyFingerprintOf([{ id: order.id, itemId: item.id, quantity: 10 }]), "DIRILIS");

    const response = await get(unitUrl(unit), await tokenWith([KEY.read, KEY.approve]));

    expect(response.status).toBe(200);
    expect(await dataOf(response)).toMatchObject({ flow: "LEGACY", legacy_finished: true });
  });
});
