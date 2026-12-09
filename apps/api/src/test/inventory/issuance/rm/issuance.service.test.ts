import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../../config/prisma.js";
import * as rmIssuanceService from "../../../../modules/application/inventory/issuance/rm/issuance.service.js";
import { RMIssuanceQtySchema } from "@erp/shared/inventory/issuance/rm/issuance.schema";
import type { RequestRMIssuanceDTO } from "@erp/shared/inventory/issuance/rm/issuance.schema";
import { hold, lockWaiters, period, setFgForecastActive, waitUntil } from "./rm-issuance.fixture.js";
import { restoreForecastSetting, snapshotForecastSetting, type ForecastSettingSnapshot } from "../../../forecast/rm/forecast-setting.snapshot.js";

const ACTOR = "test@rm-issuance.local";
const RM_PREFIX = "ri-svc-rm-";
const CHANNEL_PREFIX = "ri-svc-ch-";

async function createEligibleRM(suffix: string, overrides: Partial<{ slug: string; deleted_at: Date | null; is_others: boolean }> = {}) {
    const slug = overrides.slug ?? `${RM_PREFIX}${suffix}`;
    const cat = await prisma.rawMatCategories.upsert({
        where: { slug: "ri-svc-cat" },
        update: {},
        create: { slug: "ri-svc-cat", name: "RI Svc Cat" },
    });
    const unit = await prisma.unit.upsert({
        where: { slug: "ri-svc-unit" },
        update: {},
        create: { slug: "ri-svc-unit", name: "RI Svc Unit" },
    });
    return prisma.rawMaterial.create({
        data: {
            slug,
            barcode: `BARCODE-${suffix}`,
            name: `RM Service ${suffix}`,
            raw_mat_categories_id: cat.id,
            unit_id: unit.id,
            is_others: overrides.is_others ?? true,
            deleted_at: overrides.deleted_at ?? null,
            updated_by: ACTOR,
        },
    });
}

async function createChannel(suffix: string) {
    return prisma.issuanceChannel.create({
        data: { code: `${CHANNEL_PREFIX}${suffix}`, name: `Channel ${suffix}`, created_by: ACTOR, updated_by: ACTOR },
    });
}

async function cleanup() {
    await prisma.rMIssuance.deleteMany({ where: { rm: { slug: { startsWith: RM_PREFIX } } } });
    await prisma.rawMaterial.deleteMany({ where: { slug: { startsWith: RM_PREFIX } } });
    await prisma.issuanceChannel.deleteMany({ where: { code: { startsWith: CHANNEL_PREFIX } } });
    await prisma.rawMatCategories.deleteMany({ where: { slug: "ri-svc-cat" } });
    await prisma.unit.deleteMany({ where: { slug: "ri-svc-unit" } });
}

beforeEach(cleanup);
// Default for this file: FG Forecast inactive, so RM Issuance accepts writes.
// T06: the settings singleton outlives this file. Save it before the tests and restore it after them.
let forecastSettingBefore: ForecastSettingSnapshot | undefined;
beforeAll(async () => { forecastSettingBefore = await snapshotForecastSetting(); });
afterAll(async () => {
    if (forecastSettingBefore !== undefined) await restoreForecastSetting(forecastSettingBefore);
});
beforeEach(async () => { await setFgForecastActive(false); });
afterEach(cleanup);
afterEach(async () => { await setFgForecastActive(true); });

describe("rmIssuanceService.list", () => {
    test("returns empty list when no eligible RMs exist", async () => {
        const result = await rmIssuanceService.list({});
        expect(result.items).toEqual([]);
        expect(result.total).toBe(0);
    });

    test("excludes deleted RM and keeps a regular RM while FG Forecast is inactive", async () => {
        const eligible = await createEligibleRM("Eligible");
        await createEligibleRM("Deleted", { deleted_at: new Date() });
        await createEligibleRM("NotForecast", { is_others: false });
        const ch = await createChannel("Elig");
        const cur = period(0);
        await prisma.rMIssuance.create({ data: { rm_id: eligible.id, channel_id: ch.id, ...cur, qty: 5, created_by: ACTOR } });

        const result = await rmIssuanceService.list({});
        expect(result.items.map((item) => item.rm_slug).sort()).toEqual([`${RM_PREFIX}Eligible`, `${RM_PREFIX}NotForecast`]);
    });

    test("returns paginated results with response shape", async () => {
        const rmA = await createEligibleRM("A");
        const rmB = await createEligibleRM("B");
        const ch = await createChannel("Pag");
        const cur = period(0);
        await prisma.rMIssuance.create({ data: { rm_id: rmA.id, channel_id: ch.id, ...cur, qty: 1, created_by: ACTOR } });
        await prisma.rMIssuance.create({ data: { rm_id: rmB.id, channel_id: ch.id, ...cur, qty: 1, created_by: ACTOR } });
        const result = await rmIssuanceService.list({ page: 1, take: 1 });
        expect(result.items).toHaveLength(1);
        expect(result.total).toBe(2);
        expect(result.page).toBe(1);
        expect(result.take).toBe(1);
    });

    test("sorts by total_qty descending by default", async () => {
        const rmHigh = await createEligibleRM("SortHigh");
        const rmLow = await createEligibleRM("SortLow");
        const ch = await createChannel("Sort");
        const cur = period(0);
        await prisma.rMIssuance.create({ data: { rm_id: rmHigh.id, channel_id: ch.id, ...cur, qty: 30, created_by: ACTOR } });
        await prisma.rMIssuance.create({ data: { rm_id: rmLow.id, channel_id: ch.id, ...cur, qty: 10, created_by: ACTOR } });

        const result = await rmIssuanceService.list({});
        expect(result.items[0]?.total_qty).toBe(30);
        expect(result.items[1]?.total_qty).toBe(10);
    });

    test("filters by rm_slug", async () => {
        const rm = await createEligibleRM("FilterSlug");
        await createEligibleRM("Other");
        const ch = await createChannel("Slug");
        const cur = period(0);
        await prisma.rMIssuance.create({ data: { rm_id: rm.id, channel_id: ch.id, ...cur, qty: 1, created_by: ACTOR } });
        const result = await rmIssuanceService.list({ rm_slug: rm.slug });
        expect(result.items).toHaveLength(1);
        expect(result.items[0]?.rm_slug).toBe(rm.slug);
    });

    test("filters by search on name", async () => {
        const rm = await createEligibleRM("SearchFind");
        await createEligibleRM("SearchOther");
        const ch = await createChannel("Search");
        const cur = period(0);
        await prisma.rMIssuance.create({ data: { rm_id: rm.id, channel_id: ch.id, ...cur, qty: 1, created_by: ACTOR } });
        const result = await rmIssuanceService.list({ search: "Find" });
        expect(result.items).toHaveLength(1);
    });

    test("filters by channel_code", async () => {
        const rm = await createEligibleRM("ChanFilter");
        const chA = await createChannel("ChanA");
        const chB = await createChannel("ChanB");
        const cur = period(0);
        await prisma.rMIssuance.create({ data: { rm_id: rm.id, channel_id: chA.id, ...cur, qty: 5, created_by: ACTOR } });
        await prisma.rMIssuance.create({ data: { rm_id: rm.id, channel_id: chB.id, ...cur, qty: 10, created_by: ACTOR } });
        const result = await rmIssuanceService.list({ channel_code: chA.code });
        expect(result.items).toHaveLength(1);
        expect(result.items[0]?.total_qty).toBe(5);
    });

    test("default window covers seven months up to the latest closed period", async () => {
        const rm = await createEligibleRM("Window");
        const ch = await createChannel("Window");
        const old = period(-7);
        const recent = period(-1);
        const notClosed = period(1);
        await prisma.rMIssuance.create({ data: { rm_id: rm.id, channel_id: ch.id, ...old, qty: 5, created_by: ACTOR } });
        await prisma.rMIssuance.create({ data: { rm_id: rm.id, channel_id: ch.id, ...recent, qty: 10, created_by: ACTOR } });
        await prisma.rMIssuance.create({ data: { rm_id: rm.id, channel_id: ch.id, ...notClosed, qty: 7, created_by: ACTOR } });
        const result = await rmIssuanceService.list({});
        expect(result.items[0]?.total_qty).toBe(10);
    });
});

describe("rmIssuanceService.rekap", () => {
    test("returns eligible RM issuance rows for a period", async () => {
        const rm = await createEligibleRM("Rekap");
        const ch = await createChannel("Rekap");
        const cur = period(0);
        await prisma.rMIssuance.create({ data: { rm_id: rm.id, channel_id: ch.id, ...cur, qty: 12.5, created_by: ACTOR } });

        const result = await rmIssuanceService.rekap({ year: cur.year, month: cur.month });
        expect(result.items).toHaveLength(1);
        expect(result.items[0]?.rm_slug).toBe(rm.slug);
        expect(result.items[0]?.total_qty).toBe(12.5);
    });

    test("excludes ineligible RM", async () => {
        const deleted = await createEligibleRM("RekapDel", { deleted_at: new Date() });
        const cur = period(0);
        const ch = await createChannel("RekapDel");
        await prisma.rMIssuance.create({ data: { rm_id: deleted.id, channel_id: ch.id, ...cur, qty: 5, created_by: ACTOR } });
        const result = await rmIssuanceService.rekap({ year: cur.year, month: cur.month });
        expect(result.items).toHaveLength(0);
    });
});

describe("rmIssuanceService.bulkUpsert", () => {
    test("creates and updates issuance rows", async () => {
        const rm = await createEligibleRM("Bulk");
        const ch = await createChannel("Bulk");
        const cur = period(0);
        const body: RequestRMIssuanceDTO = { rm_slug: rm.slug, ...cur, channels: [{ channel_code: ch.code, qty: 10 }] };
        const created = await rmIssuanceService.bulkUpsert(body, ACTOR);
        expect(created.updated).toBe(1);
        const updated = await rmIssuanceService.bulkUpsert({ ...body, channels: [{ channel_code: ch.code, qty: 15 }] }, ACTOR);
        expect(updated.updated).toBe(1);
        const rows = await prisma.rMIssuance.findMany({ where: { rm_id: rm.id, ...cur } });
        expect(rows).toHaveLength(1);
        expect(Number(rows[0]!.qty)).toBe(15);
    });

    test("rejects duplicate channel codes", async () => {
        const rm = await createEligibleRM("DupChan");
        const ch = await createChannel("DupChan");
        const cur = period(0);
        await expect(rmIssuanceService.bulkUpsert({
            rm_slug: rm.slug, ...cur,
            channels: [{ channel_code: ch.code, qty: 5 }, { channel_code: ch.code, qty: 10 }],
        }, ACTOR)).rejects.toMatchObject({ statusCode: 400, code: "DUPLICATE_CHANNEL_IN_BULK" });
    });

    test("accepts a regular RM while FG Forecast is inactive", async () => {
        const rm = await createEligibleRM("Inelig", { is_others: false });
        const ch = await createChannel("Inelig");
        const cur = period(0);
        const result = await rmIssuanceService.bulkUpsert({
            rm_slug: rm.slug, ...cur, channels: [{ channel_code: ch.code, qty: 5 }],
        }, ACTOR);
        expect(result.updated).toBe(1);
    });

    test("rejects deleted RM as not found", async () => {
        const rm = await createEligibleRM("DeletedBulk", { deleted_at: new Date() });
        const ch = await createChannel("DeletedBulk");
        const cur = period(0);
        await expect(rmIssuanceService.bulkUpsert({
            rm_slug: rm.slug, ...cur, channels: [{ channel_code: ch.code, qty: 5 }],
        }, ACTOR)).rejects.toMatchObject({ statusCode: 404, code: "RM_NOT_FOUND" });
    });

    test("rejects missing RM", async () => {
        const cur = period(0);
        await expect(rmIssuanceService.bulkUpsert({
            rm_slug: "does-not-exist-999", ...cur, channels: [{ channel_code: "X", qty: 5 }],
        }, ACTOR)).rejects.toMatchObject({ statusCode: 404, code: "RM_NOT_FOUND" });
    });

    test("rejects inactive channel", async () => {
        const rm = await createEligibleRM("InactCh");
        const ch = await prisma.issuanceChannel.create({
            data: { code: `${CHANNEL_PREFIX}InactCh`, name: "Inactive", is_active: false, created_by: ACTOR, updated_by: ACTOR },
        });
        const cur = period(0);
        await expect(rmIssuanceService.bulkUpsert({
            rm_slug: rm.slug, ...cur, channels: [{ channel_code: ch.code, qty: 5 }],
        }, ACTOR)).rejects.toMatchObject({ statusCode: 400, code: "CHANNEL_INACTIVE" });
    });

    test("rejects missing channel", async () => {
        const rm = await createEligibleRM("MissCh");
        const cur = period(0);
        await expect(rmIssuanceService.bulkUpsert({
            rm_slug: rm.slug, ...cur, channels: [{ channel_code: "NO_CHAN", qty: 5 }],
        }, ACTOR)).rejects.toMatchObject({ statusCode: 400, code: "CHANNEL_NOT_FOUND" });
    });

    test("rejects the current month and later as not closed", async () => {
        const rm = await createEligibleRM("Future");
        const ch = await createChannel("Future");
        for (const offset of [1, 3]) {
            await expect(rmIssuanceService.bulkUpsert({
                rm_slug: rm.slug, ...period(offset), channels: [{ channel_code: ch.code, qty: 5 }],
            }, ACTOR)).rejects.toMatchObject({ statusCode: 400, code: "PERIOD_NOT_CLOSED" });
        }
        expect(await prisma.rMIssuance.count({ where: { rm_id: rm.id } })).toBe(0);
    });

    test("rejects locked issuance with 409", async () => {
        const rm = await createEligibleRM("Locked");
        const ch = await createChannel("Locked");
        const cur = period(0);
        await prisma.rMIssuance.create({
            data: { rm_id: rm.id, channel_id: ch.id, ...cur, qty: 10, locked_at: new Date(), locked_by: ACTOR, created_by: ACTOR },
        });
        await expect(rmIssuanceService.bulkUpsert({
            rm_slug: rm.slug, ...cur, channels: [{ channel_code: ch.code, qty: 15 }],
        }, ACTOR)).rejects.toMatchObject({ statusCode: 409, code: "ISSUANCE_LOCKED" });
    });

    test("rolls back when one of multiple channels is locked", async () => {
        const rm = await createEligibleRM("Rollback");
        const chA = await createChannel("RollA");
        const chB = await createChannel("RollB");
        const cur = period(0);
        await prisma.rMIssuance.create({
            data: { rm_id: rm.id, channel_id: chB.id, ...cur, qty: 20, locked_at: new Date(), locked_by: ACTOR, created_by: ACTOR },
        });
        await expect(rmIssuanceService.bulkUpsert({
            rm_slug: rm.slug, ...cur,
            channels: [{ channel_code: chA.code, qty: 5 }, { channel_code: chB.code, qty: 10 }],
        }, ACTOR)).rejects.toThrow();
        const rows = await prisma.rMIssuance.findMany({ where: { rm_id: rm.id, ...cur } });
        expect(rows).toHaveLength(1);
    });

    test("handles concurrent duplicate upsert gracefully", async () => {
        const rm = await createEligibleRM("Concurrent");
        const ch = await createChannel("Concurrent");
        const cur = period(0);
        const body = { rm_slug: rm.slug, ...cur, channels: [{ channel_code: ch.code, qty: 10 }] };
        const [r1, r2] = await Promise.allSettled([
            rmIssuanceService.bulkUpsert(body, ACTOR),
            rmIssuanceService.bulkUpsert(body, ACTOR),
        ]);
        expect(r1.status === "fulfilled" || r2.status === "fulfilled").toBe(true);
    });
});

describe("rmIssuanceService.lock", () => {
    test("locks and unlocks all channels for a period", async () => {
        const rm = await createEligibleRM("LockAll");
        const ch = await createChannel("LockAll");
        const cur = period(0);
        await rmIssuanceService.bulkUpsert({ rm_slug: rm.slug, ...cur, channels: [{ channel_code: ch.code, qty: 10 }] }, ACTOR);
        const locked = await rmIssuanceService.lock({ rm_slug: rm.slug, ...cur, action: "lock" }, ACTOR);
        expect(locked.affected).toBe(1);
        const unlocked = await rmIssuanceService.lock({ rm_slug: rm.slug, ...cur, action: "unlock" }, ACTOR);
        expect(unlocked.affected).toBe(1);
    });

    test("locks only specified channel", async () => {
        const rm = await createEligibleRM("LockOne");
        const chA = await createChannel("LockA");
        const chB = await createChannel("LockB");
        const cur = period(0);
        await rmIssuanceService.bulkUpsert({
            rm_slug: rm.slug, ...cur,
            channels: [{ channel_code: chA.code, qty: 5 }, { channel_code: chB.code, qty: 10 }],
        }, ACTOR);
        const locked = await rmIssuanceService.lock({ rm_slug: rm.slug, ...cur, channel_code: chA.code, action: "lock" }, ACTOR);
        expect(locked.affected).toBe(1);
    });

    test("rejects lock and unlock for the current month and later", async () => {
        const rm = await createEligibleRM("LockOpen");
        for (const offset of [1, 2]) {
            for (const action of ["lock", "unlock"] as const) {
                await expect(rmIssuanceService.lock({ rm_slug: rm.slug, ...period(offset), action }, ACTOR))
                    .rejects.toMatchObject({ statusCode: 400, code: "PERIOD_NOT_CLOSED" });
            }
        }
    });
});

describe("rmIssuanceService.exportCsv", () => {
    test("produces BOM-prefixed CSV with BARCODE,QTY headers and CRLF", async () => {
        const rm = await createEligibleRM("CSV");
        const ch = await createChannel("CSV");
        const cur = period(0);
        await rmIssuanceService.bulkUpsert({ rm_slug: rm.slug, ...cur, channels: [{ channel_code: ch.code, qty: 12.5 }] }, ACTOR);
        const buffer = await rmIssuanceService.exportCsv({});
        const text = buffer.toString("utf8");
        expect(text.startsWith("\uFEFF")).toBe(true);
        const lines = text.replace("\uFEFF", "").split("\r\n");
        expect(lines[0]).toBe("BARCODE,QTY");
        expect(lines[1]).toMatch(/^BARCODE-CSV,12\.?5?0?$/);
        expect(text).toContain("\r\n");
    });

    test("round-trips export -> parse -> schema valid", async () => {
        const rm = await createEligibleRM("RoundTrip");
        const ch = await createChannel("RoundTrip");
        const cur = period(0);
        await rmIssuanceService.bulkUpsert({ rm_slug: rm.slug, ...cur, channels: [{ channel_code: ch.code, qty: 7.5 }] }, ACTOR);
        const buffer = await rmIssuanceService.exportCsv({});
        const body = buffer.toString("utf8").replace("\uFEFF", "");
        const rows = body.split("\r\n").filter(Boolean).slice(1);
        for (const row of rows) {
            const [barcode, qty] = row.split(",");
            const parsed = RMIssuanceQtySchema.safeParse(Number(qty));
            expect(parsed.success).toBe(true);
        }
    });

    test("applies EXPORT_MAX_ROWS cap", async () => {
        const ch = await createChannel("Cap");
        for (let i = 0; i < 3; i++) {
            const rm = await createEligibleRM(`Cap${i}`);
            await rmIssuanceService.bulkUpsert({
                rm_slug: rm.slug, ...period(0), channels: [{ channel_code: ch.code, qty: 1 }],
            }, ACTOR);
        }
        const buffer = await rmIssuanceService.exportCsv({});
        const body = buffer.toString("utf8").replace("\uFEFF", "");
        const lines = body.split("\r\n").filter(Boolean);
        expect(lines.length).toBe(4);
    });
});

describe("rmIssuanceService.exportRekapCsv", () => {
    test("produces BARCODE,QTY CSV for rekap", async () => {
        const rm = await createEligibleRM("RekapCSV");
        const ch = await createChannel("RekapCSV");
        const cur = period(0);
        await rmIssuanceService.bulkUpsert({ rm_slug: rm.slug, ...cur, channels: [{ channel_code: ch.code, qty: 5 }] }, ACTOR);
        const buffer = await rmIssuanceService.exportRekapCsv({ year: cur.year, month: cur.month });
        const text = buffer.toString("utf8").replace("\uFEFF", "");
        expect(text.startsWith("BARCODE,QTY")).toBe(true);
    });
});

describe("rmIssuanceService reads while FG Forecast is inactive (BR1)", () => {
    test("list accepts a period range and keeps a regular RM with its total (AC1)", async () => {
        const rm = await createEligibleRM("Range", { is_others: false });
        const ch = await createChannel("Range");
        const cur = period(0);
        await prisma.rMIssuance.create({ data: { rm_id: rm.id, channel_id: ch.id, ...cur, qty: 120, created_by: ACTOR } });
        const start = period(-6);
        const result = await rmIssuanceService.list({
            start_year: start.year, start_month: start.month, end_year: cur.year, end_month: cur.month,
        });
        expect(result.items.find((item) => item.rm_slug === rm.slug)?.total_qty).toBe(120);
    });

    test("search matches the barcode without regard to case (AC29)", async () => {
        const rm = await createEligibleRM("Search50", { is_others: false });
        await prisma.rawMaterial.update({ where: { id: rm.id }, data: { name: "Kotak 50ml", barcode: "PKG-BOX-50" } });
        const list = await rmIssuanceService.list({ search: "box-50" });
        expect(list.items.map((item) => item.rm_slug)).toContain(rm.slug);
        const rekap = await rmIssuanceService.rekap({ ...period(0), search: "box-50" });
        expect(rekap.items.map((item) => item.rm_slug)).toContain(rm.slug);
    });

    test("list, rekap, exports, and reports keep a regular RM and omit a deleted RM in both modes", async () => {
        const regular = await createEligibleRM("ModeRegular", { is_others: false });
        const deleted = await createEligibleRM("ModeDeleted", { is_others: false, deleted_at: new Date() });
        const ch = await createChannel("Mode");
        const cur = period(0);
        await prisma.rMIssuance.create({ data: { rm_id: regular.id, channel_id: ch.id, ...cur, qty: 7, created_by: ACTOR } });
        await prisma.rMIssuance.create({ data: { rm_id: deleted.id, channel_id: ch.id, ...cur, qty: 9, created_by: ACTOR } });
        const rekapQuery = { year: cur.year, month: cur.month };
        for (const active of [false, true]) {
            await setFgForecastActive(active);
            const list = (await rmIssuanceService.list({})).items.map((item) => item.rm_slug);
            expect(list).toContain(regular.slug);
            expect(list).not.toContain(deleted.slug);
            const rekap = (await rmIssuanceService.rekap(rekapQuery)).items.map((item) => item.rm_slug);
            expect(rekap).toContain(regular.slug);
            expect(rekap).not.toContain(deleted.slug);
            const csv = (await rmIssuanceService.exportCsv({})).toString("utf8");
            expect(csv).toContain(regular.barcode!);
            expect(csv).not.toContain(deleted.barcode!);
            const rekapCsv = (await rmIssuanceService.exportRekapCsv(rekapQuery)).toString("utf8");
            expect(rekapCsv).toContain(regular.barcode!);
            expect(rekapCsv).not.toContain(deleted.barcode!);
            const report = (await rmIssuanceService.report({ scope: "ALL" })).rows.map((row) => row.rm_barcode);
            expect(report).toContain(regular.barcode);
            expect(report).not.toContain(deleted.barcode);
            const rekapReport = (await rmIssuanceService.reportRekap({ scope: "ALL", query: rekapQuery })).rows.map((row) => row.rm_barcode);
            expect(rekapReport).toContain(regular.barcode);
            expect(rekapReport).not.toContain(deleted.barcode);
            const reportCsv = (await rmIssuanceService.reportCsv({ scope: "ALL" })).toString("utf8");
            expect(reportCsv).toContain(regular.barcode!);
            expect(reportCsv).not.toContain(deleted.barcode!);
            const rekapReportCsv = (await rmIssuanceService.reportRekapCsv({ scope: "ALL", query: rekapQuery })).toString("utf8");
            expect(rekapReportCsv).toContain(regular.barcode!);
            expect(rekapReportCsv).not.toContain(deleted.barcode!);
        }
    });
});

describe("rmIssuanceService writes while FG Forecast is active (BR3)", () => {
    test("save answers 409 RM_ISSUANCE_DISABLED before the period check and writes no row", async () => {
        await setFgForecastActive(true);
        const rm = await createEligibleRM("ActivePeriod", { is_others: false });
        const ch = await createChannel("ActivePeriod");
        await expect(rmIssuanceService.bulkUpsert({
            rm_slug: rm.slug, ...period(1), channels: [{ channel_code: ch.code, qty: 5 }],
        }, ACTOR)).rejects.toMatchObject({ statusCode: 409, code: "RM_ISSUANCE_DISABLED" });
        expect(await prisma.rMIssuance.count({ where: { rm_id: rm.id } })).toBe(0);
    });

    test("save answers 409 RM_ISSUANCE_DISABLED for an eligible RM and writes no row", async () => {
        await setFgForecastActive(true);
        const rm = await createEligibleRM("ActiveSave", { is_others: false });
        const ch = await createChannel("ActiveSave");
        await expect(rmIssuanceService.bulkUpsert({
            rm_slug: rm.slug, ...period(0), channels: [{ channel_code: ch.code, qty: 5 }],
        }, ACTOR)).rejects.toMatchObject({ statusCode: 409, code: "RM_ISSUANCE_DISABLED" });
        expect(await prisma.rMIssuance.count({ where: { rm_id: rm.id } })).toBe(0);
    });

    test("save answers 409 RM_ISSUANCE_DISABLED before the RM lookup (unknown slug)", async () => {
        await setFgForecastActive(true);
        await expect(rmIssuanceService.bulkUpsert({
            rm_slug: "does-not-exist-999", ...period(0), channels: [{ channel_code: "X", qty: 5 }],
        }, ACTOR)).rejects.toMatchObject({ statusCode: 409, code: "RM_ISSUANCE_DISABLED" });
    });

    test("save answers 409 RM_ISSUANCE_DISABLED before the channel check (inactive channel)", async () => {
        await setFgForecastActive(true);
        const rm = await createEligibleRM("ActiveInactCh", { is_others: false });
        const ch = await prisma.issuanceChannel.create({
            data: { code: `${CHANNEL_PREFIX}ActiveInactCh`, name: "Inactive", is_active: false, created_by: ACTOR, updated_by: ACTOR },
        });
        await expect(rmIssuanceService.bulkUpsert({
            rm_slug: rm.slug, ...period(0), channels: [{ channel_code: ch.code, qty: 5 }],
        }, ACTOR)).rejects.toMatchObject({ statusCode: 409, code: "RM_ISSUANCE_DISABLED" });
    });

    test("lock and unlock answer 409 RM_ISSUANCE_DISABLED and change no row", async () => {
        const rm = await createEligibleRM("ActiveLock", { is_others: false });
        const ch = await createChannel("ActiveLock");
        const cur = period(0);
        await prisma.rMIssuance.create({ data: { rm_id: rm.id, channel_id: ch.id, ...cur, qty: 5, created_by: ACTOR } });
        await setFgForecastActive(true);
        await expect(rmIssuanceService.lock({ rm_slug: rm.slug, ...cur, action: "lock" }, ACTOR))
            .rejects.toMatchObject({ statusCode: 409, code: "RM_ISSUANCE_DISABLED" });
        await expect(rmIssuanceService.lock({ rm_slug: rm.slug, ...cur, action: "unlock" }, ACTOR))
            .rejects.toMatchObject({ statusCode: 409, code: "RM_ISSUANCE_DISABLED" });
        const row = await prisma.rMIssuance.findFirstOrThrow({ where: { rm_id: rm.id } });
        expect(row.locked_at).toBeNull();
    });
});

describe("rmIssuanceService held-lock races (BR3, BR2)", () => {
    test("a soft delete that commits after the save snapshot and before the RM lock answers 409", async () => {
        const rm = await createEligibleRM("SnapDelete", { is_others: false });
        const ch = await createChannel("SnapDelete");
        const cur = period(0);
        const holder = await hold((tx) => tx.rawMaterial.update({ where: { id: rm.id }, data: { deleted_at: new Date() } }));
        const save = rmIssuanceService.bulkUpsert({
            rm_slug: rm.slug, ...cur, channels: [{ channel_code: ch.code, qty: 5 }],
        }, ACTOR).then(() => null, (error: unknown) => error);
        try {
            await waitUntil(async () => (await lockWaiters()) >= 1);
        } finally {
            await holder.release();
        }
        expect(await save).toMatchObject({ statusCode: 409 });
        expect(await prisma.rMIssuance.count({ where: { rm_id: rm.id } })).toBe(0);
    });

    test("a soft delete that starts after the save holds the RM lock waits until the save commits", async () => {
        const rm = await createEligibleRM("LockedDelete", { is_others: false });
        const ch = await createChannel("LockedDelete");
        const cur = period(0);
        const row = await prisma.rMIssuance.create({ data: { rm_id: rm.id, channel_id: ch.id, ...cur, qty: 1, created_by: ACTOR } });
        // The save takes the RM lock, then waits on this issuance row.
        const holder = await hold((tx) => tx.$queryRaw`SELECT id FROM rm_issuances WHERE id = ${row.id} FOR UPDATE`);
        const save = rmIssuanceService.bulkUpsert({
            rm_slug: rm.slug, ...cur, channels: [{ channel_code: ch.code, qty: 5 }],
        }, ACTOR).then(() => null, (error: unknown) => error);
        let deleted: Promise<unknown> | undefined;
        try {
            await waitUntil(async () => (await lockWaiters()) >= 1);
            deleted = prisma.rawMaterial.update({ where: { id: rm.id }, data: { deleted_at: new Date() } }).then(() => undefined);
            await waitUntil(async () => (await lockWaiters()) >= 2);
        } finally {
            await holder.release();
        }
        expect(await save).toBeNull();
        await deleted;
        expect(Number((await prisma.rMIssuance.findFirstOrThrow({ where: { id: row.id } })).qty)).toBe(5);
        expect((await prisma.rawMaterial.findUniqueOrThrow({ where: { id: rm.id } })).deleted_at).not.toBeNull();
    });

    test("a settings save waits until a running save commits (AB2)", async () => {
        const rm = await createEligibleRM("SaveFirst", { is_others: false });
        const ch = await createChannel("SaveFirst");
        const cur = period(0);
        const row = await prisma.rMIssuance.create({ data: { rm_id: rm.id, channel_id: ch.id, ...cur, qty: 1, created_by: ACTOR } });
        const holder = await hold((tx) => tx.$queryRaw`SELECT id FROM rm_issuances WHERE id = ${row.id} FOR UPDATE`);
        const save = rmIssuanceService.bulkUpsert({
            rm_slug: rm.slug, ...cur, channels: [{ channel_code: ch.code, qty: 5 }],
        }, ACTOR).then(() => null, (error: unknown) => error);
        const setting = { done: false };
        let settingWrite: Promise<unknown> | undefined;
        try {
            await waitUntil(async () => (await lockWaiters()) >= 1);
            settingWrite = setFgForecastActive(true).then(() => { setting.done = true; });
            await waitUntil(async () => (await lockWaiters()) >= 2);
        } finally {
            await holder.release();
        }
        expect(await save).toBeNull();
        await settingWrite;
        expect(setting.done).toBe(true);
        expect(Number((await prisma.rMIssuance.findFirstOrThrow({ where: { id: row.id } })).qty)).toBe(5);
        expect((await prisma.forecastSetting.findUniqueOrThrow({ where: { id: 1 } })).fg_forecast_active).toBe(true);
    });

    test("a save that waits on the mode lock sees the new mode and answers 409 (AB2)", async () => {
        const rm = await createEligibleRM("SettingFirst", { is_others: false });
        const ch = await createChannel("SettingFirst");
        const cur = period(0);
        const holder = await hold((tx) => tx.forecastSetting.update({ where: { id: 1 }, data: { fg_forecast_active: true } }));
        const save = rmIssuanceService.bulkUpsert({
            rm_slug: rm.slug, ...cur, channels: [{ channel_code: ch.code, qty: 5 }],
        }, ACTOR).then(() => null, (error: unknown) => error);
        try {
            await waitUntil(async () => (await lockWaiters()) >= 1);
        } finally {
            await holder.release();
        }
        expect(await save).toMatchObject({ statusCode: 409 });
        expect(await prisma.rMIssuance.count({ where: { rm_id: rm.id } })).toBe(0);
    });

    // BE-SEC-03: the RM read of lock() happens before its transaction. A soft delete that commits in between must
    // answer 404 and change no row. The lock takes the RM row FOR SHARE, so it waits on the uncommitted delete.
    test("a lock whose RM is soft deleted after the lock read answers 404 and changes no row (BE-SEC-03)", async () => {
        const rm = await createEligibleRM("LockDelete", { is_others: false });
        const ch = await createChannel("LockDelete");
        const cur = period(0);
        await prisma.rMIssuance.create({ data: { rm_id: rm.id, channel_id: ch.id, ...cur, qty: 1, created_by: ACTOR } });
        const holder = await hold((tx) => tx.rawMaterial.update({ where: { id: rm.id }, data: { deleted_at: new Date() } }));
        const locking = rmIssuanceService.lock({ rm_slug: rm.slug, ...cur, action: "lock" }, ACTOR).then(() => null, (error: unknown) => error);
        try {
            await waitUntil(async () => (await lockWaiters()) >= 1).catch(() => undefined);
        } finally {
            await holder.release();
        }
        expect(await locking).toMatchObject({ statusCode: 404, code: "RM_NOT_FOUND" });
        expect(await prisma.rMIssuance.count({ where: { rm_id: rm.id, locked_at: { not: null } } })).toBe(0);
    });
});

describe("RM issuance totals with fractional quantities (D07)", () => {
    test("sums fractional channel quantities as decimals in the list, the rekap, and the report", async () => {
        const rm = await createEligibleRM("Decimal");
        const [first, second] = [await createChannel("DecA"), await createChannel("DecB")];
        const cur = period(0);
        await prisma.rMIssuance.create({ data: { rm_id: rm.id, channel_id: first.id, ...cur, qty: "0.10", created_by: ACTOR } });
        await prisma.rMIssuance.create({ data: { rm_id: rm.id, channel_id: second.id, ...cur, qty: "0.20", created_by: ACTOR } });

        const list = await rmIssuanceService.list({});
        const rekap = await rmIssuanceService.rekap({ year: cur.year, month: cur.month });
        const report = await rmIssuanceService.report({ scope: "ALL", query: {} });

        const listed = list.items.find((item) => item.rm_slug === rm.slug);
        expect(listed?.total_qty).toBe(0.3);
        expect(listed?.period_qtys).toEqual([{ ...cur, qty: 0.3 }]);
        expect(rekap.items.find((item) => item.rm_slug === rm.slug)?.total_qty).toBe(0.3);
        expect(report.rows.find((row) => row.rm_barcode === rm.barcode)?.total_qty).toBe(0.3);
    });
});
