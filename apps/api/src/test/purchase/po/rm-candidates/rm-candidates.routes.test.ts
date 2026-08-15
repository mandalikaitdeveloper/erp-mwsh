import { afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import app from "../../../../app.js";
import prisma from "../../../../config/prisma.js";
import { encryptAccess } from "../../../../lib/paseto.js";
import { TEST_STAFF_ID } from "../../../setup.js";

const PREFIX = "RM-CAND-RT-";
const SLUG_PREFIX = "rm-cand-route-";
const ACTOR = "rm-candidates-route@test.local";

const RM_ID = `${SLUG_PREFIX}001`;
const RM_SLUG = `${SLUG_PREFIX}001`;

let readToken = "";
let noPermToken = "";

const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

const cleanup = async (): Promise<void> => {
  await prisma.supplierMaterial.deleteMany({
    where: {
      OR: [
        { raw_material: { slug: { startsWith: SLUG_PREFIX } } },
        { supplier: { slug: { startsWith: SLUG_PREFIX } } },
      ],
    },
  });
  await prisma.rMWorkOrder.deleteMany({ where: { rm_id: { startsWith: SLUG_PREFIX } } });
  await prisma.rawMaterial.deleteMany({ where: { slug: { startsWith: SLUG_PREFIX } } });
  await prisma.supplier.deleteMany({ where: { slug: { startsWith: SLUG_PREFIX } } });
};

beforeAll(async () => {
  readToken = await encryptAccess({
    sub: TEST_STAFF_ID,
    role: "staff",
    perms: ["purchase:po:read"],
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

  const rm = await prisma.rawMaterial.create({
    data: {
      id: RM_ID,
      slug: RM_SLUG,
      barcode: `${PREFIX}001`,
      name: "RM Candidate Route",
      is_others: false,
      updated_by: ACTOR,
    },
  });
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
  await prisma.supplierMaterial.create({
    data: {
      supplier_id: supplier.id,
      raw_material_id: rm.id,
      unit_price: 900,
      min_buy: 5,
      lead_time: 4,
      is_preferred: true,
    },
  });
  await prisma.rMWorkOrder.create({
    data: {
      rm_id: RM_ID,
      month: 8,
      year: 2026,
      quantity: 60,
      status: "APPROVED",
      approved_by: ACTOR,
      approved_at: new Date(),
      created_by: ACTOR,
    },
  });
});

afterEach(cleanup);

describe("GET /purchase/po/rm-candidates", () => {
  test("200 with purchase:po:read, returns the seeded row", async () => {
    const res = await app.request("/api/app/purchase/po/rm-candidates?month=8&year=2026", {
      headers: auth(readToken),
    });

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data.some((row: { rm_slug: string }) => row.rm_slug === RM_SLUG)).toBe(true);
  });

  test("403 without purchase:po:read", async () => {
    const res = await app.request("/api/app/purchase/po/rm-candidates", {
      headers: auth(noPermToken),
    });

    expect(res.status).toBe(403);
  });
});

describe("GET /purchase/po/rm-candidates/:rm_slug/suppliers", () => {
  test("200 with purchase:po:read, returns suppliers sorted by price", async () => {
    const res = await app.request(`/api/app/purchase/po/rm-candidates/${RM_SLUG}/suppliers`, {
      headers: auth(readToken),
    });

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data.rm_slug).toBe(RM_SLUG);
    expect(body.data.suppliers).toHaveLength(1);
    expect(body.data.suppliers[0].supplier_slug).toBe(`${SLUG_PREFIX}supplier`);
  });

  test("404 for an unknown rm_slug", async () => {
    const res = await app.request("/api/app/purchase/po/rm-candidates/no-such-rm/suppliers", {
      headers: auth(readToken),
    });

    expect(res.status).toBe(404);
  });

  test("403 without purchase:po:read", async () => {
    const res = await app.request(`/api/app/purchase/po/rm-candidates/${RM_SLUG}/suppliers`, {
      headers: auth(noPermToken),
    });

    expect(res.status).toBe(403);
  });
});
