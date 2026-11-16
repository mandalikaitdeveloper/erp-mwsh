import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { BadRequestError } from "../../../lib/errors.js";
import { buildMaterialReportCsv, reportCsv } from "../../../modules/application/forecast/discontinue/material/material.service.js";
import { ACTOR, PERIOD, cleanupDiscontinue, createFg, createPrismaCallCounter, createRm, setAnchor, setRecipe } from "./discontinue.fixtures.js";

beforeEach(cleanupDiscontinue);
afterEach(cleanupDiscontinue);

/** FG with anchor A (1) and S (2): anchor 10 → A 10, S 20. S has a formula-like name. */
async function seed() {
  const fg = await createFg("R1");
  const a = await createRm("ra");
  const s = await createRm("rs");
  await prisma.item.update({ where: { id: s.id }, data: { name: "=SUM(1,2)" } });
  await setRecipe(fg.id, [{ rm_id: a.id, quantity: 1 }, { rm_id: s.id, quantity: 2 }]);
  await setAnchor(fg.id, a.id, 10);
  await prisma.rMWorkOrder.create({ data: { rm_id: s.id, ...PERIOD, quantity: 20, status: "APPROVED", source: "DISCONTINUE", created_by: ACTOR } });
  return { a, s };
}

const CAP = 50_000;

/**
 * One anchored FG with CAP + 1 counted recipe RMs: CAP + 1 real material rows, each with need 1.
 * Rows go in batches of BATCH (createMany), as `test/reports/master-reports.service.test.ts` does.
 * @returns the slugs of the CAP non-anchor RMs.
 */
async function seedOverCap(): Promise<string[]> {
  const fg = await createFg("CAP");
  const anchor = await createRm("cap-anchor");
  await setRecipe(fg.id, [{ rm_id: anchor.id, quantity: 1 }]);
  await setAnchor(fg.id, anchor.id, 1);
  // Set-based insert: 50,000 batched Prisma writes took 30 s and timed out under load (D09).
  await prisma.$executeRaw`
    INSERT INTO items(id, slug, sku, name, unit_id, updated_by, created_at, updated_at)
    SELECT 'fdisc-cap-' || n, 'fdisc-rm-cap-' || LPAD(n::text, 5, '0'), 'FDISC-RM-cap-' || LPAD(n::text, 5, '0'),
           'FDISC RM cap-' || LPAD(n::text, 5, '0'), ${anchor.unit_id}, ${ACTOR}, NOW(), NOW()
    FROM generate_series(0, ${CAP - 1}) AS n`;
  await prisma.$executeRaw`
    INSERT INTO raw_material_details(item_id, created_at, updated_at)
    SELECT id, NOW(), NOW() FROM items WHERE id LIKE 'fdisc-cap-%'`;
  await prisma.$executeRaw`
    INSERT INTO fg_recipe_items(fg_id, rm_id, quantity, created_at, updated_at)
    SELECT ${fg.id}, id, 1, NOW(), NOW() FROM items WHERE id LIKE 'fdisc-cap-%'`;
  const slugs = Array.from({ length: CAP }, (_, n) => `fdisc-rm-cap-${String(n).padStart(5, "0")}`);
  return slugs;
}

describe("BR12 material CSV", () => {
  test("ALL: BOM, CRLF, default columns, formula escaping, and raw tokens", async () => {
    const { a, s } = await seed();

    const csv = (await reportCsv({ scope: "ALL", query: { ...PERIOD } })).toString("utf8");

    expect(csv.startsWith("﻿")).toBe(true);
    const lines = csv.slice(1).split("\r\n");
    expect(lines[0]).toBe("Kode RM,Nama RM,Satuan,Stok,Open PO,Total Kebutuhan,Rekomendasi,Status Work Order,Kuantitas Work Order,Catatan");
    expect(lines[1]).toBe(`${a.barcode},${a.name},KG,0,0,10,10,,,`);
    expect(lines[2]).toBe(`${s.barcode},"'=SUM(1,2)",KG,0,0,20,20,APPROVED,20,`);
    expect(lines[3]).toBe("");
  });

  test("rm-notes AC9, AB6: the Catatan column carries the note of the view's month, formula-guarded", async () => {
    const { s } = await seed();
    await prisma.rmPlanningNote.create({ data: { rm_id: s.id, ...PERIOD, note: "@cmd, cek", created_by: ACTOR, updated_by: ACTOR } });

    const csv = (await reportCsv({ scope: "SELECTED", selected_ids: [s.slug], query: { ...PERIOD }, columns: ["rm_code", "note"] })).toString("utf8");

    expect(csv.slice(1).split("\r\n")).toEqual(["Kode RM,Catatan", `${s.barcode},"'@cmd, cek"`, ""]);
  });

  test("SELECTED keeps the chosen rows and columns in the request order of columns", async () => {
    const { s } = await seed();

    const csv = (await reportCsv({ scope: "SELECTED", selected_ids: [s.slug], query: { ...PERIOD }, columns: ["recommendation", "rm_code"] })).toString("utf8");

    expect(csv.slice(1).split("\r\n")).toEqual(["Rekomendasi,Kode RM", `20,${s.barcode}`, ""]);
  });

  test("SELECTED with an RM that is no longer a material row is 409", async () => {
    await seed();
    const stranger = await createRm("stranger");

    await expect(reportCsv({ scope: "SELECTED", selected_ids: [stranger.slug], query: { ...PERIOD } }))
      .rejects.toMatchObject({ statusCode: 409, message: "Pilihan data berubah. Refresh dan pilih ulang." });
  });

  test("S18 on real rows: ALL over 50,000 is 400 before any row read; SELECTED 50,000 succeeds", async () => {
    const selected = await seedOverCap();
   
    // The Prisma call count shows the count is the only call: no row read starts.
    const over = createPrismaCallCounter(prisma);
    const refused = buildMaterialReportCsv(over.db, { scope: "ALL", query: { ...PERIOD } });
    await expect(refused).rejects.toBeInstanceOf(BadRequestError);
    await expect(refused).rejects.toThrow("Data terlalu besar. Persempit filter; maksimal 50.000 baris.");
    expect(over.prismaCallCount()).toBe(1);

    const csv = (await reportCsv({ scope: "SELECTED", selected_ids: selected, query: { ...PERIOD }, columns: ["rm_code"] })).toString("utf8");
    const lines = csv.slice(1).split("\r\n");
    expect(lines).toHaveLength(CAP + 2);
    expect(lines[1]).toBe("FDISC-RM-cap-00000");
    expect(lines[CAP]).toBe("FDISC-RM-cap-49999");
  }, 180_000);
});
