import { beforeAll, beforeEach, afterEach, describe, expect, test } from "bun:test";
import app from "../../app.js";
import prisma from "../../config/prisma.js";
import { encryptAccess } from "../../lib/paseto.js";
import { TEST_STAFF_ID } from "../setup.js";
import { z } from "zod";
import { parse } from "csv-parse/sync";
import { FGImportRowSchema, FG_IMPORT_HEADERS } from "@erp/shared/inventory/fg/import/import.schema";
import { RMImportRowSchema, RM_IMPORT_HEADERS } from "@erp/shared/inventory/rm/import/import.schema";
import { SupplierImportRowSchema, SUPPLIER_IMPORT_HEADERS } from "@erp/shared/suppliers/import/import.schema";
import { ResponseTableReportSchema } from "@erp/shared/report/report.schema";

const reportEnvelope = z.object({ data: ResponseTableReportSchema });
const PREFIX = "wave-a-report-";
const RATE_FIXTURE_ID = "5cff0c79-a10b-4271-b148-11da927488fe";
const scopes = [
  { path: "inventory/fg", perm: "inventory:fg:read", kind: "fg" },
  { path: "inventory/rm", perm: "inventory:rm:read", kind: "rm" },
  { path: "suppliers", perm: "supplier:read", kind: "supplier" },
  { path: "suppliers/fragrance", perm: "supplier:fragrance:read", kind: "fragrance" },
] as const;
const tokens = new Map<string, string>();
let deniedToken = "";
const headers = (token: string) => ({ Authorization: `Bearer ${token}`, "content-type": "application/json" });
beforeAll(async () => {
  for (const scope of scopes) tokens.set(scope.kind, await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: [scope.perm], is_system: false, email: "report@test.local" }));
  deniedToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: [], is_system: false, email: "report@test.local" });
});
async function cleanup() {
  await prisma.exchangeRateHistory.deleteMany({ where: { id: RATE_FIXTURE_ID } });
  await prisma.finishGood.deleteMany({ where: { slug: { startsWith: PREFIX } } });
  await prisma.rawMaterial.deleteMany({ where: { slug: { startsWith: PREFIX } } });
  await prisma.supplier.deleteMany({ where: { slug: { startsWith: PREFIX } } });
  await prisma.unit.deleteMany({ where: { slug: { startsWith: PREFIX } } });
  await prisma.rawMatCategories.deleteMany({ where: { slug: { startsWith: PREFIX } } });
  await prisma.loggingActivity.deleteMany({ where: { email: "report@test.local", description: { startsWith: "Report " } } });
}
beforeEach(async () => {
  await cleanup();
  await prisma.exchangeRateHistory.create({ data: { id: RATE_FIXTURE_ID, usd_sell: 16_000, cny_sell: 2200, eur_sell: 17_500, jpy_sell: 110, fetched_at: new Date() } });
  const size = await prisma.finishGoodSize.upsert({ where: { size: 60 }, create: { size: 60 }, update: {} });
  const category = await prisma.rawMatCategories.upsert({ where: { slug: PREFIX }, create: { slug: PREFIX, name: "Report Category" }, update: {} });
  const unit = await prisma.unit.upsert({ where: { slug: PREFIX }, create: { slug: PREFIX, name: "Report Unit" }, update: {} });
  for (let i = 0; i < 6; i++) {
    const slug = `${PREFIX}${i}`;
    const name = i === 5 ? "decoy" : `${PREFIX}match`;
    const updated_at = new Date("2026-01-01T00:00:00Z");
    await prisma.finishGood.create({ data: { slug, code: slug, name, updated_at, size_id: size.id, unit_id: unit.id } });
    await prisma.rawMaterial.create({ data: { slug, barcode: slug, name, updated_at, raw_mat_categories_id: category.id, unit_id: unit.id } });
    await prisma.supplier.create({ data: { slug, code: `WVR${i}`, name, updated_at } });
    await prisma.supplier.create({ data: { slug: `${slug}-frag`, code: `WVF${i}`, name, is_fragrance: true, updated_at } });
  }
});
afterEach(cleanup);
describe("master table POST reports", () => {
  for (const scope of scopes) {
    const request = (format: "csv" | "print", body: object, token = tokens.get(scope.kind) ?? "") => app.request(`/api/app/${scope.path}/report/${format}`, { method: "POST", headers: headers(token), body: JSON.stringify(body) });
    test(`${scope.kind}: ALL uses complete filter, selected uses query order, stale fails atomically`, async () => {
      const query = { search: `${PREFIX}match`, sortBy: "name", sortOrder: "asc" };
      const all = await request("print", { scope: "ALL", query });
      expect(all.status).toBe(200);
      const report = reportEnvelope.parse(await all.json()).data;
      expect(report.total).toBe(5);
      const selected_ids = [4, 2, 0, 3, 1].map((i) => `${PREFIX}${i}${scope.kind === "fragrance" ? "-frag" : ""}`);
      const selected = await request("print", { scope: "SELECTED", query, selected_ids });
      expect(selected.status).toBe(200);
      expect(reportEnvelope.parse(await selected.json()).data).toEqual(report);
      expect((await request("print", { scope: "SELECTED", query, selected_ids: [...selected_ids, "missing"] })).status).toBe(409);
      expect((await request("print", { scope: "SELECTED", query, selected_ids: [`${PREFIX}5${scope.kind === "fragrance" ? "-frag" : ""}`] })).status).toBe(409);
    });
    test(`${scope.kind}: scope filters, trash predicate, display projection and metadata logging`, async () => {
      const slug = `${PREFIX}4${scope.kind === "fragrance" ? "-frag" : ""}`;
      let filter: Record<string, string | boolean>;
      switch (scope.kind) {
        case "fg": await prisma.finishGood.update({ where: { slug }, data: { is_others: true, deleted_at: new Date() } }); filter = { is_others: true }; break;
        case "rm": await prisma.rawMaterial.update({ where: { slug }, data: { is_others: true, deleted_at: new Date() } }); filter = { is_others: true }; break;
        case "supplier": case "fragrance": await prisma.supplier.update({ where: { slug }, data: { source: "IMPORT", deleted_at: new Date() } }); filter = { source: "IMPORT" }; break;
      }
      const query = { search: `${PREFIX}match`, trash: true, ...filter };
      const filtered = await request("print", { scope: "ALL", query, columns: ["name"] });
      expect(filtered.status).toBe(200);
      const report = reportEnvelope.parse(await filtered.json()).data;
      expect(report.total).toBe(1);
      expect(Object.keys(report.rows[0] ?? {})).toEqual(["name"]);
      const selected = await request("print", { scope: "SELECTED", query, selected_ids: [slug], columns: ["name"] });
      expect(selected.status).toBe(200);
      expect(reportEnvelope.parse(await selected.json()).data).toEqual(report);
      expect((await request("print", { scope: "SELECTED", query: { search: PREFIX }, selected_ids: [slug] })).status).toBe(409);
      const logs = await prisma.loggingActivity.findMany({ where: { email: "report@test.local", description: { startsWith: `Report ${scope.kind}:` } } });
      expect(logs.length).toBe(2);
      for (const log of logs) {
        expect(log.description).toContain("scope=");
        expect(log.description).not.toContain(slug);
        expect(log.description).not.toContain(PREFIX);
        expect(log.description).not.toContain("selected_ids");
      }

    });
    // BR13 (S8): the old FG master report has no forecast fields. A forecast column is not a column of this report at all.
    if (scope.kind === "fg") test("fg: a forecast column is refused for every token (BR13)", async () => {
      const forecastToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: [scope.perm, "inventory:fg-forecast:read"], is_system: false, email: "report@test.local" });
      for (const token of [undefined, forecastToken]) {
        for (const column of ["safety", "distribution", "zValue", "leadTime"]) {
          expect((await request("print", { scope: "ALL", query: { search: `${PREFIX}match` }, columns: [column, "name"] }, token)).status).toBe(422);
        }
      }
    });
    if (scope.kind === "rm") test(`${scope.kind}: requested forecast fields honor separate read permission`, async () => {
      const field = "zValue";
      const base = { scope: "ALL", query: { search: `${PREFIX}match` }, columns: [field, "name"] };
      const restricted = await request("print", base);
      expect(restricted.status).toBe(200);
      const publicReport = reportEnvelope.parse(await restricted.json()).data;
      expect(publicReport.columns.map((column) => column.key)).toEqual(["name"]);
      for (const row of publicReport.rows) expect(Object.keys(row)).toEqual(["name"]);
      expect((await request("print", { ...base, columns: [field] })).status).toBe(400);
      const forecastToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: [scope.perm, `inventory:${scope.kind}-forecast:read`], is_system: false, email: "report@test.local" });
      const authorized = await request("print", base, forecastToken);
      expect(authorized.status).toBe(200);
      expect(reportEnvelope.parse(await authorized.json()).data.columns.map((column) => column.key)).toEqual([field, "name"]);
      const restrictedCsv = await request("csv", base);
      expect(restrictedCsv.status).toBe(200);
      const records: Array<Record<string, string>> = parse(new Uint8Array(await restrictedCsv.arrayBuffer()), { bom: true, columns: true, skip_empty_lines: true });
      expect(Object.keys(records[0] ?? {})).toEqual(["MATERIAL NAME"]);
    });
    test(`${scope.kind}: read permission, strict body, body cap and CSV framing`, async () => {
      expect((await request("print", { scope: "ALL" }, deniedToken)).status).toBe(403);
      const unauth = await app.request(`/api/app/${scope.path}/report/print`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ scope: "ALL" }) });
      expect(unauth.status).toBe(401);
      expect((await request("print", { scope: "ALL", query: { page: 1 } })).status).toBe(422);
      expect((await request("print", { scope: "ALL", extra: "x".repeat(16 * 1024 * 1024) })).status).toBe(413);
      const csv = await request("csv", { scope: "ALL", query: { search: PREFIX } });
      expect(csv.status).toBe(200);
      expect(csv.headers.get("content-type")).toContain("text/csv");
      expect(csv.headers.get("content-disposition")).toContain("attachment");
      const bytes = new Uint8Array(await csv.arrayBuffer());
      expect([...bytes.slice(0, 3)]).toEqual([239, 187, 191]);
      expect(new TextDecoder().decode(bytes)).toContain("\r\n");
      const records: Array<Record<string, string>> = parse(bytes, { bom: true, columns: true, skip_empty_lines: true });
      const schema = scope.kind === "fg" ? FGImportRowSchema : scope.kind === "rm" ? RMImportRowSchema : SupplierImportRowSchema;
      const importHeaders = scope.kind === "fg" ? FG_IMPORT_HEADERS : scope.kind === "rm" ? RM_IMPORT_HEADERS : SUPPLIER_IMPORT_HEADERS;
      for (const record of records) expect(schema.safeParse(record).success).toBe(true);
      // The RM forecast column is explicitly gated (the old FG master has none, BR13); every other canonical import header remains present.
      const forecastHeaders = scope.kind === "rm" ? ["Z_VALUE"] : [];
      for (const header of Object.values(importHeaders).filter((header) => !forecastHeaders.includes(header))) expect(Object.keys(records[0] ?? {})).toContain(header);
    });
  }
});
