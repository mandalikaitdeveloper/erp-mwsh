import { parse } from "csv-parse/sync";
import { z } from "zod";
import { RMIssuanceImportRowSchema } from "@erp/shared/inventory/issuance/rm/import/import.schema";
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../config/prisma.js";
import * as fgIssuance from "../../modules/application/inventory/issuance/fg/issuance.service.js";
import * as rmIssuance from "../../modules/application/inventory/issuance/rm/issuance.service.js";
const PREFIX = "REPORT-B-";
const ACTOR = "reports-b@test.local";
async function cleanup() {
    await prisma.fGIssuance.deleteMany({ where: { fg: { slug: { startsWith: PREFIX } } } });
    await prisma.rMIssuance.deleteMany({ where: { rm: { slug: { startsWith: PREFIX } } } });
    await prisma.finishGood.deleteMany({ where: { slug: { startsWith: PREFIX } } });
    await prisma.rawMaterial.deleteMany({ where: { slug: { startsWith: PREFIX } } });
    await prisma.issuanceChannel.deleteMany({ where: { code: { startsWith: PREFIX } } });
}
beforeEach(cleanup);
afterEach(cleanup);
async function seed() {
    const channel = await prisma.issuanceChannel.create({ data: { code: `${PREFIX}CH`, name: "Reports channel", created_by: ACTOR, updated_by: ACTOR } });
    const fg = Array.from({ length: 200 }, (_, i) => ({ slug: `${PREFIX}FG-${String(i).padStart(3, "0")}`, code: `${PREFIX}FG-${String(i).padStart(3, "0")}`, name: `${PREFIX}FG-${String(i).padStart(3, "0")}`, status: "ACTIVE" as const, updated_by: ACTOR }));
    const rm = Array.from({ length: 200 }, (_, i) => ({ slug: `${PREFIX}RM-${String(i).padStart(3, "0")}`, barcode: `${PREFIX}RM-${String(i).padStart(3, "0")}`, name: `${PREFIX}RM-${String(i).padStart(3, "0")}`, is_others: true, updated_by: ACTOR }));
    await prisma.finishGood.createMany({ data: [...fg, { slug: `${PREFIX}DECOY-FG`, code: `${PREFIX}DECOY-FG`, name: "Unmatched FG decoy", status: "ACTIVE", updated_by: ACTOR }] });
    await prisma.rawMaterial.createMany({ data: [...rm, { slug: `${PREFIX}DECOY-RM`, barcode: `${PREFIX}DECOY-RM`, name: "Unmatched RM decoy", is_others: true, updated_by: ACTOR }] });
    const fgs = await prisma.finishGood.findMany({ where: { slug: { startsWith: PREFIX } } });
    const rms = await prisma.rawMaterial.findMany({ where: { slug: { startsWith: PREFIX } } });
    await prisma.fGIssuance.createMany({ data: fgs.map(f => ({ fg_id: f.id, channel_id: channel.id, year: 2026, month: 1, qty: 3, created_by: ACTOR, updated_by: ACTOR })) });
    await prisma.rMIssuance.createMany({ data: rms.map(r => ({ rm_id: r.id, channel_id: channel.id, year: 2026, month: 1, qty: 4, created_by: ACTOR, updated_by: ACTOR })) });
    return { fg, rm, channel };
}
describe("issuance reports", () => {
    test("ALL reads full 200-product filtered sets for all four issuance datasets", async () => {
        await seed();
        expect((await fgIssuance.report({ scope: "ALL", query: { search: `${PREFIX}FG`, start_year: 2026, start_month: 1, end_year: 2026, end_month: 1 } })).total).toBe(200);
        expect((await rmIssuance.report({ scope: "ALL", query: { search: `${PREFIX}RM`, start_year: 2026, start_month: 1, end_year: 2026, end_month: 1 } })).total).toBe(200);
        expect((await fgIssuance.reportRekap({ scope: "ALL", query: { search: `${PREFIX}FG`, year: 2026, month: 1 } })).total).toBe(200);
        expect((await rmIssuance.reportRekap({ scope: "ALL", query: { search: `${PREFIX}RM`, year: 2026, month: 1 } })).total).toBe(200);
    });
    test("SELECTED preserves query ordering and rejects stale or excluded IDs", async () => {
        const { fg } = await seed();
        const selected_ids = [fg[4]!.slug, fg[0]!.slug, fg[3]!.slug, fg[1]!.slug, fg[2]!.slug];
        const report = await fgIssuance.report({ scope: "SELECTED", selected_ids, query: { search: `${PREFIX}FG`, sortBy: "fg_code", sortOrder: "asc", start_year: 2026, start_month: 1, end_year: 2026, end_month: 1 }, columns: ["fg_name", "fg_code"] });
        expect(report.rows.map(row => row.fg_code)).toEqual(fg.slice(0, 5).map(f => f.code));
        expect(report.columns.map(column => column.key)).toEqual(["fg_name", "fg_code"]);
        await expect(fgIssuance.report({ scope: "SELECTED", selected_ids: ["missing"] })).rejects.toThrow("Refresh");
        await expect(fgIssuance.report({ scope: "SELECTED", selected_ids, query: { start_year: 2026, end_year: 2026, start_month: 2, end_month: 2 } })).rejects.toThrow("Refresh");
    });
    test("dynamic issuance periods/channels carry scoped quantities", async () => {
        const { fg, channel } = await seed();
        const product = await prisma.finishGood.findUniqueOrThrow({ where: { slug: fg[0]!.slug } });
        const issuance = await fgIssuance.report({ scope: "SELECTED", selected_ids: [product.slug], query: { start_year: 2025, start_month: 12, end_year: 2026, end_month: 1, channel_code: channel.code }, columns: ["period_2025_12", "period_2026_1", `channel_${channel.code}`, "total_qty"] });
        expect(issuance.periods).toEqual([{ year: 2025, month: 12 }, { year: 2026, month: 1 }]);
        expect(issuance.rows[0]).toEqual({ period_2025_12: null, period_2026_1: 3, [`channel_${channel.code}`]: 3, total_qty: 3 });
    });
    test("rekap retains inactive catalog channels with zero scoped quantities", async () => {
        const { fg, rm } = await seed();
        const empty = await prisma.issuanceChannel.create({ data: { code: `${PREFIX}EMPTY`, name: "Empty scoped channel", is_active: false, created_by: ACTOR, updated_by: ACTOR } });
        const columns: Array<`channel_${string}` | "total_qty"> = [`channel_${empty.code}`, "total_qty"];
        const fgReport = await fgIssuance.reportRekap({ scope: "SELECTED", selected_ids: [fg[0]!.slug], query: { year: 2026, month: 1 }, columns });
        const rmReport = await rmIssuance.reportRekap({ scope: "SELECTED", selected_ids: [rm[0]!.slug], query: { year: 2026, month: 1 }, columns });
        expect(fgReport.channels).toContainEqual({ code: empty.code, name: empty.name });
        expect(fgReport.rows[0]).toEqual({ [`channel_${empty.code}`]: 0, total_qty: 3 });
        expect(rmReport.rows[0]).toEqual({ [`channel_${empty.code}`]: 0, total_qty: 4 });
    });
    test("50k stale selected issuance IDs use bounded binds and generic conflict", async () => {
        const selected_ids = Array.from({ length: 50_000 }, (_, i) => `missing-${i}`);
        await expect(fgIssuance.report({ scope: "SELECTED", selected_ids })).rejects.toThrow("Refresh");
        await expect(rmIssuance.report({ scope: "SELECTED", selected_ids })).rejects.toThrow("Refresh");
    });
    test("normal report CSV ALL and SELECTED retain canonical import headers and scoped totals", async () => {
        const { fg, rm, channel } = await seed();
        const query = { start_year: 2026, start_month: 1, end_year: 2026, end_month: 1 };
        const fgAll = await fgIssuance.reportCsv({ scope: "ALL", query: { ...query, search: `${PREFIX}FG` } });
        const rmAll = await rmIssuance.reportCsv({ scope: "ALL", query: { ...query, search: `${PREFIX}RM` } });
        const fgSelected = await fgIssuance.reportCsv({ scope: "SELECTED", selected_ids: fg.slice(0, 5).map(row => row.slug), query });
        const rmSelected = await rmIssuance.reportCsv({ scope: "SELECTED", selected_ids: rm.slice(0, 5).map(row => row.slug), query });
        for (const [buffer, length] of [[fgAll, 200], [fgSelected, 5]] as const) {
            expect(buffer.toString().startsWith(`\uFEFFSKU,${channel.code}\r\n`)).toBe(true);
            const rows = z.array(z.record(z.string(), z.string())).parse(parse(buffer.toString(), { columns: true, bom: true, skip_empty_lines: true }));
            expect(rows).toHaveLength(length);
            expect(rows.every(row => row[channel.code] === "3")).toBe(true);
            expect(rows.map(row => row.SKU)).toEqual(fg.slice(0, length).map(row => row.code));
        }
        for (const [buffer, length] of [[rmAll, 200], [rmSelected, 5]] as const) {
            expect(buffer.toString().startsWith("\uFEFFBARCODE,QTY\r\n")).toBe(true);
            const rows = z.array(z.record(z.string(), z.string())).parse(parse(buffer.toString(), { columns: true, bom: true, skip_empty_lines: true }));
            expect(rows).toHaveLength(length);
            rows.forEach(row => expect(RMIssuanceImportRowSchema.safeParse(row).success).toBe(true));
            expect(rows.every(row => row.QTY === "4")).toBe(true);
            expect(rows.map(row => row.BARCODE)).toEqual(rm.slice(0, length).map(row => row.barcode));
        }
    });
    test("legacy exports ignore pagination and retain BOM and CRLF", async () => {
        await seed();
        const csv = await fgIssuance.exportCsv({ search: `${PREFIX}FG`, start_year: 2026, start_month: 1, end_year: 2026, end_month: 1, page: 1, take: 25 });
        expect(csv.toString().startsWith("\uFEFF")).toBe(true);
        expect(csv.toString().split("\r\n").slice(1).filter(line => line.includes(PREFIX))).toHaveLength(200);
    });
    test("FG CSV keeps separate channel quantities and code headers", async () => {
        const { fg, channel } = await seed();
        const second = await prisma.issuanceChannel.create({ data: { code: `${PREFIX}SECOND`, name: "Different display name", created_by: ACTOR, updated_by: ACTOR } });
        const product = fg[0]!;
        const record = await prisma.finishGood.findUniqueOrThrow({ where: { slug: product.slug } });
        await prisma.fGIssuance.create({ data: { fg_id: record.id, channel_id: second.id, year: 2026, month: 1, qty: 7, created_by: ACTOR, updated_by: ACTOR } });
        const request = { scope: "SELECTED", selected_ids: [product.slug], query: { start_year: 2026, start_month: 1, end_year: 2026, end_month: 1 } } as const;
        const read = (buffer: Buffer) => z.array(z.record(z.string(), z.string())).parse(parse(buffer.toString(), { columns: true, bom: true, skip_empty_lines: true }));
        const rows = read(await fgIssuance.reportCsv({ ...request, selected_ids: [...request.selected_ids] }));
        expect(rows[0]).toEqual({ SKU: product.code, [channel.code]: "3", [second.code]: "7" });
        const filtered = read(await fgIssuance.reportCsv({ ...request, selected_ids: [...request.selected_ids], query: { ...request.query, channel_code: second.code } }));
        expect(filtered[0]).toEqual({ SKU: product.code, [second.code]: "7" });
        const rekap = read(await fgIssuance.reportRekapCsv({ scope: "SELECTED", selected_ids: [product.slug], query: { year: 2026, month: 1 } }));
        expect(rekap[0]?.[channel.code]).toBe("3");
        expect(rekap[0]?.[second.code]).toBe("7");
    });
});
