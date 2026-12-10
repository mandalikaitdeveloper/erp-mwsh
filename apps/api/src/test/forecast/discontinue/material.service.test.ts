import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { ResponseDiscontinueMaterialSchema } from "@erp/shared/forecast/discontinue/discontinue.schema";
import { listMaterials } from "../../../modules/application/forecast/discontinue/material/material.service.js";
import { createItem } from "../../../modules/application/item/item.service.js";
import {
  ACTOR, PERIOD, PREFIX, cleanupDiscontinue, createFg, createOpenPo, createPrismaCallCounter, createRm, createSupplier, setAnchor, setQcStock, setRecipe, setStock,
} from "./discontinue.fixtures.js";

beforeEach(cleanupDiscontinue);
afterEach(cleanupDiscontinue);

const query = (extra: Record<string, unknown> = {}) => ({ ...PERIOD, page: 1, take: 20, order: "asc" as const, ...extra });

/**
 * FG1: A (anchor, 1) and S (2), anchor 1.0025 → S needs 2.005.
 * FG2: B (anchor, 1) and S (1), anchor 3 → S needs 3. S total 5.005 → recommendation 5.01 (half-up).
 */
async function seedShared() {
  const fg1 = await createFg("M1", { name: "FG Satu" });
  const fg2 = await createFg("M2", { name: "FG Dua" });
  const a = await createRm("a");
  const b = await createRm("b");
  const s = await createRm("s");
  await setRecipe(fg1.id, [{ rm_id: a.id, quantity: 1 }, { rm_id: s.id, quantity: 2 }]);
  await setRecipe(fg2.id, [{ rm_id: b.id, quantity: 1 }, { rm_id: s.id, quantity: 1 }]);
  await setAnchor(fg1.id, a.id, "1.0025");
  await setAnchor(fg2.id, b.id, 3);
  return { fg1, fg2, a, b, s };
}

describe("BR8 material view", () => {
  test("sums the needs of two FG per RM, lists the breakdown per FG, and rounds the recommendation half-up to 2 decimals", async () => {
    const { fg1, fg2, a, b, s } = await seedShared();

    const result = await listMaterials(query());

    expect(result.total).toBe(3);
    const bySlug = new Map(result.items.map((row) => [row.rm_slug, row]));
    expect(bySlug.get(s.slug)).toMatchObject({ total_need: 5.005, recommendation: 5.01, stock: 0, open_po: 0, work_order: null });
    expect(bySlug.get(s.slug)?.breakdown).toEqual([
      { fg_slug: fg1.slug, fg_code: fg1.code, fg_name: fg1.name, need: 2.005 },
      { fg_slug: fg2.slug, fg_code: fg2.code, fg_name: fg2.name, need: 3 },
    ]);
    expect(bySlug.get(a.slug)).toMatchObject({ total_need: 1.0025, recommendation: 1 });
    expect(bySlug.get(b.slug)).toMatchObject({ total_need: 3, recommendation: 3, rm_code: b.barcode, rm_name: b.name, uom: "KG" });
    expect(result.items.every((row) => ResponseDiscontinueMaterialSchema.safeParse(row).success)).toBe(true);
  });

  test("stock and Open PO reduce the recommendation, never below 0", async () => {
    const { s, b } = await seedShared();
    const supplier = await createSupplier("m");
    await setStock(s.id, 2);
    await createOpenPo("m1", s.id, supplier.id, 1);
    await setStock(b.id, 10);

    const bySlug = new Map((await listMaterials(query())).items.map((row) => [row.rm_slug, row]));

    expect(bySlug.get(s.slug)).toMatchObject({ stock: 2, open_po: 1, total_need: 5.005, recommendation: 2.01 });
    expect(bySlug.get(b.slug)).toMatchObject({ stock: 10, recommendation: 0 });
  });

  test("skips invalid anchors and anchors of an FG that is no longer DISCONTINUE", async () => {
    const { s } = await seedShared();
    const gone = await createFg("M3");
    const c = await createRm("c");
    const d = await createRm("d");
    await setRecipe(gone.id, [{ rm_id: c.id, quantity: 1 }]);
    await setAnchor(gone.id, d.id, 9);
    const active = await createFg("M4");
    await setRecipe(active.id, [{ rm_id: s.id, quantity: 1 }]);
    await setAnchor(active.id, s.id, 100);
    await prisma.finishGood.update({ where: { id: active.id }, data: { status: "ACTIVE" } });

    const result = await listMaterials(query());

    expect(result.items.map((row) => row.rm_slug)).not.toContain(c.slug);
    expect(result.items.find((row) => row.rm_slug === s.slug)?.total_need).toBe(5.005);
  });

  test("shows the Discontinue Work Order of the month, not the General one", async () => {
    const { s, a } = await seedShared();
    const discontinue = await prisma.rMWorkOrder.create({
      data: { rm_id: s.id, ...PERIOD, quantity: 4, status: "APPROVED", version: 3, source: "DISCONTINUE", created_by: ACTOR },
    });
    await prisma.rMWorkOrder.create({ data: { rm_id: a.id, ...PERIOD, quantity: 9, created_by: ACTOR } });

    const bySlug = new Map((await listMaterials(query())).items.map((row) => [row.rm_slug, row]));

    expect(bySlug.get(s.slug)?.work_order).toEqual({ id: discontinue.id, status: "APPROVED", quantity: 4, version: 3 });
    expect(bySlug.get(a.slug)?.work_order).toBeNull();
  });

  test("AC26: an old Discontinue Work Order still shows beside an item Work Order of the same month", async () => {
    const { s } = await seedShared();
    const discontinue = await prisma.rMWorkOrder.create({
      data: { rm_id: s.id, ...PERIOD, quantity: 4, status: "APPROVED", version: 3, source: "DISCONTINUE", created_by: ACTOR },
    });
    const item = await createItem(
      { type: "RM", data: { sku: `${PREFIX}-ITEM`, name: "Item RM", category: `${PREFIX}-CAT`, unit: `${PREFIX}-UNIT` } },
      ACTOR,
    );
    await prisma.rMWorkOrder.create({ data: { item_id: item.id, item_type: "RM", ...PERIOD, quantity: 9, created_by: ACTOR } });

    const result = await listMaterials(query());

    expect(result.total).toBe(3);
    const bySlug = new Map(result.items.map((row) => [row.rm_slug, row]));
    expect(bySlug.get(s.slug)?.work_order).toEqual({ id: discontinue.id, status: "APPROVED", quantity: 4, version: 3 });
  });

  test("lists an RM with a Discontinue Work Order but no need any more, with recommendation 0", async () => {
    await seedShared();
    const orphan = await createRm("orphan");
    await prisma.rMWorkOrder.create({ data: { rm_id: orphan.id, ...PERIOD, quantity: 4, source: "DISCONTINUE", created_by: ACTOR } });

    const row = (await listMaterials(query())).items.find((item) => item.rm_slug === orphan.slug);

    expect(row).toMatchObject({ total_need: 0, recommendation: 0, breakdown: [], work_order: { quantity: 4, status: "DRAFT" } });
  });
});

describe("BR8 Di QC in the material view (AC20)", () => {
  test("AC20: need 200 with stock 50, Di QC 58, Open PO 42 gives the supply 150 and the Recommendation 50", async () => {
    const fg = await createFg("MQ1", { name: "FG Di QC" });
    const rm = await createRm("q");
    await setRecipe(fg.id, [{ rm_id: rm.id, quantity: 1 }]);
    await setAnchor(fg.id, rm.id, 200);
    await setStock(rm.id, 50);
    await setQcStock(rm.id, 58);
    const supplier = await createSupplier("mq");
    await createOpenPo("mq", rm.id, supplier.id, 42);

    const result = await listMaterials(query());

    expect(result.items).toHaveLength(1);
    expect(result.items[0]).toMatchObject({ rm_slug: rm.slug, total_need: 200, stock: 50, in_qc: 58, open_po: 42, recommendation: 50 });
    expect(ResponseDiscontinueMaterialSchema.parse(result.items[0])).toMatchObject({ in_qc: 58 });
  });
});

describe("rm-notes AC10: the note of the RM and month", () => {
  test("a material row carries the note of the view's month; another month or no note gives null", async () => {
    const { s, a, b } = await seedShared();
    await prisma.rmPlanningNote.createMany({
      data: [
        { rm_id: s.id, month: PERIOD.month, year: PERIOD.year, note: "Cek MOQ", created_by: ACTOR, updated_by: ACTOR },
        { rm_id: a.id, month: PERIOD.month === 12 ? 1 : PERIOD.month + 1, year: PERIOD.year, note: "Bulan lain", created_by: ACTOR, updated_by: ACTOR },
      ],
    });

    const bySlug = new Map((await listMaterials(query())).items.map((row) => [row.rm_slug, row]));

    expect(bySlug.get(s.slug)?.note).toMatchObject({ text: "Cek MOQ", version: 1, updated_by: ACTOR });
    expect(bySlug.get(a.slug)?.note).toBeNull();
    expect(bySlug.get(b.slug)?.note).toBeNull();
    expect([...bySlug.values()].every((row) => ResponseDiscontinueMaterialSchema.safeParse(row).success)).toBe(true);
  });
});

describe("paging, sort, and search", () => {
  test("pages with a stable sort by code, and sorts by total need descending", async () => {
    const { a, b, s } = await seedShared();

    const first = await listMaterials(query({ take: 2 }));
    const second = await listMaterials(query({ take: 2, page: 2 }));
    const byNeed = await listMaterials(query({ sortBy: "total_need", order: "desc" }));

    expect([...first.items, ...second.items].map((row) => row.rm_slug)).toEqual([a.slug, b.slug, s.slug]);
    expect(first.total).toBe(3);
    expect(byNeed.items.map((row) => row.rm_slug)).toEqual([s.slug, b.slug, a.slug]);
  });

  test("searches by RM code and by RM name", async () => {
    const { b } = await seedShared();

    const byCode = await listMaterials(query({ search: "fdisc-b" }));
    const byName = await listMaterials(query({ search: "RM b" }));

    expect(byCode.items.map((row) => row.rm_slug)).toEqual([b.slug]);
    expect(byName.items.map((row) => row.rm_slug)).toEqual([b.slug]);
  });
});

// The Prisma call count proves batching (T09); the D09 check (no query inside a loop) was done by reading the code.
describe("N5, T09 batched reads", () => {
  test("the Prisma call count is the same for 1 FG with 1 RM and for 5 FG with 12 RM", async () => {
    const single = await createFg("B0");
    const singleRm = await createRm("b0");
    await setRecipe(single.id, [{ rm_id: singleRm.id, quantity: 1 }]);
    await setAnchor(single.id, singleRm.id, 1);
    const one = createPrismaCallCounter(prisma);
    await listMaterials(query(), one.db);

    const rms = await Promise.all(Array.from({ length: 11 }, (_, index) => createRm(`b${index + 1}`)));
    for (const [index, key] of ["B1", "B2", "B3", "B4"].entries()) {
      const fg = await createFg(key);
      const own = rms.slice(index * 3, index * 3 + 3);
      await setRecipe(fg.id, own.map((rm) => ({ rm_id: rm.id, quantity: 1 })));
      await setAnchor(fg.id, own[0]!.id, 2);
    }
    const many = createPrismaCallCounter(prisma);
    const result = await listMaterials(query(), many.db);

    expect(result.total).toBe(12);
    expect(one.prismaCallCount()).toBeGreaterThan(0);
    expect(many.prismaCallCount()).toBe(one.prismaCallCount());
  });
});
