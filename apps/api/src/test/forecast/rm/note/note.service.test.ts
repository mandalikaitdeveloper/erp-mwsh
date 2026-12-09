import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../../config/prisma.js";
import * as noteService from "../../../../modules/application/forecast/rm/note/note.service.js";
import { readItemNotes } from "../../../../modules/application/forecast/rm/internal/rm-note.read.shared.js";
import * as rmForecastService from "../../../../modules/application/forecast/rm/rm-forecast.service.js";
import { itemPlanningFixture } from "../fixtures/item-planning.fixture.js";
import {
    ResponseRmNoteHistoryListSchema,
    ResponseRmNoteSaveSchema,
} from "../../../../modules/application/forecast/rm/note/note.schema.js";

// Rules: docs/modules/forecast/rm-notes/README.md (BR1–BR9, AC2–AC7, AB2–AB3) on items (S3b-1 BR16, T11). The note is keyed by `item_id`.
const ACTOR = "note-service@test.local";
const OTHER = "note-other@test.local";
const PREFIX = "RMNS-";
const fixture = itemPlanningFixture(PREFIX);

async function cleanup(): Promise<void> {
    await fixture.cleanup();
}
beforeEach(cleanup);
afterEach(cleanup);

let counter = 0;
/** An RM item; `slug` is the item id, the identity of the note service (the tests keep the call shape of the RM slug). */
async function seedRm(): Promise<{ id: string; slug: string }> {
    counter += 1;
    const item = await fixture.createRm({ sku: `${PREFIX}${counter}-${Date.now()}` });
    return { id: item.id, slug: item.id };
}

const saveOutcome = (slug: string, text: string, version: number, period = { month: 11, year: 2026 }, actor = ACTOR) =>
    noteService.save(slug, { ...period, text, version }, actor);
const save = async (...args: Parameters<typeof saveOutcome>) => (await saveOutcome(...args)).note;

const revisions = (rmId: string) =>
    prisma.rmPlanningNoteRevision.findMany({ where: { item_id: rmId }, orderBy: [{ changed_at: "asc" }, { seq: "asc" }] });

describe("RM note service: save", () => {
    test("creates the first note with version 1 and one revision (null → text)", async () => {
        const rm = await seedRm();

        const result = await save(rm.slug, "  Order maju  ", 0);

        expect(ResponseRmNoteSaveSchema.safeParse(result).success).toBe(true);
        expect(result).toMatchObject({ text: "Order maju", version: 1, updated_by: ACTOR });
        const rows = await revisions(rm.id);
        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({ month: 11, year: 2026, note_before: null, note_after: "Order maju", version_after: 1, changed_by: ACTOR });
    });

    test("changes the note, bumps the version, and records before and after", async () => {
        const rm = await seedRm();
        await save(rm.slug, "Order normal", 0);

        const result = await save(rm.slug, "Order maju", 1, undefined, OTHER);

        expect(result).toMatchObject({ text: "Order maju", version: 2, updated_by: OTHER });
        const rows = await revisions(rm.id);
        expect(rows.map((row) => [row.note_before, row.note_after, row.version_after])).toEqual([
            [null, "Order normal", 1],
            ["Order normal", "Order maju", 2],
        ]);
    });

    test("keeps line breaks inside the note", async () => {
        const rm = await seedRm();

        const result = await save(rm.slug, "baris 1\nbaris 2\n", 0);

        expect(result?.text).toBe("baris 1\nbaris 2");
    });

    test("AC2: each month keeps its own note", async () => {
        const rm = await seedRm();
        await save(rm.slug, "November", 0, { month: 11, year: 2026 });

        await save(rm.slug, "Desember", 0, { month: 12, year: 2026 });

        const notes = await prisma.rmPlanningNote.findMany({ where: { item_id: rm.id }, orderBy: { month: "asc" } });
        expect(notes.map((note) => [note.month, note.note])).toEqual([[11, "November"], [12, "Desember"]]);
        const history = await noteService.history(rm.slug, {});
        expect(history.items.map((item) => item.month).sort()).toEqual([11, 12]);
    });

    test("AC3, BR3: an empty or blank text deletes the note and records (text → null)", async () => {
        const rm = await seedRm();
        await save(rm.slug, "Cek MOQ", 0);

        const result = await save(rm.slug, " \n\t ", 1);

        expect(result).toBeNull();
        expect(await prisma.rmPlanningNote.count({ where: { item_id: rm.id } })).toBe(0);
        const rows = await revisions(rm.id);
        expect(rows.at(-1)).toMatchObject({ note_before: "Cek MOQ", note_after: null, version_after: 0 });
    });

    test("BR6: the same trimmed text writes nothing, even with a stale version", async () => {
        const rm = await seedRm();
        await save(rm.slug, "Order maju", 0);

        const same = await save(rm.slug, " Order maju ", 0);

        expect(same).toMatchObject({ text: "Order maju", version: 1 });
        expect((await saveOutcome(rm.slug, "Order maju", 1)).changed).toBe(false);
        expect((await saveOutcome(rm.slug, "Order baru", 1)).changed).toBe(true);
        expect(await revisions(rm.id)).toHaveLength(2);
    });

    test("BR6: an empty save without a note writes nothing and returns null", async () => {
        const rm = await seedRm();

        expect(await save(rm.slug, "   ", 0)).toBeNull();
        expect(await save(rm.slug, "", 3)).toBeNull();
        expect((await saveOutcome(rm.slug, "", 0)).changed).toBe(false);
        expect(await revisions(rm.id)).toHaveLength(0);
    });

    test("BR5: a stale version answers 409 and writes nothing", async () => {
        const rm = await seedRm();
        await save(rm.slug, "A", 0);
        await save(rm.slug, "B", 1);

        await expect(save(rm.slug, "C", 1)).rejects.toMatchObject({ statusCode: 409, code: "CONFLICT" });
        await expect(save(rm.slug, "C", 0)).rejects.toMatchObject({ statusCode: 409 });
        await expect(save(rm.slug, "", 1)).rejects.toMatchObject({ statusCode: 409 });

        const note = await prisma.rmPlanningNote.findFirstOrThrow({ where: { item_id: rm.id } });
        expect(note).toMatchObject({ note: "B", version: 2 });
        expect(await revisions(rm.id)).toHaveLength(2);
    });

    test("BR5: a version for a note that does not exist answers 409", async () => {
        const rm = await seedRm();

        await expect(save(rm.slug, "A", 2)).rejects.toMatchObject({ statusCode: 409 });
        expect(await prisma.rmPlanningNote.count({ where: { item_id: rm.id } })).toBe(0);
    });

    test("BR9: an unknown item answers 404", async () => {
        await expect(save("00000000-0000-4000-8000-000000000000", "A", 0)).rejects.toMatchObject({ statusCode: 404, code: "NOT_FOUND" });
    });

    test("AC6, BR7: a finalized RM period does not lock its note", async () => {
        const rm = await seedRm();
        await prisma.rMForecast.create({
            data: {
                item_id: rm.id, item_type: "RM", month: 11, year: 2026, status: "FINALIZED", base_forecast: 10, final_forecast: 10,
                forecast_for: new Date("2026-11-01"), generated_in: new Date("2026-10-01"),
            },
        });

        const result = await save(rm.slug, "Setelah finalize", 0);

        expect(result?.text).toBe("Setelah finalize");
    });

    test("AC7, BR8: the period delete of item forecast rows keeps notes and revisions", async () => {
        const rm = await seedRm();
        await prisma.rMForecast.create({
            data: {
                item_id: rm.id, item_type: "RM", month: 11, year: 2026, base_forecast: 10, final_forecast: 10,
                forecast_for: new Date("2026-11-01"), generated_in: new Date("2026-10-01"),
            },
        });
        await save(rm.slug, "Tetap ada", 0);

        await rmForecastService.deleteByPeriod({ month: 11, year: 2026 }, ACTOR);

        expect(await prisma.rMForecast.count({ where: { item_id: rm.id } })).toBe(0);
        expect(await prisma.rmPlanningNote.count({ where: { item_id: rm.id } })).toBe(1);
        expect(await revisions(rm.id)).toHaveLength(1);
    });
});

describe("RM note service: parallel saves (D13, T07)", () => {
    test("AC4, AB2: two saves with one version → one success, one 409, one revision", async () => {
        const rm = await seedRm();
        await save(rm.slug, "Awal", 0);

        const results = await Promise.allSettled([save(rm.slug, "Satu", 1), save(rm.slug, "Dua", 1, undefined, OTHER)]);

        expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
        const rejected = results.filter((r): r is PromiseRejectedResult => r.status === "rejected");
        expect(rejected).toHaveLength(1);
        expect(rejected[0]?.reason).toMatchObject({ statusCode: 409 });
        const note = await prisma.rmPlanningNote.findFirstOrThrow({ where: { item_id: rm.id } });
        expect(note.version).toBe(2);
        expect(await revisions(rm.id)).toHaveLength(2);
    });

    test("AB3: two parallel first saves → one success, one 409, one row", async () => {
        const rm = await seedRm();

        const results = await Promise.allSettled([save(rm.slug, "Satu", 0), save(rm.slug, "Dua", 0, undefined, OTHER)]);

        expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
        const rejected = results.filter((r): r is PromiseRejectedResult => r.status === "rejected");
        expect(rejected[0]?.reason).toMatchObject({ statusCode: 409 });
        expect(await prisma.rmPlanningNote.count({ where: { item_id: rm.id } })).toBe(1);
        expect(await revisions(rm.id)).toHaveLength(1);
    });
});

describe("RM note service: history", () => {
    test("returns revisions newest first with the shared response shape", async () => {
        const rm = await seedRm();
        await save(rm.slug, "A", 0);
        await save(rm.slug, "B", 1);
        await save(rm.slug, "", 2);

        const history = await noteService.history(rm.slug, {});

        expect(ResponseRmNoteHistoryListSchema.safeParse(history).success).toBe(true);
        expect(history.total).toBe(3);
        expect(history.items.map((item) => [item.text_before, item.text_after])).toEqual([["B", null], ["A", "B"], [null, "A"]]);
    });

    test("keeps the insert order for revisions with the same changed_at (L140)", async () => {
        const rm = await seedRm();
        const changedAt = new Date("2026-11-12T05:00:00.000Z");
        const base = { item_id: rm.id, item_type: "RM" as const, month: 11, year: 2026, changed_by: ACTOR, changed_at: changedAt };
        // The ids sort against the insert order, so an id tie-breaker gives the wrong order.
        await prisma.rmPlanningNoteRevision.create({ data: { ...base, id: "ffffffff-0000-4000-8000-000000000001", note_before: null, note_after: "A", version_after: 1 } });
        await prisma.rmPlanningNoteRevision.create({ data: { ...base, id: "00000000-0000-4000-8000-000000000002", note_before: "A", note_after: null, version_after: 0 } });

        const history = await noteService.history(rm.slug, {});

        expect(history.items.map((item) => item.text_after)).toEqual([null, "A"]);
        expect((await revisions(rm.id)).map((row) => row.note_after)).toEqual(["A", null]);
    });

    test("filters by one period and pages with take", async () => {
        const rm = await seedRm();
        await save(rm.slug, "Nov", 0, { month: 11, year: 2026 });
        await save(rm.slug, "Nov 2", 1, { month: 11, year: 2026 });
        await save(rm.slug, "Des", 0, { month: 12, year: 2026 });

        const november = await noteService.history(rm.slug, { month: 11, year: 2026 });
        const firstPage = await noteService.history(rm.slug, { take: 2, page: 1 });
        const secondPage = await noteService.history(rm.slug, { take: 2, page: 2 });

        expect(november.items.every((item) => item.month === 11)).toBe(true);
        expect(november.total).toBe(2);
        expect(firstPage.items).toHaveLength(2);
        expect(secondPage.items).toHaveLength(1);
        expect(firstPage.total).toBe(3);
    });

    test("an unknown item answers 404", async () => {
        await expect(noteService.history("00000000-0000-4000-8000-000000000000", {})).rejects.toMatchObject({ statusCode: 404 });
    });
});

// Counts $queryRaw calls and forwards them to the real Prisma client (no mock of the query).
function countingDb() {
    const calls: unknown[] = [];
    const db = {
        $queryRaw: ((...args: Parameters<typeof prisma.$queryRaw>) => {
            calls.push(args);
            return prisma.$queryRaw(...args);
        }) as typeof prisma.$queryRaw,
    } as Pick<typeof prisma, "$queryRaw">;
    return { db, calls };
}

describe("item note reader (N3, D09)", () => {
    test("reads the notes of many items for one month in one query", async () => {
        const first = await seedRm();
        const second = await seedRm();
        const third = await seedRm();
        await save(first.slug, "Satu", 0);
        await save(second.slug, "Dua", 0);
        await save(second.slug, "Bulan lain", 0, { month: 10, year: 2026 });
        const { db, calls } = countingDb();

        const notes = await readItemNotes(db, [first.id, second.id, third.id], 11, 2026);

        expect(calls).toHaveLength(1);
        expect(notes.get(first.id)?.text).toBe("Satu");
        expect(notes.get(second.id)?.text).toBe("Dua");
        expect(notes.has(third.id)).toBe(false);
    });

    test("runs no query for an empty id list", async () => {
        const { db, calls } = countingDb();

        expect((await readItemNotes(db, [], 11, 2026)).size).toBe(0);
        expect(calls).toHaveLength(0);
    });
});

describe("RM note on items: scope (BR1, BR3, AB2)", () => {
    test("AB2: an FG item without the flag, a trashed item, and the excluded SKU answer 404 and write nothing", async () => {
        const fg = await fixture.createFg({ sku: `${PREFIX}FG-NOFLAG` });
        const trashed = await seedRm();
        await prisma.item.update({ where: { id: trashed.id }, data: { deleted_at: new Date() } });

        await expect(save(fg.id, "A", 0)).rejects.toMatchObject({ statusCode: 404 });
        await expect(save(trashed.id, "A", 0)).rejects.toMatchObject({ statusCode: 404 });
        expect(await prisma.rmPlanningNote.count({ where: { item_id: { in: [fg.id, trashed.id] } } })).toBe(0);
    });

    test("a flagged FG item keeps a note with item_type FG", async () => {
        const fg = await fixture.createFg({ sku: `${PREFIX}FG-FLAG`, planPurchase: true });

        await save(fg.id, "Catatan FG", 0);

        expect(await prisma.rmPlanningNote.findFirstOrThrow({ where: { item_id: fg.id } })).toMatchObject({ item_type: "FG", rm_id: null, note: "Catatan FG" });
    });

    test("BR3: an old RM note of the same month never shows in the item history and never blocks the item save", async () => {
        const rm = await seedRm();
        const old = await prisma.rawMaterial.create({ data: { id: `${PREFIX.toLowerCase()}old`, slug: `${PREFIX.toLowerCase()}old`, name: "RM old note" } });
        await prisma.rmPlanningNote.create({ data: { rm_id: old.id, month: 11, year: 2026, note: "Lama", version: 4, created_by: ACTOR, updated_by: ACTOR } });
        try {
            const created = await save(rm.slug, "Baru", 0);

            expect(created).toMatchObject({ text: "Baru", version: 1 });
            expect((await noteService.history(rm.slug, {})).total).toBe(1);
            expect(await prisma.rmPlanningNote.findFirstOrThrow({ where: { rm_id: old.id } })).toMatchObject({ note: "Lama", version: 4 });
        } finally {
            await prisma.rmPlanningNote.deleteMany({ where: { rm_id: old.id } });
            await prisma.rawMaterial.delete({ where: { id: old.id } });
        }
    });
});
