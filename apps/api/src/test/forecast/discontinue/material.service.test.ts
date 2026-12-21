import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { ResponseDiscontinueMaterialSchema } from "@erp/shared/forecast/discontinue/discontinue.schema";
import { listMaterials } from "../../../modules/application/forecast/discontinue/material/material.service.js";
import {
  ACTOR, PERIOD, cleanupDiscontinue, createItemDiscontinueOrder, createItemFg, createItemOpenPo, createItemRm, createPrismaCallCounter,
  createSupplier, setItemAnchor, setItemRecipe, setItemStock,
} from "./discontinue.fixtures.js";
import { createLegacyFg, createLegacyRecipe, createLegacyRm } from "../../fixtures/legacy-rows.js";

beforeEach(cleanupDiscontinue);
afterEach(cleanupDiscontinue);

const query = (extra: Record<string, unknown> = {}) => ({ ...PERIOD, page: 1, take: 20, order: "asc" as const, ...extra });
const byId = <Row extends { item_id: string }>(rows: Row[]): Map<string, Row> => new Map(rows.map((row) => [row.item_id, row]));

/**
 * FG1: A (anchor, 1) and S (2), anchor 1.0025 → S needs 2.005.
 * FG2: B (anchor, 1) and S (1), anchor 3 → S needs 3. S total 5.005 → recommendation 5.01 (half-up).
 */
async function seedShared() {
  const fg1 = await createItemFg("M1", { name: "FG Satu" });
  const fg2 = await createItemFg("M2", { name: "FG Dua" });
  const a = await createItemRm("a");
  const b = await createItemRm("b");
  const s = await createItemRm("s");
  await setItemRecipe(fg1.id, [{ componentId: a.id, quantity: 1 }, { componentId: s.id, quantity: 2 }]);
  await setItemRecipe(fg2.id, [{ componentId: b.id, quantity: 1 }, { componentId: s.id, quantity: 1 }]);
  await setItemAnchor(fg1, a, "1.0025");
  await setItemAnchor(fg2, b, 3);
  return { fg1, fg2, a, b, s };
}

describe("BR8 material view on items", () => {
  test("sums the needs of two FG items per material, lists the breakdown per FG item, and rounds the recommendation half-up to 2 decimals", async () => {
    const { fg1, fg2, a, b, s } = await seedShared();

    const result = await listMaterials(query());

    expect(result.total).toBe(3);
    const rows = byId(result.items);
    expect(rows.get(s.id)).toMatchObject({ item_id: s.id, sku: s.sku, name: s.name, item_type: "RM", total_need: 5.005, recommendation: 5.01, stock: 0, open_po: 0, work_order: null });
    expect(rows.get(s.id)?.breakdown).toEqual([
      { item_id: fg1.id, sku: fg1.sku, name: fg1.name, need: 2.005 },
      { item_id: fg2.id, sku: fg2.sku, name: fg2.name, need: 3 },
    ]);
    expect(rows.get(a.id)).toMatchObject({ total_need: 1.0025, recommendation: 1 });
    expect(rows.get(b.id)).toMatchObject({ total_need: 3, recommendation: 3, sku: b.sku, name: b.name, uom: "FDISC-IU-KG" });
    expect(result.items.every((row) => ResponseDiscontinueMaterialSchema.safeParse(row).success)).toBe(true);
    expect(result.items.every((row) => !("rm_slug" in row) && !("in_qc" in row))).toBe(true);
  });

  test("AC9: needs 1,200.004 and 1,120.004 with stock 1,000 and Open PO 0 give the recommendation 1,320.01", async () => {
    const fg1 = await createItemFg("N1");
    const fg2 = await createItemFg("N2");
    const bottle = await createItemRm("bottle");
    const anchor1 = await createItemRm("anchor1");
    const anchor2 = await createItemRm("anchor2");
    await setItemRecipe(fg1.id, [{ componentId: anchor1.id, quantity: 1 }, { componentId: bottle.id, quantity: 1 }]);
    await setItemRecipe(fg2.id, [{ componentId: anchor2.id, quantity: 1 }, { componentId: bottle.id, quantity: 1 }]);
    await setItemAnchor(fg1, anchor1, "1200.004");
    await setItemAnchor(fg2, anchor2, "1120.004");
    await setItemStock(bottle, 1000);

    const row = byId((await listMaterials(query())).items).get(bottle.id);

    expect(row).toMatchObject({ total_need: 2320.008, stock: 1000, open_po: 0, recommendation: 1320.01 });
  });

  test("BR16, AC14: stock is GOOD plus HOLD in the QC Warehouse; REJECT and HOLD outside the QC Warehouse do not count", async () => {
    const { s } = await seedShared();
    await setItemStock(s, 40);
    await setItemStock(s, 60, { warehouse: "QC_INCOMING", condition: "HOLD" });
    await setItemStock(s, 5, { warehouse: "QC_INCOMING", condition: "REJECT" });
    await setItemStock(s, 7, { condition: "HOLD" });

    const rows = byId((await listMaterials(query())).items);

    expect(rows.get(s.id)).toMatchObject({ stock: 100 });
  });

  test("stock is the live GOOD total with QC and Open PO is the item Open PO; both reduce the recommendation, never below 0; HOLD outside the QC Warehouse does not count", async () => {
    const { s, b } = await seedShared();
    const supplier = await createSupplier("m");
    await setItemStock(s, 1);
    await setItemStock(s, 1, { warehouse: "QC_INCOMING" });
    await setItemStock(s, 50, { condition: "HOLD" });
    await createItemOpenPo("m1", s, supplier.id, 1);
    await setItemStock(b, 10);

    const rows = byId((await listMaterials(query())).items);

    expect(rows.get(s.id)).toMatchObject({ stock: 2, open_po: 1, total_need: 5.005, recommendation: 2.01 });
    expect(rows.get(b.id)).toMatchObject({ stock: 10, recommendation: 0 });
  });

  test("skips the anchors of an FG item that is no longer DISCONTINUE", async () => {
    const { s } = await seedShared();
    const active = await createItemFg("M4");
    const c = await createItemRm("c");
    await setItemRecipe(active.id, [{ componentId: s.id, quantity: 1 }, { componentId: c.id, quantity: 1 }]);
    await setItemAnchor(active, s, 100);
    await prisma.item.update({ where: { id: active.id }, data: { status: "ACTIVE" } });

    const rows = byId((await listMaterials(query())).items);

    expect(rows.has(c.id)).toBe(false);
    expect(rows.get(s.id)?.total_need).toBe(5.005);
  });

  test("shows the Discontinue item Work Order of the month, not the General one", async () => {
    const { s, a } = await seedShared();
    const discontinue = await createItemDiscontinueOrder(s, 4, { status: "APPROVED", version: 3 });
    await prisma.rMWorkOrder.create({ data: { item_id: s.id, item_type: "RM", ...PERIOD, quantity: 8, created_by: ACTOR } });
    await prisma.rMWorkOrder.create({ data: { item_id: a.id, item_type: "RM", ...PERIOD, quantity: 9, created_by: ACTOR } });

    const rows = byId((await listMaterials(query())).items);

    expect(rows.get(s.id)?.work_order).toEqual({ id: discontinue.id, status: "APPROVED", quantity: 4, version: 3 });
    expect(rows.get(a.id)?.work_order).toBeNull();
  });

  test("lists an item with a Discontinue Work Order but no need any more, with recommendation 0", async () => {
    await seedShared();
    const orphan = await createItemRm("orphan");
    await createItemDiscontinueOrder(orphan, 4);

    const row = byId((await listMaterials(query())).items).get(orphan.id);

    expect(row).toMatchObject({ sku: orphan.sku, total_need: 0, recommendation: 0, breakdown: [], work_order: { quantity: 4, status: "DRAFT" } });
  });

  // Guards the old-row filter (`item_id IS NOT NULL`, kept until S12d): an old anchor (fg_id) and an old Work Order (rm_id) never show.
  test("AB3: an old anchor (fg_id) and an old Work Order (rm_id) never show and are not counted", async () => {
    const { s } = await seedShared();
    const oldFg = await createLegacyFg("OLD1");
    const oldAnchor = await createLegacyRm("old-a");
    const oldOther = await createLegacyRm("old-b");
    await createLegacyRecipe(oldFg.id, [oldAnchor.id, oldOther.id]);
    await prisma.discontinueAnchor.create({ data: { fg_id: oldFg.id, anchor_rm_id: oldAnchor.id, quantity: 99, ...PERIOD, created_by: ACTOR, updated_by: ACTOR } });
    await prisma.rMWorkOrder.create({ data: { rm_id: oldOther.id, ...PERIOD, quantity: 4, source: "DISCONTINUE", created_by: ACTOR } });

    const result = await listMaterials(query());

    expect(result.total).toBe(3);
    expect(byId(result.items).get(s.id)?.total_need).toBe(5.005);
  });
});

describe("BR12 the note of the item and month", () => {
  test("a material row carries the item note of the view's month; another month or no note gives null", async () => {
    const { s, a, b } = await seedShared();
    await prisma.rmPlanningNote.createMany({
      data: [
        { item_id: s.id, item_type: "RM", month: PERIOD.month, year: PERIOD.year, note: "Cek MOQ", created_by: ACTOR, updated_by: ACTOR },
        { item_id: a.id, item_type: "RM", month: PERIOD.month === 12 ? 1 : PERIOD.month + 1, year: PERIOD.year, note: "Bulan lain", created_by: ACTOR, updated_by: ACTOR },
      ],
    });

    const rows = byId((await listMaterials(query())).items);

    expect(rows.get(s.id)?.note).toMatchObject({ text: "Cek MOQ", version: 1, updated_by: ACTOR });
    expect(rows.get(a.id)?.note).toBeNull();
    expect(rows.get(b.id)?.note).toBeNull();
    expect([...rows.values()].every((row) => ResponseDiscontinueMaterialSchema.safeParse(row).success)).toBe(true);
  });
});

describe("paging, sort, and search", () => {
  test("pages with a stable sort by SKU, and sorts by total need descending", async () => {
    const { a, b, s } = await seedShared();

    const first = await listMaterials(query({ take: 2 }));
    const second = await listMaterials(query({ take: 2, page: 2 }));
    const byNeed = await listMaterials(query({ sortBy: "total_need", order: "desc" }));

    expect([...first.items, ...second.items].map((row) => row.item_id)).toEqual([a.id, b.id, s.id]);
    expect(first.total).toBe(3);
    expect(byNeed.items.map((row) => row.item_id)).toEqual([s.id, b.id, a.id]);
  });

  test("sorts by name and by recommendation", async () => {
    const { a, b, s } = await seedShared();

    const byName = await listMaterials(query({ sortBy: "name", order: "desc" }));
    const byRecommendation = await listMaterials(query({ sortBy: "recommendation" }));

    expect(byName.items.map((row) => row.item_id)).toEqual([s.id, b.id, a.id]);
    expect(byRecommendation.items.map((row) => row.item_id)).toEqual([a.id, b.id, s.id]);
  });

  test("searches by SKU and by name", async () => {
    const { b } = await seedShared();

    const bySku = await listMaterials(query({ search: "fdisc-b" }));
    const byName = await listMaterials(query({ search: "RM b" }));

    expect(bySku.items.map((row) => row.item_id)).toEqual([b.id]);
    expect(byName.items.map((row) => row.item_id)).toEqual([b.id]);
  });
});

// The Prisma call count proves batching (T09); the D09 check (no query inside a loop) was done by reading the code.
describe("N5, T09 batched reads", () => {
  test("the Prisma call count is the same for 1 FG item with 1 material and for 5 FG items with 12 materials", async () => {
    const single = await createItemFg("B0");
    const singleItem = await createItemRm("b0");
    await setItemRecipe(single.id, [{ componentId: singleItem.id, quantity: 1 }]);
    await setItemAnchor(single, singleItem, 1);
    const one = createPrismaCallCounter(prisma);
    await listMaterials(query(), one.db);

    const items = await Promise.all(Array.from({ length: 11 }, (_, index) => createItemRm(`b${index + 1}`)));
    for (const [index, key] of ["B1", "B2", "B3", "B4"].entries()) {
      const fg = await createItemFg(key);
      const own = items.slice(index * 3, index * 3 + 3);
      await setItemRecipe(fg.id, own.map((item) => ({ componentId: item.id, quantity: 1 })));
      await setItemAnchor(fg, own[0]!, 2);
    }
    const many = createPrismaCallCounter(prisma);
    const result = await listMaterials(query(), many.db);

    expect(result.total).toBe(12);
    expect(one.prismaCallCount()).toBeGreaterThan(0);
    expect(many.prismaCallCount()).toBe(one.prismaCallCount());
  });
});
