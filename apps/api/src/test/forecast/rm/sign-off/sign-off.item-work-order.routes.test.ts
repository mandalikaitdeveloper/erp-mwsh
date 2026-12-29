import { afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import app from "../../../../app.js";
import prisma from "../../../../config/prisma.js";
import { encryptAccess } from "../../../../lib/paseto.js";
import { TEST_STAFF_ID } from "../../../setup.js";
import { itemPlanningFixture } from "../fixtures/item-planning.fixture.js";
import { PERIOD, cleanupSignOff, submitUnitsOf } from "../../sign-off/sign-off.fixtures.js";

// wo-signature BR22 on an item Work Order (S3b-1 T12): the save of an item Work Order follows the stage of the unit (month, group).
// The unit holds item Work Orders, so the fixture signs over the item row. The old approve and correction routes were removed
// (purchase-estimate BR14); `forecast/sign-off/legacy-endpoints-removed.routes.test.ts` proves their 404.
const BASE = "/api/app/forecast/rm";
const EMAIL = "rm-item-gates@test.local";
const fixture = itemPlanningFixture("RMIG-");
const tokens = { writer: "" };
const sign = (perms: string[]) => encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms, is_system: false, email: EMAIL });
const call = (method: string, path: string, token: string, body: unknown) =>
  app.request(`${BASE}${path}`, { method, headers: { Authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify(body) });

beforeAll(async () => {
  tokens.writer = await sign(["forecast:rm:workorder-write"]);
});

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
const stored = (id: number) => prisma.rMWorkOrder.findUniqueOrThrow({ where: { id } });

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
