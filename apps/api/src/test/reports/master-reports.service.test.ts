import { beforeEach, afterEach, describe, expect, test } from "bun:test";
import prisma from "../../config/prisma.js";
import * as supplier from "../../modules/application/suppliers/supplier.service.js";
import * as fragrance from "../../modules/application/suppliers/fragrance/fragrance.service.js";
import * as fg from "../../modules/application/inventory/fg/fg.service.js";
import * as rm from "../../modules/application/inventory/rm/rm.service.js";
const PREFIX = "wave-a-svc-";
async function cleanup() {
  await prisma.supplier.deleteMany({ where: { slug: { startsWith: PREFIX } } });
  await prisma.finishGood.deleteMany({ where: { slug: { startsWith: PREFIX } } });
  await prisma.rawMaterial.deleteMany({ where: { slug: { startsWith: PREFIX } } });
}
beforeEach(cleanup);
afterEach(cleanup);
describe("master report service boundaries", () => {
  test("supplier and fragrance selection cannot cross domain boundaries", async () => {
    await prisma.supplier.create({ data: { slug: `${PREFIX}general`, code: "WVGENERAL", name: "Wave general" } });
    await prisma.supplier.create({ data: { slug: `${PREFIX}fragrance`, code: "WVFRAGRANCE", name: "Wave fragrance", is_fragrance: true } });
    await expect(supplier.reportRows({ scope: "SELECTED", selected_ids: [`${PREFIX}fragrance`] })).rejects.toThrow("Refresh");
    await expect(fragrance.reportRows({ scope: "SELECTED", selected_ids: [`${PREFIX}general`] })).rejects.toThrow("Refresh");
  });
  test("forecast-only projections fail after permission stripping", async () => {
    await expect(fg.reportRows({ scope: "ALL", columns: ["distribution", "safety"] }, { includeForecast: false })).rejects.toThrow();
    await expect(rm.reportRows({ scope: "ALL", columns: ["zValue"] }, { USD: 1, CNY: 1, EUR: 1, JPY: 1 }, { includeForecast: false })).rejects.toThrow();
  });
  test("large selected set stays below PostgreSQL bind limits and fails generically", async () => {
    const selected_ids = Array.from({ length: 50_000 }, (_, i) => `${PREFIX}${i}`);
    await expect(supplier.reportRows({ scope: "SELECTED", selected_ids })).rejects.toThrow("Refresh");
  });
  test("preflights final emitted rows: ALL over cap rejects, SELECTED 50k succeeds", async () => {
    for (let start = 0; start < 50_001; start += 1000) {
      await prisma.supplier.createMany({ data: Array.from({ length: Math.min(1000, 50_001 - start) }, (_, offset) => ({
        slug: `${PREFIX}${String(start + offset).padStart(5, "0")}`,
        code: `WV${start + offset}`,
        name: `${PREFIX}boundary`,
      })) });
    }
    // BR2: the report plans the 50,001 seeded rows right after this loop; without statistics the
    // planner sees an empty table and picks a slow plan. ANALYZE before the test measures.
    await prisma.$executeRaw`ANALYZE suppliers`;
    await expect(supplier.reportRows({ scope: "ALL", query: { search: `${PREFIX}boundary` } })).rejects.toThrow("50.000");
    const selected_ids = Array.from({ length: 50_000 }, (_, i) => `${PREFIX}${String(49_999 - i).padStart(5, "0")}`);
    const report = await supplier.reportRows({ scope: "SELECTED", query: { search: `${PREFIX}boundary`, sortBy: "name", sortOrder: "asc" }, selected_ids, columns: ["slug"] });
    expect(report.total).toBe(50_000);
    expect(report.rows[0]?.slug).toBe(`${PREFIX}00000`);
    expect(report.rows[49_999]?.slug).toBe(`${PREFIX}49999`);
  }, 120_000);
});
