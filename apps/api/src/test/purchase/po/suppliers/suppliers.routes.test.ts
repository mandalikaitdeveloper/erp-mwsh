import { afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import app from "../../../../app.js";
import prisma from "../../../../config/prisma.js";
import { encryptAccess } from "../../../../lib/paseto.js";
import { TEST_STAFF_ID } from "../../../setup.js";
import { poItemFixture } from "../po-item.fixture.js";

// S4-1 T10: the supplier comparison path takes the item id (BR18); the item and its `item_suppliers` row replace the RM.
// The route handler is `candidates.controller.ts` (T12): this file goes green once T12 moves its scope check to items.
const SLUG_PREFIX = "rm-sup-route-";
const ACTOR = "suppliers-route@test.local";
const fixture = poItemFixture(SLUG_PREFIX);

let ITEM_ID = "";

let readToken = "";
let noPermToken = "";

const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

const cleanup = async (): Promise<void> => {
  await prisma.itemSupplier.deleteMany({ where: { supplier: { slug: { startsWith: SLUG_PREFIX } } } });
  await fixture.cleanup();
  await prisma.supplier.deleteMany({ where: { slug: { startsWith: SLUG_PREFIX } } });
};

beforeAll(async () => {
  readToken = await encryptAccess({
    sub: TEST_STAFF_ID,
    role: "staff",
    perms: ["purchase:po:local:read"],
    is_system: false,
    email: ACTOR,
  });
  noPermToken = await encryptAccess({
    sub: TEST_STAFF_ID,
    role: "staff",
    perms: [],
    is_system: false,
    email: ACTOR,
  });
});

beforeEach(async () => {
  await cleanup();

  const item = await fixture.createItem(`${SLUG_PREFIX}001`);
  ITEM_ID = item.id;
  const supplier = await prisma.supplier.create({
    data: {
      code: "CND-RT-SUP",
      slug: `${SLUG_PREFIX}supplier`,
      name: "Candidate Route Supplier",
      source: "LOCAL",
      currency: "IDR",
      updated_by: ACTOR,
    },
  });
  await prisma.itemSupplier.create({
    data: {
      supplier_id: supplier.id,
      currency: supplier.currency,
      item_id: item.id,
      unit_price: 900,
      min_buy: 5,
      lead_time: 4,
      is_preferred: true,
    },
  });
  await fixture.createWorkOrder(item.id, 8, 2026, 60);
});

afterEach(cleanup);

describe("GET /purchase/po/candidates/general/local/:item_id/suppliers", () => {
  test("200 with Local read permission, returns suppliers sorted by price", async () => {
    const res = await app.request(`/api/app/purchase/po/candidates/general/local/${ITEM_ID}/suppliers`, {
      headers: auth(readToken),
    });

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data.item).toMatchObject({ id: ITEM_ID, type: "RM" });
    expect(Object.keys(body.data)).not.toContain("rm_slug");
    expect(body.data.suppliers).toHaveLength(1);
    expect(body.data.suppliers[0].supplier_slug).toBe(`${SLUG_PREFIX}supplier`);
  });

  test("403 for an unknown item_id due to candidate access denial", async () => {
    const res = await app.request(`/api/app/purchase/po/candidates/general/local/${crypto.randomUUID()}/suppliers`, {
      headers: auth(readToken),
    });

    expect(res.status).toBe(403);
  });

  test("403 without Local read permission", async () => {
    const res = await app.request(`/api/app/purchase/po/candidates/general/local/${ITEM_ID}/suppliers`, {
      headers: auth(noPermToken),
    });

    expect(res.status).toBe(403);
  });
});
