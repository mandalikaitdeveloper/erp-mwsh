import { afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import app from "../../../../app.js";
import prisma from "../../../../config/prisma.js";
import { encryptAccess } from "../../../../lib/paseto.js";
import { TEST_STAFF_ID } from "../../../setup.js";
import { cleanupUnitFixtures, releaseUnitsOf } from "../../../forecast/sign-off/sign-off.fixtures.js";

const PREFIX = "RM-CAND-RT-";
const SLUG_PREFIX = "rm-cand-route-";
const ACTOR = "candidates-route@test.local";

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
      currency: supplier.currency,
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

afterEach(async () => { await cleanupUnitFixtures(); });
afterEach(cleanup);

describe("removed unscoped GET /purchase/po/candidates", () => {
  test("404 even with a category read key", async () => {
    const res = await app.request("/api/app/purchase/po/candidates?month=8&year=2026", {
      headers: auth(readToken),
    });

    expect(res.status).toBe(404);
  });

  test("403 without a category read key", async () => {
    const res = await app.request("/api/app/purchase/po/candidates", {
      headers: auth(noPermToken),
    });

    expect(res.status).toBe(403);
  });
});

describe("removed GET /purchase/po/candidates/ready (BR23)", () => {
  test("AC35: 404 NOT_FOUND for a token with the Lokal read key", async () => {
    const res = await app.request("/api/app/purchase/po/candidates/ready?month=8&year=2026", {
      headers: auth(readToken),
    });

    expect(res.status).toBe(404);
    expect(await res.json()).toMatchObject({ code: "NOT_FOUND" });
  });
});

describe("GET /purchase/po/candidates/general/local (BR23)", () => {
  // Regression guard (plan N2): passes before and after the removal of /ready.
  test("AC36: lists a DRAFT and an APPROVED Work Order that still have remaining quantity", async () => {
    const draftSlug = `${SLUG_PREFIX}002`;
    const supplier = await prisma.supplier.findUniqueOrThrow({ where: { slug: `${SLUG_PREFIX}supplier` } });
    const draftRm = await prisma.rawMaterial.create({
      data: { id: draftSlug, slug: draftSlug, barcode: `${PREFIX}002`, name: "RM Candidate Route Draft", is_others: false, updated_by: ACTOR },
    });
    await prisma.supplierMaterial.create({
      data: { supplier_id: supplier.id, currency: supplier.currency, raw_material_id: draftRm.id, unit_price: 900, min_buy: 5, lead_time: 4, is_preferred: true },
    });
    await prisma.rMWorkOrder.create({
      data: { rm_id: draftRm.id, month: 8, year: 2026, quantity: 40, status: "DRAFT", created_by: ACTOR },
    });
    // BR24: the unit must be DIAJUKAN or DIRILIS for the list to show its WOs.
    await releaseUnitsOf((await prisma.rMWorkOrder.findMany({ where: { rm_id: { startsWith: SLUG_PREFIX } }, select: { id: true } })).map((row) => row.id));

    const res = await app.request("/api/app/purchase/po/candidates/general/local?month=8&year=2026", {
      headers: auth(readToken),
    });
    const body = (await res.json()) as { data: { rm_slug: string; work_order_status: string | null }[] };

    expect(res.status).toBe(200);
    const status = (slug: string) => body.data.find((row) => row.rm_slug === slug)?.work_order_status;
    expect(status(RM_SLUG)).toBe("APPROVED");
    expect(status(draftSlug)).toBe("DRAFT");
  });
});
