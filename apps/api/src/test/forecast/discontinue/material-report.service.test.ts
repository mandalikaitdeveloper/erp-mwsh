import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { BadRequestError } from "../../../lib/errors.js";
import { buildMaterialReportCsv, reportCsv } from "../../../modules/application/forecast/discontinue/material/material.service.js";
import { ACTOR, PERIOD, cleanupDiscontinue, createFg, createRm, setAnchor, setRecipe } from "./discontinue.fixtures.js";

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

/** Prisma with `rawMaterial.count` fixed to `count`; counts the anchor reads that start the row load. */
const withCandidateCount = (count: number) => {
  let anchorReads = 0;
  const rawMaterial = new Proxy(prisma.rawMaterial, { get: (target, property) => property === "count" ? async () => count : Reflect.get(target, property) });
  const discontinueAnchor = new Proxy(prisma.discontinueAnchor, {
    get: (target, property) => {
      const value: unknown = Reflect.get(target, property);
      if (property !== "findMany" || typeof value !== "function") return value;
      return (...args: unknown[]) => { anchorReads += 1; return Reflect.apply(value, target, args); };
    },
  });
  const db = new Proxy(prisma, {
    get: (target, property) => property === "rawMaterial" ? rawMaterial : property === "discontinueAnchor" ? discontinueAnchor : Reflect.get(target, property),
  });
  return { db, anchorReads: () => anchorReads };
};

describe("BR12 material CSV", () => {
  test("ALL: BOM, CRLF, default columns, formula escaping, and raw tokens", async () => {
    const { a, s } = await seed();

    const csv = (await reportCsv({ scope: "ALL", query: { ...PERIOD } })).toString("utf8");

    expect(csv.startsWith("﻿")).toBe(true);
    const lines = csv.slice(1).split("\r\n");
    expect(lines[0]).toBe("Kode RM,Nama RM,Satuan,Stok,Open PO,Total Kebutuhan,Rekomendasi,Status Work Order,Kuantitas Work Order");
    expect(lines[1]).toBe(`${a.barcode},${a.name},KG,0,0,10,10,,`);
    expect(lines[2]).toBe(`${s.barcode},"'=SUM(1,2)",KG,0,0,20,20,APPROVED,20`);
    expect(lines[3]).toBe("");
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

  test("S18: counts before any row read; over 50,000 is 400 without a row read", async () => {
    await seed();
    const atBound = withCandidateCount(50_000);
    await expect(buildMaterialReportCsv(atBound.db, { scope: "ALL", query: { ...PERIOD } })).resolves.toBeInstanceOf(Buffer);

    const over = withCandidateCount(50_001);
    const refused = buildMaterialReportCsv(over.db, { scope: "ALL", query: { ...PERIOD } });

    await expect(refused).rejects.toBeInstanceOf(BadRequestError);
    await expect(refused).rejects.toThrow("Data terlalu besar. Persempit filter; maksimal 50.000 baris.");
    expect(atBound.anchorReads()).toBe(1);
    expect(over.anchorReads()).toBe(0);
  });
});
