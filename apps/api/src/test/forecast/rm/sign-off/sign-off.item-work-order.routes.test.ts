import { afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import app from "../../../../app.js";
import prisma from "../../../../config/prisma.js";
import { encryptAccess } from "../../../../lib/paseto.js";
import { TEST_STAFF_ID } from "../../../setup.js";
import { itemPlanningFixture } from "../fixtures/item-planning.fixture.js";
import { PERIOD, cleanupSignOff, releaseUnitsOf, submitUnitsOf } from "../../sign-off/sign-off.fixtures.js";
import { useApprovalRelease } from "../../../fixtures/recommendation-release.js";

// AC17b, wo-signature BR22, BR25, BR29 on an item Work Order (S3b-1 T12): approve, correction, and save of an item Work Order
// follow the stage of the unit (month, group). The unit holds item Work Orders, so the fixture signs over the item row.
const BASE = "/api/app/forecast/rm";
const EMAIL = "rm-item-gates@test.local";
const fixture = itemPlanningFixture("RMIG-");
const tokens = { localApprove: "", importApprove: "", localCorrection: "", writer: "" };
const sign = (perms: string[]) => encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms, is_system: false, email: EMAIL });
const call = (method: string, path: string, token: string, body: unknown) =>
  app.request(`${BASE}${path}`, { method, headers: { Authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify(body) });

beforeAll(async () => {
  tokens.localApprove = await sign(["purchase:po:local:candidate-approve"]);
  tokens.importApprove = await sign(["purchase:po:import:candidate-approve"]);
  tokens.localCorrection = await sign(["purchase:po:local:candidate-correction"]);
  tokens.writer = await sign(["forecast:rm:workorder-write"]);
});

// T47 (N9): the old approve and correction answer 503 before the release, so these tests run in the released state.
useApprovalRelease();

let itemId = "";
async function cleanup() {
  await prisma.loggingActivity.deleteMany({ where: { email: EMAIL } });
  await cleanupSignOff();
  await fixture.cleanup();
}
beforeEach(async () => {
  await cleanup();
  await fixture.pinSetting();
  const item = await fixture.createRm({ sku: "RMIG-R1" });
  itemId = item.id;
  await fixture.addSupplier(item.id, "1", { source: "LOCAL" });
});
afterEach(async () => {
  await cleanup();
  await fixture.restoreSetting();
});

const seedOrder = () => prisma.rMWorkOrder.create({ data: { item_id: itemId, item_type: "RM", ...PERIOD, quantity: 40, created_by: EMAIL, updated_by: EMAIL } });
const approveBody = (order: { id: number; version: number }) => ({ ...PERIOD, work_order_id: order.id, expected_version: order.version });
const stored = (id: number) => prisma.rMWorkOrder.findUniqueOrThrow({ where: { id } });

describe("POST /workorder/:item_id/approve (AC17b, BR25)", () => {
  test("AC17b: a DIAJUKAN unit and the local key approve the item Work Order with the approver; the import key gets 403", async () => {
    const order = await seedOrder();
    await submitUnitsOf([order.id]);

    const refused = await call("POST", `/workorder/${itemId}/approve`, tokens.importApprove, approveBody(order));
    const res = await call("POST", `/workorder/${itemId}/approve`, tokens.localApprove, approveBody(order));

    expect(refused.status).toBe(403);
    expect(res.status).toBe(200);
    expect(await stored(order.id)).toMatchObject({ status: "APPROVED", approved_by: EMAIL, version: order.version + 1 });
    expect(await prisma.rMWorkOrderChange.count({ where: { item_id: itemId, type: "APPROVED" } })).toBe(1);
  });

  test("a stale expected version answers 409 and keeps the Work Order DRAFT", async () => {
    const order = await seedOrder();
    await submitUnitsOf([order.id]);

    const res = await call("POST", `/workorder/${itemId}/approve`, tokens.localApprove, { ...approveBody(order), expected_version: order.version + 5 });

    expect(res.status).toBe(409);
    expect((await stored(order.id)).status).toBe("DRAFT");
  });

  test("a DIRILIS unit refuses the approve with 422 RECOMMENDATION_NOT_SUBMITTED", async () => {
    const order = await seedOrder();
    await releaseUnitsOf([order.id]);

    const res = await call("POST", `/workorder/${itemId}/approve`, tokens.localApprove, approveBody(order));

    expect(res.status).toBe(422);
    expect(await res.json()).toMatchObject({ code: "RECOMMENDATION_NOT_SUBMITTED" });
    expect((await stored(order.id)).status).toBe("DRAFT");
  });
});

describe("PUT and DELETE /workorder/:item_id/correction (AC17b, BR29)", () => {
  const body = { ...PERIOD, quantity: 12, reason: "Koreksi", expected_version: 0 };

  test("a DIAJUKAN unit saves and clears the correction, and the maker sign-off stays valid", async () => {
    const order = await seedOrder();
    await submitUnitsOf([order.id]);

    const saved = await call("PUT", `/workorder/${itemId}/correction`, tokens.localCorrection, body);
    const row = await prisma.rMRecommendationCorrection.findFirstOrThrow({ where: { item_id: itemId } });
    const cleared = await call("DELETE", `/workorder/${itemId}/correction`, tokens.localCorrection, { ...PERIOD, expected_version: row.version });

    expect(saved.status).toBe(200);
    expect(row).toMatchObject({ item_type: "RM" });
    expect(cleared.status).toBe(200);
    expect(await prisma.rMRecommendationCorrection.count({ where: { item_id: itemId } })).toBe(0);
    expect(await prisma.recommendationSignOff.count({ where: { signer_email: "wosg.unit.fixture@wosg.test", ended_at: null, role: "MAKER" } })).toBe(1);
  });

  test("a DIRILIS unit refuses save and clear with 409 RECOMMENDATION_RELEASED and writes nothing", async () => {
    const order = await seedOrder();
    await submitUnitsOf([order.id]);
    await call("PUT", `/workorder/${itemId}/correction`, tokens.localCorrection, body);
    const row = await prisma.rMRecommendationCorrection.findFirstOrThrow({ where: { item_id: itemId } });
    await releaseUnitsOf([order.id]);

    const saved = await call("PUT", `/workorder/${itemId}/correction`, tokens.localCorrection, { ...body, quantity: 15, expected_version: row.version });
    const cleared = await call("DELETE", `/workorder/${itemId}/correction`, tokens.localCorrection, { ...PERIOD, expected_version: row.version });

    expect(saved.status).toBe(409);
    expect(await saved.json()).toMatchObject({ code: "RECOMMENDATION_RELEASED" });
    expect(cleared.status).toBe(409);
    expect(await prisma.rMRecommendationCorrection.findFirstOrThrow({ where: { item_id: itemId } })).toMatchObject({ quantity: expect.anything(), version: row.version });
  });
});

describe("PUT /workorder (wo-signature BR22 on an item Work Order)", () => {
  test("a DIAJUKAN unit refuses the save with 409 RECOMMENDATION_LOCKED and the quantity stays", async () => {
    const order = await seedOrder();
    await submitUnitsOf([order.id]);

    const res = await call("PUT", "/workorder", tokens.writer, {
      item_id: itemId, ...PERIOD, work_order_quantity: 55, expected_work_order_id: order.id, expected_version: order.version,
    });

    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ code: "RECOMMENDATION_LOCKED" });
    expect(Number((await stored(order.id)).quantity)).toBe(40);
  });
});

