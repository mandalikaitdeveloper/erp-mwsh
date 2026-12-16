import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { BadRequestError } from "../../../lib/errors.js";
import { RequestDiscontinueMaterialReportSchema } from "@erp/shared/forecast/discontinue/discontinue.schema";
import { buildMaterialReportCsv, reportCsv } from "../../../modules/application/forecast/discontinue/material/material.service.js";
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
    expect(lines[0]).toBe("SKU,Nama,Satuan,Stok,Open PO,Total Kebutuhan,Rekomendasi,Status Work Order,Kuantitas Work Order,Catatan");
    expect(lines[0]).not.toContain("Di QC");
    expect(lines[0]).not.toContain("Kode RM");
    expect(lines[1]).toBe(`${a.sku},${a.name},${UOM},0,0,10,10,,,`);
    expect(lines[2]).toBe(`${s.sku},"'=SUM(1,2)",${UOM},0,0,20,20,APPROVED,20,`);
    expect(lines[3]).toBe("");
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
