import { afterEach, describe, expect, test } from "bun:test";
import { latestClosedPeriod } from "@erp/shared/lib/period-month";
import { processFGIssuanceImportJob } from "../../../../../modules/application/inventory/issuance/fg/import/queue/issuance-import.worker.js";
import prisma from "../../../../../config/prisma.js";
import { ImportCacheService } from "../../../../../lib/utils/import.cache.js";

const ACTOR = "issuance-worker@test.local";
const PREFIX = "fg:issuance:import";
const importIds = new Set<string>();

afterEach(async () => {
    await prisma.fGIssuance.deleteMany({ where: { created_by: ACTOR } });
    await prisma.finishGood.deleteMany({ where: { code: { startsWith: "ISS-WORKER-" } } });
    await prisma.issuanceChannel.deleteMany({ where: { code: { startsWith: "ISS_WORKER_" } } });
    for (const importId of importIds) await ImportCacheService.remove(PREFIX, importId);
    importIds.clear();
});

describe("FG issuance import worker", () => {
    test("rejects invalid job payload before processing", async () => {
        const job = { data: { import_id: "not-a-uuid" }, updateProgress: async () => undefined };
        await expect(processFGIssuanceImportJob(job)).rejects.toThrow();
    });

    test("processes cached valid rows and returns applied result", async () => {
        const importId = crypto.randomUUID();
        importIds.add(importId);
        await prisma.finishGood.create({
            data: { code: "ISS-WORKER-FG", slug: "iss-worker-fg", name: "Worker FG", updated_by: ACTOR },
        });
        await prisma.issuanceChannel.create({
            data: { code: "ISS_WORKER_CHANNEL", name: "Worker Channel", created_by: ACTOR },
        });
        await ImportCacheService.save(PREFIX, importId, {
            import_id: importId,
            total: 1,
            valid: 1,
            invalid: 0,
            created_at: Date.now(),
            rows: [{ code: "ISS-WORKER-FG", qty: 21, errors: [] }],
        }, ACTOR);
        const progress: number[] = [];

        const result = await processFGIssuanceImportJob({
            data: {
                import_id: importId,
                actorEmail: ACTOR,
                year: 2026,
                month: 7,
                channel_code: "ISS_WORKER_CHANNEL",
            },
            updateProgress: async (value) => { progress.push(Number(value)); },
        });

        expect(result).toMatchObject({ applied: 1, skipped: 0, total: 1 });
        expect(progress).toEqual([10, 50, 100]);
    });
});

describe("FG issuance import worker period rule", () => {
    test("fails a job for the current month before any write", async () => {
        const importId = crypto.randomUUID();
        importIds.add(importId);
        await prisma.finishGood.create({
            data: { code: "ISS-WORKER-OPEN", slug: "iss-worker-open", name: "Worker Open FG", updated_by: ACTOR },
        });
        await prisma.issuanceChannel.create({
            data: { code: "ISS_WORKER_OPEN", name: "Worker Open Channel", created_by: ACTOR },
        });
        await ImportCacheService.save(PREFIX, importId, {
            import_id: importId, total: 1, valid: 1, invalid: 0, created_at: Date.now(),
            rows: [{ code: "ISS-WORKER-OPEN", qty: 5, errors: [] }],
        }, ACTOR);
        const latest = latestClosedPeriod();
        const current = latest.month === 12 ? { year: latest.year + 1, month: 1 } : { year: latest.year, month: latest.month + 1 };

        await expect(processFGIssuanceImportJob({
            data: { import_id: importId, actorEmail: ACTOR, ...current, channel_code: "ISS_WORKER_OPEN" },
            updateProgress: async () => undefined,
        })).rejects.toMatchObject({ statusCode: 400, code: "PERIOD_NOT_CLOSED" });

        expect(await prisma.fGIssuance.count({ where: { created_by: ACTOR } })).toBe(0);
    });
});

describe("multi-channel worker integrity", () => {
    const setup = async () => {
        const fgs = await Promise.all(["A", "B"].map((suffix) => prisma.finishGood.create({ data: { code: `ISS-WORKER-${suffix}`, slug: `iss-worker-${suffix.toLowerCase()}`, name: suffix, updated_by: ACTOR } })));
        const channels = await Promise.all(["A", "B", "OMIT"].map((suffix) => prisma.issuanceChannel.create({ data: { code: `ISS_WORKER_${suffix}`, name: suffix, created_by: ACTOR } })));
        return { fgs, channels };
    };
    const cache = async () => {
        const id = crypto.randomUUID(); importIds.add(id);
        const data = { import_id: id, mode: "multi", source_rows: 2, empty_cells: 1,
            channels: [{ code: "ISS_WORKER_A", name: "A" }, { code: "ISS_WORKER_B", name: "B" }],
            total: 3, valid: 3, invalid: 0, created_at: Date.now(), rows: [
                { code: "ISS-WORKER-A", channel_code: "ISS_WORKER_A", qty: 0, errors: [], source_row: 2 },
                { code: "ISS-WORKER-B", channel_code: "ISS_WORKER_A", qty: 7, errors: [], source_row: 3 },
                { code: "ISS-WORKER-B", channel_code: "ISS_WORKER_B", qty: 9, errors: [], source_row: 3 },
            ] };
        await ImportCacheService.save(PREFIX, id, data, ACTOR);
        return { id, data };
    };
    const run = (id: string) => processFGIssuanceImportJob({ data: { import_id: id, actorEmail: ACTOR, year: 2026, month: 7, mode: "multi" }, updateProgress: async () => undefined });
    test("writes distinct SKU/channel pairs, zero replaces, blank/omitted/other periods survive and retries replace", async () => {
        const { fgs, channels } = await setup();
        await prisma.fGIssuance.createMany({ data: [
            { fg_id: fgs[0]!.id, channel_id: channels[0]!.id, year: 2026, month: 7, qty: 50, created_by: ACTOR },
            { fg_id: fgs[0]!.id, channel_id: channels[1]!.id, year: 2026, month: 7, qty: 60, created_by: ACTOR },
            { fg_id: fgs[0]!.id, channel_id: channels[2]!.id, year: 2026, month: 7, qty: 70, created_by: ACTOR },
            { fg_id: fgs[1]!.id, channel_id: channels[0]!.id, year: 2026, month: 6, qty: 80, created_by: ACTOR },
        ] });
        const { id } = await cache();
        expect(await run(id)).toMatchObject({ applied: 3, skipped: 0, mode: "multi", source_rows: 2, empty_cells: 1, channel_codes: ["ISS_WORKER_A", "ISS_WORKER_B"] });
        expect((await run(id)).channel_code).toBeUndefined();
        const rows = await prisma.fGIssuance.findMany({ where: { created_by: ACTOR }, orderBy: [{ fg_id: "asc" }, { channel_id: "asc" }] });
        const qty = (fg: number, ch: number, month = 7) => rows.find((row) => row.fg_id === fgs[fg]!.id && row.channel_id === channels[ch]!.id && row.month === month)?.qty;
        expect(qty(0, 0)).toBe(0); expect(qty(0, 1)).toBe(60); expect(qty(0, 2)).toBe(70);
        expect(qty(1, 0)).toBe(7); expect(qty(1, 1)).toBe(9); expect(qty(1, 0, 6)).toBe(80);
    });
    test("inactive or missing referenced channel fails before writes, without partial writes", async () => {
        await setup(); const { id } = await cache();
        await prisma.issuanceChannel.update({ where: { code: "ISS_WORKER_B" }, data: { is_active: false } });
        await expect(run(id)).rejects.toThrow();
        expect(await prisma.fGIssuance.count({ where: { created_by: ACTOR } })).toBe(0);
        await prisma.issuanceChannel.delete({ where: { code: "ISS_WORKER_B" } });
        await expect(run(id)).rejects.toThrow();
        expect(await prisma.fGIssuance.count({ where: { created_by: ACTOR } })).toBe(0);
    });
    test("pending FG skips entries and corrupt/duplicate caches fail without writes", async () => {
        await setup(); const { id, data } = await cache();
        await prisma.finishGood.update({ where: { code: "ISS-WORKER-B" }, data: { status: "PENDING" } });
        // ISS-WORKER-A qty 0 has no existing issuance, so it is skipped as a no-op instead of written.
        expect(await run(id)).toMatchObject({ applied: 0, skipped: 3 });
        await prisma.fGIssuance.deleteMany({ where: { created_by: ACTOR } });
        await ImportCacheService.save(PREFIX, id, { ...data, rows: [data.rows[0], data.rows[0], data.rows[2]] }, ACTOR);
        await expect(run(id)).rejects.toThrow();
        expect(await prisma.fGIssuance.count({ where: { created_by: ACTOR } })).toBe(0);
        await ImportCacheService.save(PREFIX, id, { ...data, channels: undefined }, ACTOR);
        await expect(run(id)).rejects.toThrow();
    });
});

describe("multi-channel worker chunk and lock boundaries", () => {
    test("more than 500 entries keep channel identity across chunks and locked rows are skipped", async () => {
        const fgData = Array.from({ length: 251 }, (_, i) => ({ code: `ISS-WORKER-C${i}`, slug: `iss-worker-c${i}`, name: `Chunk ${i}`, updated_by: ACTOR }));
        await prisma.finishGood.createMany({ data: fgData });
        await prisma.issuanceChannel.createMany({ data: ["A", "B"].map((suffix) => ({ code: `ISS_WORKER_${suffix}`, name: suffix, created_by: ACTOR })) });
        const fgs = await prisma.finishGood.findMany({ where: { code: { in: fgData.map((fg) => fg.code) } } });
        const channels = await prisma.issuanceChannel.findMany({ where: { code: { in: ["ISS_WORKER_A", "ISS_WORKER_B"] } }, orderBy: { code: "asc" } });
        const first = fgs.find((fg) => fg.code === "ISS-WORKER-C0")!;
        await prisma.fGIssuance.create({ data: { fg_id: first.id, channel_id: channels[0]!.id, year: 2026, month: 7, qty: 99, locked_at: new Date(), locked_by: ACTOR, created_by: ACTOR } });
        const id = crypto.randomUUID(); importIds.add(id);
        await ImportCacheService.save(PREFIX, id, {
            import_id: id, mode: "multi", source_rows: 251, empty_cells: 0, total: 502, valid: 502, invalid: 0, created_at: Date.now(),
            channels: channels.map(({ code, name }) => ({ code, name })),
            rows: fgData.flatMap((fg, index) => channels.map((channel, ci) => ({ code: fg.code, channel_code: channel.code, qty: index * 10 + ci, errors: [], source_row: index + 2 }))),
        }, ACTOR);
        const result = await processFGIssuanceImportJob({ data: { import_id: id, actorEmail: ACTOR, year: 2026, month: 7, mode: "multi" }, updateProgress: async () => undefined });
        expect(result).toMatchObject({ applied: 501, skipped: 1, total: 502 });
        expect(result.warnings.length).toBeGreaterThan(0);
        const rows = await prisma.fGIssuance.findMany({ where: { created_by: ACTOR } });
        expect(rows).toHaveLength(502);
        for (const row of rows) {
            const fg = fgs.find((item) => item.id === row.fg_id)!;
            const index = Number(fg.code.replace("ISS-WORKER-C", ""));
            const ci = channels.findIndex((channel) => channel.id === row.channel_id);
            expect(row.qty).toBe(index === 0 && ci === 0 ? 99 : index * 10 + ci);
        }
    });
});

describe("fresh single-channel result metadata", () => {
    test("retains source-row and empty-cell counts while mode-less legacy cache remains supported", async () => {
        const id = crypto.randomUUID(); importIds.add(id);
        await prisma.finishGood.create({ data: { code: "ISS-WORKER-SINGLE", slug: "iss-worker-single", name: "Single", updated_by: ACTOR } });
        await prisma.issuanceChannel.create({ data: { code: "ISS_WORKER_SINGLE", name: "Single", created_by: ACTOR } });
        await ImportCacheService.save(PREFIX, id, { import_id: id, mode: "single", source_rows: 1, empty_cells: 0, total: 1, valid: 1, invalid: 0, created_at: Date.now(), rows: [{ code: "ISS-WORKER-SINGLE", qty: 2, errors: [], source_row: 2 }] }, ACTOR);
        expect(await processFGIssuanceImportJob({ data: { import_id: id, actorEmail: ACTOR, year: 2026, month: 7, mode: "single", channel_code: "ISS_WORKER_SINGLE" }, updateProgress: async () => undefined })).toMatchObject({ mode: "single", source_rows: 1, empty_cells: 0 });
    });
});
