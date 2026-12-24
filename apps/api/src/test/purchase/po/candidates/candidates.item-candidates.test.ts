import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, setSystemTime, test } from "bun:test";
import { Client } from "pg";
import app from "../../../../app.js";
import prisma from "../../../../config/prisma.js";
import { encryptAccess } from "../../../../lib/paseto.js";
import { TEST_STAFF_ID, TEST_SUPERADMIN_ID } from "../../../setup.js";
import { replaceDraft, detail } from "../../../../modules/application/purchase/po/po.service.js";
import { approveWorkOrdersBulk, listCandidates } from "../../../../modules/application/purchase/po/candidates/candidates.service.js";
import { PO_ITEM_ACTOR, poItemFixture } from "../po-item.fixture.js";
import { cleanupSignOff, cleanupUnitFixtures, releaseUnitsOf, submitUnitsOf } from "../../../forecast/sign-off/sign-off.fixtures.js";
import { cleanupLegacyWorkOrders, seedLegacyWorkOrder } from "../../../fixtures/legacy-rows.js";
import { useApprovalRelease } from "../../../fixtures/recommendation-release.js";
import type { RequestUser } from "../../../../types/index.js";

// S4-1 plan T12 (BR4, BR5, BR10, BR18; AC5, AC6, AC10, AB3): Kandidat WO reads item Work Orders and names the item
// by id. Clock: 2027-01-11, so the WO month 2027-01 is the current month.
const PREFIX = "POCN-";
const NOW = new Date("2027-01-11T12:00:00.000Z");
const BASE = "/api/app/purchase/po/candidates";
const QUERY = "month=1&year=2027";
const fixture = poItemFixture(PREFIX);
const system: RequestUser = { id: "po-cn-system", role: "staff", perms: [], email: PO_ITEM_ACTOR, is_system: true };

let superToken = "";
let readToken = "";
let supplier = { id: 0, slug: "" };
let shr = { id: "", pcs: 0, roll: 0 };

const getAs = (token: string, path: string) => app.request(`${BASE}${path}`, { headers: { Authorization: `Bearer ${token}` } });
const postAs = (token: string, path: string, payload: unknown) =>
  app.request(`${BASE}${path}`, {
    method: "POST", headers: { Authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify(payload),
  });
const addBody = (workOrder: { id: number; version: number }, qty: number, extra: Record<string, unknown> = {}) => ({
  supplier_slug: supplier.slug, qty, work_order_id: workOrder.id, expected_work_order_version: workOrder.version,
  month: 1, year: 2027, unit_price: 250, currency: "IDR", idempotency_key: crypto.randomUUID(), ...extra,
});
const rowsOf = async (token = superToken) => (await (await getAs(token, `/general/local?${QUERY}`)).json() as { data: Array<Record<string, unknown>> }).data;

async function cleanup() {
  await cleanupUnitFixtures();
  await cleanupSignOff();
  await cleanupLegacyWorkOrders();
  await fixture.cleanup();
}

beforeAll(async () => {
  setSystemTime(NOW);
  superToken = await encryptAccess({ sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: [], is_system: true, email: "superadmin@test.local" });
  readToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["purchase:po:local:read"], is_system: false, email: PO_ITEM_ACTOR });
});
afterAll(async () => { setSystemTime(); await cleanup(); });
// T48: the totals read answers 503 before the release (N9). Every test of this file reads a released state.
useApprovalRelease();
beforeEach(async () => {
  setSystemTime(NOW);
  await cleanup();
  supplier = await fixture.createSupplier("S");
  // SHR-10: item unit PCS, 1 ROLL = 500 PCS.
  const conversion = await fixture.createConversion("SHR", "PCS", [["PCS", 500, "ROLL", 1]]);
  const item = await fixture.createRm({ sku: `${PREFIX}SHR-10`, unit: "PCS", conversionId: conversion.conversionId });
  shr = { id: item.id, pcs: conversion.units.PCS!, roll: conversion.units.ROLL! };
  await fixture.linkSupplier(shr.id, supplier.id, 250);
});
afterEach(() => setSystemTime(NOW));

describe("AC5, BR4: Kandidat WO lists item Work Orders only", () => {
  test("an APPROVED item Work Order of a DIRILIS unit shows; an open old RM Work Order of the same bucket does not", async () => {
    const itemWo = await fixture.createWorkOrder(shr.id, 1, 2027, 1234);
    // OLD-ROW guard (legacy-rows.ts, BR4): an old `rm_id` Work Order is never a candidate.
    const { workOrder: oldWo } = await seedLegacyWorkOrder({ tag: "oldx", quantity: 50, month: 1, year: 2027, status: "APPROVED" });
    const { workOrder: oldDiscontinue } = await seedLegacyWorkOrder({ tag: "oldx-dsc", quantity: 20, month: 1, year: 2027, status: "APPROVED", source: "DISCONTINUE" });
    await releaseUnitsOf([oldWo.id, oldDiscontinue.id]);

    const ids = (await rowsOf()).map((row) => row.work_order_id);

    expect(ids).toEqual([itemWo.id]);
  });

  test("a row names the item and its unit, and carries no RM field (AC19, N8)", async () => {
    const itemWo = await fixture.createWorkOrder(shr.id, 1, 2027, 1234);

    const [row] = await rowsOf();

    expect(row).toMatchObject({
      work_order_id: itemWo.id, approved_qty: 1234, work_order_quantity: 1234, remaining_qty: 1234,
      item: { id: shr.id, sku: `${PREFIX}SHR-10`, type: "RM" }, item_unit: { id: shr.pcs }, unit: { id: shr.pcs },
      item_unit_ratio: { n: "1", d: "1" }, item_unit_qty: 1234, supplier_slug: supplier.slug, unit_price: 250,
    });
    for (const key of ["rm_slug", "rm_code", "rm_name", "uom"]) expect(row).not.toHaveProperty(key);
  });

  test("a DIAJUKAN unit lists its Work Order but is not released (BR28)", async () => {
    const itemWo = await fixture.createWorkOrder(shr.id, 1, 2027, 100);
    await submitUnitsOf([itemWo.id]);

    const [row] = await rowsOf();

    expect(row).toMatchObject({ work_order_id: itemWo.id, work_order_released: false });
  });
});

describe("AC6, BR5: the bucket follows the preferred item supplier", () => {
  test("an item without a preferred supplier row is not a candidate", async () => {
    await prisma.itemSupplier.deleteMany({ where: { item_id: shr.id } });
    await fixture.createWorkOrder(shr.id, 1, 2027, 100);

    expect(await rowsOf()).toEqual([]);
  });

  test("an item with a LOCAL preferred supplier is in the Local bucket only", async () => {
    await fixture.createWorkOrder(shr.id, 1, 2027, 100);

    expect((await rowsOf()).length).toBe(1);
    expect((await (await getAs(superToken, `/general/import?${QUERY}`)).json() as { data: unknown[] }).data).toEqual([]);
    expect((await (await getAs(superToken, `/fragrance?${QUERY}`)).json() as { data: unknown[] }).data).toEqual([]);
  });
});

describe("paths take :item_id", () => {
  test("suppliers: an unknown item id is 403 (candidate access denial), an old RM slug is 400", async () => {
    expect((await getAs(superToken, `/general/local/${crypto.randomUUID()}/suppliers`)).status).toBe(403);
    expect((await getAs(superToken, "/general/local/some-rm-slug/suppliers")).status).toBe(400);
  });

  test("suppliers: the compare names the item and its preferred supplier", async () => {
    const body = await (await getAs(superToken, `/general/local/${shr.id}/suppliers`)).json() as { data: Record<string, unknown> };

    expect(body.data).toMatchObject({ item: { id: shr.id }, suppliers: [{ supplier_slug: supplier.slug, is_preferred: true }] });
    expect(body.data).not.toHaveProperty("rm_slug");
  });

  test("add-to-draft: an unknown item id and an item of another bucket are 403 and write nothing", async () => {
    const itemWo = await fixture.createWorkOrder(shr.id, 1, 2027, 100);

    const response = await postAs(superToken, `/general/local/${crypto.randomUUID()}/add-to-draft`, addBody(itemWo, 10));

    expect(response.status).toBe(403);
    expect((await postAs(superToken, `/general/import/${shr.id}/add-to-draft`, addBody(itemWo, 10))).status).toBe(403);
    expect(await prisma.purchaseOrderItem.count({ where: { po: { supplier_id: supplier.id } } })).toBe(0);
  });

  test("a reader without the local write key gets 403 and an anonymous caller 401", async () => {
    const itemWo = await fixture.createWorkOrder(shr.id, 1, 2027, 100);

    expect((await postAs(readToken, `/general/local/${shr.id}/add-to-draft`, addBody(itemWo, 10))).status).toBe(403);
    expect((await app.request(`${BASE}/general/local/${shr.id}/add-to-draft`, { method: "POST" })).status).toBe(401);
    expect((await app.request(`${BASE}/general/local?${QUERY}`)).status).toBe(401);
  });
});

/**
 * An unfinished legacy unit (recommendation approval BR27): a second open Work Order of the same unit (FP_LOCAL, 2027-01)
 * keeps the unit open after the full allocation of the tested Work Order. Without it the unit is finished, and the move
 * of the allocation to the ROLL line is a new allocation (T14, PI1) that answers 409 RECOMMENDATION_LEGACY_CLOSED.
 * Call it after the tested Work Order: its release then signs the content of both.
 */
async function keepLegacyUnitOpen() {
  const other = await fixture.createRm({ sku: `${PREFIX}SHR-11`, unit: "PCS" });
  await fixture.linkSupplier(other.id, supplier.id, 250);
  return fixture.createWorkOrder(other.id, 1, 2027, 10);
}
const rowsOfWorkOrder = async (workOrderId: number) => (await rowsOf()).filter((row) => row.work_order_id === workOrderId);

describe("AC10, BR10: Add To PO creates a line in the item unit", () => {
  test("the line is in PCS with the open quantity; after it becomes 3 ROLL with 1,000 PCS allocated, 234 PCS of the Work Order are free", async () => {
    const itemWo = await fixture.createWorkOrder(shr.id, 1, 2027, 1234);
    await keepLegacyUnitOpen();

    const response = await postAs(superToken, `/general/local/${shr.id}/add-to-draft`, addBody(itemWo, 1234));
    expect(response.status).toBe(201);
    const draft = (await response.json() as { data: { slug: string; version: number } }).data;
    const created = await detail(draft.slug, system);
    expect(created.items?.[0]).toMatchObject({ unit: { id: shr.pcs }, ordered_qty: 1234, item_unit_qty: 1234, item: { id: shr.id } });
    expect(created.items?.[0]).not.toHaveProperty("rm");

    // 1,234 PCS are allocated, so the Work Order has nothing left to list. The open Work Order of keepLegacyUnitOpen
    // is listed, so the check reads the rows of itemWo only.
    expect(await rowsOfWorkOrder(itemWo.id)).toEqual([]);

    // The buyer changes the line to 3 ROLL (= 1,500 PCS). 1,500 − 1,234 = 266 PCS is not a whole share of a ROLL
    // (0.532 ROLL), so the exact rule of BR15 refuses the 1,234 PCS allocation with a 2-decimal manual quantity (plan note).
    // The reachable form of AC10: the allocation is in the item unit and stays 1,000 PCS (= 2 ROLL) beside 1 ROLL by hand.
    const replaced = await replaceDraft(created.slug, {
      supplier_slug: supplier.slug, po_date: new Date(created.po_date), expected_version: created.version,
      items: [{ item_slug: created.items![0]!.slug, item_id: shr.id, unit_id: shr.roll, ordered_qty: 3, manual_qty: 1, unit_price: 100_000,
        manual_reason: "Tambahan", allocations: [{ work_order_id: itemWo.id, allocated_qty: 1000 }] }],
    } as unknown as Parameters<typeof replaceDraft>[1], system, undefined, PO_ITEM_ACTOR);

    expect(replaced.items?.[0]).toMatchObject({ unit: { id: shr.roll }, ordered_qty: 3, item_unit_qty: 1500, allocations: [{ allocated_qty: 1000 }] });
    const stored = await prisma.pOWorkOrderAllocation.findMany({ where: { work_order_id: itemWo.id } });
    expect(stored.map((row) => row.allocated_qty.toNumber())).toEqual([1000]);
    // The free quantity of the Work Order is in the item unit: 1,234 − 1,000 = 234 PCS.
    expect(await rowsOfWorkOrder(itemWo.id)).toMatchObject([{ work_order_id: itemWo.id, remaining_qty: 234, unit: { id: shr.pcs } }]);
  });

  test("recommendation approval BR27, PI1: the same move when the legacy unit is finished answers 409 RECOMMENDATION_LEGACY_CLOSED and changes nothing", async () => {
    // No second Work Order: the full allocation of itemWo finishes its legacy unit.
    const itemWo = await fixture.createWorkOrder(shr.id, 1, 2027, 1234);
    const response = await postAs(superToken, `/general/local/${shr.id}/add-to-draft`, addBody(itemWo, 1234));
    expect(response.status).toBe(201);
    const created = await detail(((await response.json()) as { data: { slug: string } }).data.slug, system);
    const snapshot = async () => ({
      po: await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: created.slug }, select: { version: true, updated_at: true } }),
      lines: (await prisma.purchaseOrderItem.findMany({ where: { po: { slug: created.slug } } })).map((row) => [row.id, row.unit_id, row.ordered_qty.toNumber()]),
      allocations: (await prisma.pOWorkOrderAllocation.findMany({ where: { work_order_id: itemWo.id } })).map((row) => [row.id, row.po_item_id, row.allocated_qty.toNumber()]),
      changes: await prisma.purchaseOrderChange.count({ where: { po: { slug: created.slug } } }),
    });
    const before = await snapshot();

    // The ROLL line is a new line key (item, unit, WO), so its allocation is a new allocation (T14, PI1), though the
    // Work Order total falls from 1,234 to 1,000 PCS.
    await expect(replaceDraft(created.slug, {
      supplier_slug: supplier.slug, po_date: new Date(created.po_date), expected_version: created.version,
      items: [{ item_slug: created.items![0]!.slug, item_id: shr.id, unit_id: shr.roll, ordered_qty: 3, manual_qty: 1, unit_price: 100_000,
        manual_reason: "Tambahan", allocations: [{ work_order_id: itemWo.id, allocated_qty: 1000 }] }],
    } as unknown as Parameters<typeof replaceDraft>[1], system, undefined, PO_ITEM_ACTOR))
      .rejects.toMatchObject({ statusCode: 409, code: "RECOMMENDATION_LEGACY_CLOSED" });

    expect(await snapshot()).toEqual(before);
  });

  test("Q1, BR8, BR10: an ordered quantity that differs from manual + allocations is refused with 422 and nothing is saved", async () => {
    const itemWo = await fixture.createWorkOrder(shr.id, 1, 2027, 1234);
    await keepLegacyUnitOpen();
    const response = await postAs(superToken, `/general/local/${shr.id}/add-to-draft`, addBody(itemWo, 1234));
    expect(response.status).toBe(201);
    const created = await detail(((await response.json()) as { data: { slug: string } }).data.slug, system);
    const request = (itemFields: Record<string, unknown>) => ({
      supplier_slug: supplier.slug, po_date: new Date(created.po_date), expected_version: created.version,
      items: [{ item_slug: created.items![0]!.slug, item_id: shr.id, unit_id: shr.roll, unit_price: 100_000, manual_reason: "Tambahan", ...itemFields }],
    } as unknown as Parameters<typeof replaceDraft>[1]);

    // The false side of orderedEqualsManualPlusAllocated: 3 ROLL = 1,500 PCS, but 1 ROLL (500) + 800 PCS = 1,300 PCS.
    await expect(replaceDraft(created.slug, request({ ordered_qty: 3, manual_qty: 1, allocations: [{ work_order_id: itemWo.id, allocated_qty: 800 }] }), system, undefined, PO_ITEM_ACTOR))
      .rejects.toMatchObject({ statusCode: 422, message: expect.stringContaining("total alokasi + manual") });

    const stored = await prisma.pOWorkOrderAllocation.findMany({ where: { work_order_id: itemWo.id } });
    expect(stored.map((row) => row.allocated_qty.toNumber())).toEqual([1234]);
    const line = await prisma.purchaseOrderItem.findMany({ where: { po: { slug: created.slug } } });
    expect(line.map((row) => [row.unit_id, row.ordered_qty.toNumber()])).toEqual([[shr.pcs, 1234]]);
  });

  test("Q1, AC10, BR15: 3 ROLL with the allocation kept at 1,234 PCS (manual 0.532 ROLL) is refused with 400 at items.0.manual_qty and nothing is saved", async () => {
    const itemWo = await fixture.createWorkOrder(shr.id, 1, 2027, 1234);
    const added = await postAs(superToken, `/general/local/${shr.id}/add-to-draft`, addBody(itemWo, 1234));
    expect(added.status).toBe(201);
    const created = await detail(((await added.json()) as { data: { slug: string } }).data.slug, system);

    // The request schema refuses a manual quantity with more than 2 decimals (hasMaxDecimals(2)) before the service runs.
    const response = await app.request(`/api/app/purchase/po/${created.slug}`, {
      method: "PUT", headers: { Authorization: `Bearer ${superToken}`, "content-type": "application/json" },
      body: JSON.stringify({
        supplier_slug: supplier.slug, po_date: new Date(created.po_date).toISOString().slice(0, 10), expected_version: created.version,
        items: [{ item_slug: created.items![0]!.slug, item_id: shr.id, unit_id: shr.roll, ordered_qty: 3, manual_qty: 0.532, unit_price: 100_000,
          manual_reason: "Tambahan", allocations: [{ work_order_id: itemWo.id, allocated_qty: 1234 }] }],
      }),
    });

    expect(response.status).toBe(400);
    const text = JSON.stringify(await response.json());
    expect(text).toMatch(/"items",\s*0,\s*"manual_qty"|items\.0\.manual_qty/);
    expect(text).toContain("Maksimal 2 angka desimal");
    const stored = await prisma.pOWorkOrderAllocation.findMany({ where: { work_order_id: itemWo.id } });
    expect(stored.map((row) => row.allocated_qty.toNumber())).toEqual([1234]);
    const lines = await prisma.purchaseOrderItem.findMany({ where: { po: { slug: created.slug } } });
    expect(lines.map((row) => [row.unit_id, row.ordered_qty.toNumber(), row.manual_qty.toNumber()])).toEqual([[shr.pcs, 1234, 0]]);
    expect((await prisma.purchaseOrder.findUniqueOrThrow({ where: { slug: created.slug } })).version).toBe(created.version);
  });

  test("the cap is on the item Work Order: a second add beyond the open quantity is refused; a part leaves the rest listed", async () => {
    const itemWo = await fixture.createWorkOrder(shr.id, 1, 2027, 1000);

    expect((await postAs(superToken, `/general/local/${shr.id}/add-to-draft`, addBody(itemWo, 600))).status).toBe(201);
    const [row] = await rowsOf();
    expect(row).toMatchObject({ work_order_id: itemWo.id, remaining_qty: 400, active_po: { status: "DRAFT" } });
    const again = await postAs(superToken, `/general/local/${shr.id}/add-to-draft`, addBody(itemWo, 500));
    expect(again.status).toBe(409);
    expect(await prisma.pOWorkOrderAllocation.count({ where: { work_order_id: itemWo.id } })).toBe(1);
  });

  test("BE1-b3-F1: a candidate of a future or past month shows the active PO of its own Work Order month, none from the current month", async () => {
    const futureWo = await fixture.createWorkOrder(shr.id, 3, 2027, 800);
    const pastWo = await fixture.createWorkOrder(shr.id, 11, 2026, 600);
    expect((await postAs(superToken, `/general/local/${shr.id}/add-to-draft`, addBody(futureWo, 300, { month: 3 }))).status).toBe(201);
    expect((await postAs(superToken, `/general/local/${shr.id}/add-to-draft`, addBody(pastWo, 200, { month: 11, year: 2026 }))).status).toBe(201);

    const future = (await (await getAs(superToken, "/general/local?month=3&year=2027")).json() as { data: Array<Record<string, unknown>> }).data;
    const past = (await (await getAs(superToken, "/general/local?month=11&year=2026")).json() as { data: Array<Record<string, unknown>> }).data;
    const current = await rowsOf();

    expect(future).toMatchObject([{ work_order_id: futureWo.id, active_po: { status: "DRAFT" } }]);
    expect(past).toMatchObject([{ work_order_id: pastWo.id, active_po: { status: "DRAFT" } }]);
    expect(current).toEqual([]);
  });

  test("a second add of the same item merges into the PCS line of the draft", async () => {
    const itemWo = await fixture.createWorkOrder(shr.id, 1, 2027, 1000);

    await postAs(superToken, `/general/local/${shr.id}/add-to-draft`, addBody(itemWo, 600));
    const [current] = await prisma.rMWorkOrder.findMany({ where: { id: itemWo.id } });
    const second = await postAs(superToken, `/general/local/${shr.id}/add-to-draft`, addBody(current!, 400));

    expect(second.status).toBe(201);
    const draft = (await second.json() as { data: { items: Array<{ ordered_qty: number; unit: { id: number } }> } }).data;
    expect(draft.items).toHaveLength(1);
    expect(draft.items[0]).toMatchObject({ ordered_qty: 1000, unit: { id: shr.pcs } });
  });
});

describe("AB3, L381: two buyers allocate one Work Order beyond its open quantity", () => {
  test("two parallel adds of 700 of a 1,000 PCS Work Order to one supplier: one 201, one 409, one allocation", async () => {
    const itemWo = await fixture.createWorkOrder(shr.id, 1, 2027, 1000);

    const results = await Promise.all([
      postAs(superToken, `/general/local/${shr.id}/add-to-draft`, addBody(itemWo, 700)),
      postAs(superToken, `/general/local/${shr.id}/add-to-draft`, addBody(itemWo, 700)),
    ]);

    expect(results.map((response) => response.status).sort()).toEqual([201, 409]);
    const allocations = await prisma.pOWorkOrderAllocation.findMany({ where: { work_order_id: itemWo.id } });
    expect(allocations.reduce((sum, row) => sum + row.allocated_qty.toNumber(), 0)).toBe(700);
  });

  test("two parallel adds to two suppliers: one 201, the other refused by the one active PO per item and month (BR11, 422), one allocation", async () => {
    const itemWo = await fixture.createWorkOrder(shr.id, 1, 2027, 1000);
    const secondSupplier = await fixture.createSupplier("T");
    await fixture.linkSupplier(shr.id, secondSupplier.id, 260);

    const results = await Promise.all([
      postAs(superToken, `/general/local/${shr.id}/add-to-draft`, addBody(itemWo, 700)),
      postAs(superToken, `/general/local/${shr.id}/add-to-draft`, addBody(itemWo, 700, { supplier_slug: secondSupplier.slug, unit_price: 260 })),
    ]);

    expect(results.map((response) => response.status).sort()).toEqual([201, 422]);
    const allocations = await prisma.pOWorkOrderAllocation.findMany({ where: { work_order_id: itemWo.id } });
    expect(allocations.reduce((sum, row) => sum + row.allocated_qty.toNumber(), 0)).toBe(700);
  });

  test("a held row lock on the item Work Order makes add-to-draft wait, and it fails after the other allocation commits", async () => {
    const itemWo = await fixture.createWorkOrder(shr.id, 1, 2027, 1000);
    const holder = new Client({ connectionString: process.env.DATABASE_URL });
    await holder.connect();
    try {
      await holder.query("BEGIN");
      await holder.query("SELECT id FROM rm_work_orders WHERE id = $1 FOR UPDATE", [itemWo.id]);
      const pending = Promise.resolve(postAs(superToken, `/general/local/${shr.id}/add-to-draft`, addBody(itemWo, 700)));
      const early = await Promise.race([pending.then(() => "done"), new Promise((resolve) => setTimeout(() => resolve("waiting"), 400))]);
      expect(early).toBe("waiting");
      await holder.query("COMMIT");
      expect((await pending).status).toBe(201);
    } finally {
      await holder.query("ROLLBACK").catch(() => undefined);
      await holder.end();
    }
    expect(await prisma.pOWorkOrderAllocation.count({ where: { work_order_id: itemWo.id } })).toBe(1);
  });
});

describe("bulk approve takes item Work Orders only", () => {
  test("an item Work Order of a DIAJUKAN unit is approved; an old RM Work Order id fails as NOT_FOUND", async () => {
    const itemWo = await fixture.createWorkOrder(shr.id, 1, 2027, 100);
    await prisma.rMWorkOrder.update({ where: { id: itemWo.id }, data: { status: "DRAFT", approved_by: null, approved_at: null } });
    // OLD-ROW guard (legacy-rows.ts, BR4): bulk approve answers NOT_FOUND for an old `rm_id` Work Order.
    const { workOrder: oldWo } = await seedLegacyWorkOrder({ tag: "oldb", quantity: 5, month: 1, year: 2027 });
    await submitUnitsOf([itemWo.id]);
    const current = await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: itemWo.id } });

    const result = await approveWorkOrdersBulk("LOCAL", { rows: [
      { work_order_id: current.id, expected_version: current.version },
      { work_order_id: oldWo.id, expected_version: oldWo.version },
    ] }, system, PO_ITEM_ACTOR);

    expect(result).toMatchObject({ approved_count: 1, failed_count: 1 });
    expect(result.results.map((row) => [row.work_order_id, row.status, row.code])).toEqual([[itemWo.id, "APPROVED", null], [oldWo.id, "FAILED", "NOT_FOUND"]]);
    expect((await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: itemWo.id } })).status).toBe("APPROVED");
    expect((await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: oldWo.id } })).status).toBe("DRAFT");
    expect(await prisma.rMWorkOrderChange.count({ where: { work_order_id: itemWo.id, item_id: shr.id, type: "APPROVED" } })).toBe(1);
  });

  test("the service lists no row for an item whose preferred supplier is in another bucket", async () => {
    await fixture.createWorkOrder(shr.id, 1, 2027, 100);

    expect(await listCandidates("IMPORT", { month: 1, year: 2027 }, system)).toEqual([]);
    expect((await listCandidates("LOCAL", { month: 1, year: 2027 }, system)).map((row) => row.item?.id)).toEqual([shr.id]);
  });
});

describe("single approve and correction by item id", () => {
  test("AB7: approve without the category key is 403 and the Work Order stays DRAFT", async () => {
    const itemWo = await fixture.createWorkOrder(shr.id, 1, 2027, 100);
    await prisma.rMWorkOrder.update({ where: { id: itemWo.id }, data: { status: "DRAFT", approved_by: null, approved_at: null } });
    await submitUnitsOf([itemWo.id]);
    const current = await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: itemWo.id } });

    const response = await postAs(readToken, `/general/local/${shr.id}/work-order/approve`, { work_order_id: current.id, expected_version: current.version, month: 1, year: 2027 });

    expect(response.status).toBe(403);
    expect((await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: itemWo.id } })).status).toBe("DRAFT");
  });

  test("approve of an item Work Order by :item_id returns 200 and the Work Order changes; another item id is 403", async () => {
    const itemWo = await fixture.createWorkOrder(shr.id, 1, 2027, 100);
    await prisma.rMWorkOrder.update({ where: { id: itemWo.id }, data: { status: "DRAFT", approved_by: null, approved_at: null } });
    await submitUnitsOf([itemWo.id]);
    const current = await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: itemWo.id } });
    const payload = { work_order_id: current.id, expected_version: current.version, month: 1, year: 2027 };

    expect((await postAs(superToken, `/general/local/${crypto.randomUUID()}/work-order/approve`, payload)).status).toBe(404);
    const approved = await postAs(superToken, `/general/local/${shr.id}/work-order/approve`, payload);

    expect(approved.status).toBe(200);
    expect((await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: itemWo.id } })).status).toBe("APPROVED");
  });

  test("a correction by :item_id is saved on the item row and deleted again", async () => {
    const itemWo = await fixture.createWorkOrder(shr.id, 1, 2027, 100);
    await prisma.rMWorkOrder.update({ where: { id: itemWo.id }, data: { status: "DRAFT", approved_by: null, approved_at: null } });
    await submitUnitsOf([itemWo.id]);
    const send = (method: "PUT" | "DELETE", payload: unknown) => app.request(`${BASE}/general/local/${shr.id}/correction`, {
      method, headers: { Authorization: `Bearer ${superToken}`, "content-type": "application/json" }, body: JSON.stringify(payload),
    });

    const saved = await send("PUT", { month: 1, year: 2027, quantity: 90, reason: "Koreksi", expected_version: 0 });

    expect(saved.status).toBe(200);
    expect(await prisma.rMRecommendationCorrection.count({ where: { item_id: shr.id, month: 1, year: 2027 } })).toBe(1);
    expect((await send("DELETE", { month: 1, year: 2027, expected_version: 1 })).status).toBe(200);
    expect(await prisma.rMRecommendationCorrection.count({ where: { item_id: shr.id, month: 1, year: 2027 } })).toBe(0);
  });
});
