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
  await prisma.rawMaterial.update({ where: { id: s.id }, data: { name: "=SUM(1,2)" } });
  await setRecipe(fg.id, [{ rm_id: a.id, quantity: 1 }, { rm_id: s.id, quantity: 2 }]);
  await setAnchor(fg.id, a.id, 10);
  await prisma.rMWorkOrder.create({ data: { rm_id: s.id, ...PERIOD, quantity: 20, status: "APPROVED", source: "DISCONTINUE", created_by: ACTOR } });
  return { a, s };
}

const CAP = 50_000;

/**
 * One anchored FG with CAP + 1 counted recipe RMs: CAP + 1 real material rows, each with need 1.
 * Rows go in with one set INSERT per table (generate_series).
 * @returns the slugs of the CAP non-anchor RMs.
 */
async function seedOverCap(): Promise<string[]> {
  const fg = await createFg("CAP");
  const anchor = await createRm("cap-anchor");
  await setRecipe(fg.id, [{ rm_id: anchor.id, quantity: 1 }]);
  await setAnchor(fg.id, anchor.id, 1);
  // Two set statements instead of 100 batched ORM calls (49 s to 110 s of the 180 s limit under load).
  // The rows are the same: CAP counted RMs with a recipe line each; the AFTER INSERT trigger still runs per row.
  await prisma.$executeRaw`
    INSERT INTO raw_materials (id, slug, barcode, name, unit_id, updated_by, updated_at)
    SELECT gen_random_uuid()::text, 'fdisc-rm-cap-' || lpad(n::text, 5, '0'), 'FDISC-cap-' || lpad(n::text, 5, '0'),
           'FDISC RM cap-' || lpad(n::text, 5, '0'), ${anchor.unit_id}, ${ACTOR}, now()
    FROM generate_series(0, ${CAP - 1}) AS n`;
  // BR2: the recipe seed below reads these rows with a regex filter. Without statistics the plan of
  // that read is chosen from an empty table and the seed takes about 30 s instead of about 1 s.
  // Analyze the table right after it is seeded, before the next statement reads it.
  await prisma.$executeRaw`ANALYZE raw_materials`;
  await prisma.$executeRaw`
    INSERT INTO fg_recipe_items (fg_id, rm_id, quantity, updated_at)
    SELECT ${fg.id}, rm.id, 1, now() FROM raw_materials rm WHERE rm.barcode ~ '^FDISC-cap-[0-9]{5}$'`;
  await prisma.$executeRaw`ANALYZE fg_recipe_items`;
  return Array.from({ length: CAP }, (_, n) => `fdisc-rm-cap-${String(n).padStart(5, "0")}`);
}

describe("BR12 material CSV", () => {
  test("ALL: BOM, CRLF, default columns, formula escaping, and raw tokens", async () => {
    const { a, s } = await seed();

    const csv = (await reportCsv({ scope: "ALL", query: { ...PERIOD } })).toString("utf8");

    expect(csv.startsWith("﻿")).toBe(true);
    const lines = csv.slice(1).split("\r\n");
    expect(lines[0]).toBe("Kode RM,Nama RM,Satuan,Stok,Di QC,Open PO,Total Kebutuhan,Rekomendasi,Status Work Order,Kuantitas Work Order,Catatan");
    expect(lines[1]).toBe(`${a.barcode},${a.name},KG,0,0,0,10,10,,,`);
    expect(lines[2]).toBe(`${s.barcode},"'=SUM(1,2)",KG,0,0,0,20,20,APPROVED,20,`);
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
    expect(lines[1]).toBe("FDISC-cap-00000");
    expect(lines[CAP]).toBe("FDISC-cap-49999");
  }, 180_000);
});
