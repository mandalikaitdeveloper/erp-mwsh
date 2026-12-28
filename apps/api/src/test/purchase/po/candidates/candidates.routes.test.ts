import { afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import app from "../../../../app.js";
import prisma from "../../../../config/prisma.js";
import { encryptAccess } from "../../../../lib/paseto.js";
import { TEST_STAFF_ID } from "../../../setup.js";
import { cleanupUnitFixtures, releaseUnitsOf } from "../../../forecast/sign-off/sign-off.fixtures.js";
import { useApprovalRelease } from "../../../fixtures/recommendation-release.js";
import { poItemFixture } from "../po-item.fixture.js";

// S4-1 (BR4): the candidate rows name the item by id; the removed unscoped paths stay 404.
const ACTOR = "candidates-route@test.local";
const fixture = poItemFixture("CNRT-");

let readToken = "";
let noPermToken = "";
let itemId = "";

const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

const cleanup = async (): Promise<void> => {
  await cleanupUnitFixtures();
  await fixture.cleanup();
};

beforeAll(async () => {
  // T48 (AC28b): the category read key alone cannot list candidates; a legacy Purchase reader also holds the candidate key.
  readToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["purchase:po:local:read", "purchase:po:local:candidate-approve"], is_system: false, email: ACTOR });
  noPermToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: [], is_system: false, email: ACTOR });
});

// T48: the totals read answers 503 before the release (N9).
useApprovalRelease();
beforeEach(async () => {
  await cleanup();
  const supplier = await fixture.createSupplier("S");
  const item = await fixture.createItem("CNRT-001");
  itemId = item.id;
  await fixture.linkSupplier(item.id, supplier.id, 900);
});

afterEach(cleanup);

describe("removed unscoped GET /purchase/po/candidates", () => {
  test("404 even with a category read key", async () => {
    const res = await app.request("/api/app/purchase/po/candidates?month=8&year=2026", { headers: auth(readToken) });

    expect(res.status).toBe(404);
  });

  test("403 without a category read key", async () => {
    const res = await app.request("/api/app/purchase/po/candidates", { headers: auth(noPermToken) });

    expect(res.status).toBe(403);
  });
});

describe("removed GET /purchase/po/candidates/ready (BR23)", () => {
  test("AC35: 404 NOT_FOUND for a token with the Lokal read key", async () => {
    const res = await app.request("/api/app/purchase/po/candidates/ready?month=8&year=2026", { headers: auth(readToken) });

    expect(res.status).toBe(404);
    expect(await res.json()).toMatchObject({ code: "NOT_FOUND" });
  });
});

describe("GET /purchase/po/candidates/general/local (BR23)", () => {
  test("AC36: lists a DRAFT and an APPROVED Work Order that still have remaining quantity", async () => {
    const supplier = await prisma.supplier.findFirstOrThrow({ where: { code: "CNRT-S-S" } });
    const draftItem = await fixture.createItem("CNRT-002");
    await fixture.linkSupplier(draftItem.id, supplier.id, 900);
    await fixture.createWorkOrder(itemId, 8, 2026, 60);
    const draft = await prisma.rMWorkOrder.create({ data: { item_id: draftItem.id, item_type: "RM", month: 8, year: 2026, quantity: 40, status: "DRAFT", created_by: ACTOR } });
    // BR24: the unit must be DIAJUKAN or DIRILIS for the list to show its WOs.
    await releaseUnitsOf([draft.id]);

    const res = await app.request("/api/app/purchase/po/candidates/general/local?month=8&year=2026", { headers: auth(readToken) });
    const body = (await res.json()) as { data: { item: { id: string }; work_order_status: string | null }[] };

    expect(res.status).toBe(200);
    const status = (id: string) => body.data.find((row) => row.item.id === id)?.work_order_status;
    expect(status(itemId)).toBe("APPROVED");
    expect(status(draftItem.id)).toBe("DRAFT");
  });
});
