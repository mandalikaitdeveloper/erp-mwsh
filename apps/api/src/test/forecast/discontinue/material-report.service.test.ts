import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { BadRequestError } from "../../../lib/errors.js";
import { REPORT_TX_MAX_WAIT_MS, REPORT_TX_TIMEOUT_MS } from "../../../lib/table-report.js";
import { REPORT_MAX_ROWS } from "@erp/shared/report/report.schema";
import { RequestDiscontinueMaterialReportSchema } from "@erp/shared/forecast/discontinue/discontinue.schema";
import { MATERIAL_REPORT_TX_OPTIONS, buildMaterialReportCsv, loadMaterialRows, reportCsv } from "../../../modules/application/forecast/discontinue/material/material.service.js";
import {
  ACTOR, PERIOD, cleanupDiscontinue, createItemDiscontinueOrder, createItemFg, createItemRm, createPrismaCallCounter, itemSku, itemUnit, setItemAnchor, setItemRecipe,
} from "./discontinue.fixtures.js";

beforeEach(cleanupDiscontinue);
afterEach(cleanupDiscontinue);

const UOM = "FDISC-IU-KG";

/** FG item with anchor A (1) and S (2): anchor 10 → A 10, S 20. S has a formula-like name and an APPROVED Work Order of 20. */
async function seed() {
  const fg = await createItemFg("R1");
  const a = await createItemRm("ra");
  const s = await createItemRm("rs");
  await prisma.item.update({ where: { id: s.id }, data: { name: "=SUM(1,2)" } });
  await setItemRecipe(fg.id, [{ componentId: a.id, quantity: 1 }, { componentId: s.id, quantity: 2 }]);
  await setItemAnchor(fg, a, 10);
  await createItemDiscontinueOrder(s, 20, { status: "APPROVED" });
  return { fg, a, s };
}

const CAP = 50_000;

/**
 * One anchored FG item with CAP + 1 counted recipe components: CAP + 1 real material rows, each with need 1.
 * Rows go in with one set INSERT per table (generate_series).
 * @returns the item ids of the CAP non-anchor components.
 */
async function seedOverCap(): Promise<string[]> {
  const fg = await createItemFg("CAP");
  const anchor = await createItemRm("cap-anchor");
  await setItemRecipe(fg.id, [{ componentId: anchor.id, quantity: 1 }]);
  await setItemAnchor(fg, anchor, 1);
  const categoryId = (await prisma.item.findUniqueOrThrow({ where: { id: anchor.id }, select: { category_id: true } })).category_id;
  const unitId = await itemUnit("KG");
  // Set statements instead of 50,000 ORM calls. The rows are the same: CAP counted RM items with a recipe line each.
  await prisma.$executeRaw`
    INSERT INTO items (id, sku, type, name, category_id, unit_id, updated_by, updated_at)
    SELECT gen_random_uuid()::text, ${itemSku("CAPRM")} || '-' || lpad(n::text, 5, '0'), 'RM'::"ItemType",
           'FDISC RM cap-' || lpad(n::text, 5, '0'), ${categoryId}, ${unitId}, ${ACTOR}, now()
    FROM generate_series(0, ${CAP - 1}) AS n`;
  // The recipe seed below reads these rows with a prefix filter. Analyze right after the seed, before the next statement reads them.
  await prisma.$executeRaw`ANALYZE items`;
  await prisma.$executeRaw`
    INSERT INTO production_recipe_lines (recipe_item_id, component_item_id, quantity, use_size_calc, updated_at)
    SELECT ${fg.id}, i.id, 1, false, now() FROM items i WHERE i.sku LIKE ${`${itemSku("CAPRM")}-%`}`;
  await prisma.$executeRaw`ANALYZE production_recipe_lines`;
  const rows = await prisma.item.findMany({ where: { sku: { startsWith: `${itemSku("CAPRM")}-` } }, select: { id: true }, orderBy: { sku: "asc" } });
  return rows.map((row) => row.id);
}

describe("AC16 material CSV on items", () => {
  test("ALL: BOM, CRLF, SKU and Nama columns, no Di QC column, formula escaping, and raw tokens", async () => {
    const { a, s } = await seed();

    const csv = (await reportCsv({ scope: "ALL", query: { ...PERIOD } })).toString("utf8");

    expect(csv.startsWith("﻿")).toBe(true);
    const lines = csv.slice(1).split("\r\n");
    expect(lines[0]).toBe("SKU,Nama,Satuan,Stok,Open PO,Total Kebutuhan,Rekomendasi,Status Work Order,Kuantitas Work Order,Priority,Catatan");
    expect(lines[0]).not.toContain("Di QC");
    expect(lines[0]).not.toContain("Kode RM");
    expect(lines[1]).toBe(`${a.sku},${a.name},${UOM},0,0,10,10,,,,`);
    expect(lines[2]).toBe(`${s.sku},"'=SUM(1,2)",${UOM},0,0,20,20,APPROVED,20,NON_PRIORITY,`);
    expect(lines[3]).toBe("");
  });

  test("P2-R8-F2: the Priority cell of a row with a WO holds the WO Priority, and the cell of a row without a WO stays empty", async () => {
    const { a, s } = await seed();
    await prisma.rMWorkOrder.updateMany({ where: { item_id: s.id, source: "DISCONTINUE" }, data: { priority: "PRIORITY" } });

    const csv = (await reportCsv({ scope: "ALL", query: { ...PERIOD }, columns: ["sku", "work_order_priority"] })).toString("utf8");

    expect(csv.slice(1).split("\r\n")).toEqual(["SKU,Priority", `${a.sku},`, `${s.sku},PRIORITY`, ""]);
  });

  test("R3-R1-F10: the priority filter keeps the rows whose WO has that Priority, like the screen list; a row with no WO is in neither result", async () => {
    const { a, s } = await seed();
    await prisma.rMWorkOrder.updateMany({ where: { item_id: s.id, source: "DISCONTINUE" }, data: { priority: "PRIORITY" } });
    const lines = async (priority?: "PRIORITY" | "NON_PRIORITY") =>
      (await reportCsv({ scope: "ALL", query: { ...PERIOD, ...(priority ? { priority } : {}) }, columns: ["sku"] })).toString("utf8").slice(1).split("\r\n");

    expect(await lines("PRIORITY")).toEqual(["SKU", s.sku, ""]);
    expect(await lines("NON_PRIORITY")).toEqual(["SKU", ""]);
    expect(await lines()).toEqual(["SKU", a.sku, s.sku, ""]);
  });

  test("D1 (merge CODE r1): SELECTED applies the priority filter first, so a selected row that left the filter is 409 and a row inside it is kept", async () => {
    const { a, s } = await seed();
    await prisma.rMWorkOrder.updateMany({ where: { item_id: s.id, source: "DISCONTINUE" }, data: { priority: "PRIORITY" } });

    // `s` is PRIORITY: a PRIORITY filter keeps it, a NON_PRIORITY filter leaves it out, and the selection no longer holds.
    const kept = (await reportCsv({ scope: "SELECTED", selected_ids: [s.id], query: { ...PERIOD, priority: "PRIORITY" }, columns: ["sku"] })).toString("utf8");
    expect(kept.slice(1).split("\r\n")).toEqual(["SKU", s.sku, ""]);
    await expect(reportCsv({ scope: "SELECTED", selected_ids: [s.id], query: { ...PERIOD, priority: "NON_PRIORITY" }, columns: ["sku"] }))
      .rejects.toMatchObject({ statusCode: 409, message: "Pilihan data berubah. Refresh dan pilih ulang." });
    // A row without a WO is in neither Priority result (AC3), so it is 409 under any priority filter and exported without one.
    await expect(reportCsv({ scope: "SELECTED", selected_ids: [a.id], query: { ...PERIOD, priority: "PRIORITY" }, columns: ["sku"] }))
      .rejects.toMatchObject({ statusCode: 409 });
    const without = (await reportCsv({ scope: "SELECTED", selected_ids: [a.id], query: { ...PERIOD }, columns: ["sku"] })).toString("utf8");
    expect(without.slice(1).split("\r\n")).toEqual(["SKU", a.sku, ""]);
  });

  test("rm-notes AC9, AB6: the Catatan column carries the item note of the view's month, formula-guarded", async () => {
    const { s } = await seed();
    await prisma.rmPlanningNote.create({ data: { item_id: s.id, item_type: "RM", ...PERIOD, note: "@cmd, cek", created_by: ACTOR, updated_by: ACTOR } });

    const csv = (await reportCsv({ scope: "SELECTED", selected_ids: [s.id], query: { ...PERIOD }, columns: ["sku", "note"] })).toString("utf8");

    expect(csv.slice(1).split("\r\n")).toEqual(["SKU,Catatan", `${s.sku},"'@cmd, cek"`, ""]);
  });

  test("SELECTED takes item UUIDs and keeps the chosen rows and the request order of columns", async () => {
    const { s } = await seed();

    const csv = (await reportCsv({ scope: "SELECTED", selected_ids: [s.id], query: { ...PERIOD }, columns: ["recommendation", "sku"] })).toString("utf8");

    expect(csv.slice(1).split("\r\n")).toEqual(["Rekomendasi,SKU", `20,${s.sku}`, ""]);
  });

  test("SELECTED with an item that is no longer a material row is 409", async () => {
    await seed();
    const stranger = await createItemRm("stranger");

    await expect(reportCsv({ scope: "SELECTED", selected_ids: [stranger.id], query: { ...PERIOD } }))
      .rejects.toMatchObject({ statusCode: 409, message: "Pilihan data berubah. Refresh dan pilih ulang." });
  });

  test("the request schema refuses a slug id and the old Di QC column key", () => {
    const base = { scope: "SELECTED", query: { ...PERIOD } };

    expect(RequestDiscontinueMaterialReportSchema.safeParse({ ...base, selected_ids: ["fdisc-rm-slug"] }).success).toBe(false);
    expect(RequestDiscontinueMaterialReportSchema.safeParse({ ...base, selected_ids: [crypto.randomUUID()], columns: ["in_qc"] }).success).toBe(false);
    expect(RequestDiscontinueMaterialReportSchema.safeParse({ ...base, selected_ids: [crypto.randomUUID()], columns: ["sku", "name"] }).success).toBe(true);
  });

  test("Y1, S22: loadMaterialRows reads at most the cap + 1 anchor rows and Work Orders, and refuses a month over the cap", async () => {
    // Two anchored FG items and one Work Order: a lowered cap of 1 proves the bound without 50,000 rows.
    const first = await seed();
    const second = await createItemFg("R2");
    await setItemRecipe(second.id, [{ componentId: first.a.id, quantity: 1 }]);
    await setItemAnchor(second, first.a, 5);

    await expect(loadMaterialRows(prisma, PERIOD, 1)).rejects.toBeInstanceOf(BadRequestError);
    await expect(loadMaterialRows(prisma, PERIOD, 1)).rejects.toThrow("Data terlalu besar. Persempit filter; maksimal 50.000 baris.");
    await expect(loadMaterialRows(prisma, PERIOD, 2)).resolves.toHaveLength(2);

    // The default cap is the report cap, and both reads carry a `take` of cap + 1.
    const takes: Record<string, unknown> = {};
    const recordTake = <M extends object>(model: M, name: string): M =>
      new Proxy(model, {
        get(target, property, receiver): unknown {
          const value: unknown = Reflect.get(target, property, receiver);
          if (property !== "findMany" || typeof value !== "function") return value;
          return (args: { take?: number }) => { takes[name] = args.take; return Reflect.apply(value, target, [args]); };
        },
      });
    const recording = new Proxy(prisma, {
      get(target, property, receiver): unknown {
        const value: unknown = Reflect.get(target, property, receiver);
        if (property === "discontinueAnchor" || property === "rMWorkOrder") return recordTake(value as object, String(property));
        return value;
      },
    });
    await loadMaterialRows(recording, PERIOD);
    expect(takes).toEqual({ discontinueAnchor: REPORT_MAX_ROWS + 1, rMWorkOrder: REPORT_MAX_ROWS + 1 });
  });

  test("S18, S22: an ALL export whose month has more anchors than the cap fails before any read, even when the candidate count is within it", async () => {
    // Two anchored FG items share one component: 1 candidate item, 2 anchor rows. A lowered cap of 1 isolates the anchor bound.
    const first = await createItemFg("B1");
    const second = await createItemFg("B2");
    const shared = await createItemRm("shared");
    await setItemRecipe(first.id, [{ componentId: shared.id, quantity: 1 }]);
    await setItemRecipe(second.id, [{ componentId: shared.id, quantity: 1 }]);
    await setItemAnchor(first, shared, 1);
    await setItemAnchor(second, shared, 1);

    const counter = createPrismaCallCounter(prisma);
    const refused = buildMaterialReportCsv(counter.db, { scope: "ALL", query: { ...PERIOD } }, 1);
    await expect(refused).rejects.toBeInstanceOf(BadRequestError);
    await expect(refused).rejects.toThrow("Data terlalu besar. Persempit filter; maksimal 50.000 baris.");
    // The candidate count and the read-bound count are the only calls: no row read starts.
    expect(counter.prismaCallCount()).toBe(2);

    // Within the cap the same month exports.
    const ok = await buildMaterialReportCsv(prisma, { scope: "ALL", query: { ...PERIOD } }, 2);
    expect(ok.toString("utf8").slice(1).split("\r\n")).toHaveLength(3);
  });

  test("S18, S22 (code review r2): anchors that fail BR1 are not read, so they do not count toward the cap", async () => {
    // Two Discontinue FG items with an anchor but no counted recipe line: the anchor read (BR1) never returns them.
    const first = await createItemFg("N1");
    const second = await createItemFg("N2");
    const anchorItem = await createItemRm("n-anchor");
    await setItemAnchor(first, anchorItem, 1);
    await setItemAnchor(second, anchorItem, 1);

    // A cap of 1 passes: the count equals the rows the read takes (0), not the raw anchor rows (2).
    const csv = await buildMaterialReportCsv(prisma, { scope: "ALL", query: { ...PERIOD } }, 1);
    expect(csv.toString("utf8").slice(1).split("\r\n")).toHaveLength(2);
  });

  test("S18, S22 (code review r2): anchors and Work Orders each under the cap, but their sum over it, fail before any read", async () => {
    // Two anchored FG items (2 anchor rows) and two Discontinue Work Orders (2 rows): 1 + 1 candidate items, so only the sum is over a cap of 3.
    const first = await createItemFg("S1");
    const second = await createItemFg("S2");
    const shared = await createItemRm("sum-shared");
    const other = await createItemRm("sum-other");
    await setItemRecipe(first.id, [{ componentId: shared.id, quantity: 1 }]);
    await setItemRecipe(second.id, [{ componentId: shared.id, quantity: 1 }]);
    await setItemAnchor(first, shared, 1);
    await setItemAnchor(second, shared, 1);
    await createItemDiscontinueOrder(shared, 1);
    await createItemDiscontinueOrder(other, 1);

    const counter = createPrismaCallCounter(prisma);
    const refused = buildMaterialReportCsv(counter.db, { scope: "ALL", query: { ...PERIOD } }, 3);
    await expect(refused).rejects.toBeInstanceOf(BadRequestError);
    await expect(refused).rejects.toThrow("Data terlalu besar. Persempit filter; maksimal 50.000 baris.");
    // The candidate count and the read-bound count are the only calls: no row read starts.
    expect(counter.prismaCallCount()).toBe(2);

    // At a cap equal to the sum the same month exports.
    await expect(buildMaterialReportCsv(prisma, { scope: "ALL", query: { ...PERIOD } }, 4)).resolves.toBeInstanceOf(Buffer);
  });

  test("bd3 F1 (code review r2): a SELECTED export at the cap renders only the selected rows, even when other rows merge", async () => {
    // One FG item with 3 components (X anchored, Y also a Work Order item that merges into one row, Z): the month has 3 rows.
    const fg = await createItemFg("M1");
    const [x, y, z] = [await createItemRm("m-x"), await createItemRm("m-y"), await createItemRm("m-z")];
    await setItemRecipe(fg.id, [x, y, z].map((component) => ({ componentId: component.id, quantity: 1 })));
    await setItemAnchor(fg, x, 1);
    await createItemDiscontinueOrder(y, 1);

    // A cap of 2 and 2 selected ids: the selected count is within the cap, and the render holds exactly those 2 rows.
    const csv = await buildMaterialReportCsv(prisma, { scope: "SELECTED", selected_ids: [x.id, y.id], query: { ...PERIOD }, columns: ["sku"] }, 2);
    expect(csv.toString("utf8").slice(1).split("\r\n")).toEqual(["SKU", itemSku("m-x"), itemSku("m-y"), ""]);
  });

  test("Y2, S22: the report transaction ends before the 60 s request timeout", async () => {
    // reportCsv passes this object to prisma.$transaction. 10 s wait + 45 s run = 55 s, below the 60 s Hono timeout.
    expect(MATERIAL_REPORT_TX_OPTIONS.timeout).toBe(REPORT_TX_TIMEOUT_MS);
    expect(MATERIAL_REPORT_TX_OPTIONS.maxWait).toBe(REPORT_TX_MAX_WAIT_MS);
    expect(MATERIAL_REPORT_TX_OPTIONS.maxWait + MATERIAL_REPORT_TX_OPTIONS.timeout).toBe(55_000);
    expect(MATERIAL_REPORT_TX_OPTIONS.isolationLevel).toBe("RepeatableRead");
  });

  test("AB4, S18 on real rows: ALL over 50,000 is 400 before any row read; SELECTED 50,000 succeeds", async () => {
    const selected = await seedOverCap();
    expect(selected).toHaveLength(CAP);

    // The Prisma call count shows the count is the only call: no row read starts.
    const over = createPrismaCallCounter(prisma);
    const refused = buildMaterialReportCsv(over.db, { scope: "ALL", query: { ...PERIOD } });
    await expect(refused).rejects.toBeInstanceOf(BadRequestError);
    await expect(refused).rejects.toThrow("Data terlalu besar. Persempit filter; maksimal 50.000 baris.");
    expect(over.prismaCallCount()).toBe(1);

    const csv = (await reportCsv({ scope: "SELECTED", selected_ids: selected, query: { ...PERIOD }, columns: ["sku"] })).toString("utf8");
    const lines = csv.slice(1).split("\r\n");
    expect(lines).toHaveLength(CAP + 2);
    expect(lines[1]).toBe("FDISC-CAPRM-00000");
    expect(lines[CAP]).toBe("FDISC-CAPRM-49999");
  }, 180_000);
});
