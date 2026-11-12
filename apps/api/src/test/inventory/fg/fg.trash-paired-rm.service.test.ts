import { describe, test, expect, beforeEach, afterEach, afterAll, spyOn } from "bun:test";
import { Prisma } from "@prisma/client";
import { FG_PAIRED_RM_IN_USE, FGPairedRmInUseDetailsSchema, ResponseFGSchema } from "@erp/shared/inventory/fg/fg.schema";
import prisma from "../../../config/prisma.js";
import * as fgService from "../../../modules/application/inventory/fg/fg.service.js";
import * as rmService from "../../../modules/application/inventory/rm/rm.service.js";
import * as rmTrash from "../../../modules/application/inventory/shared/rm-trash.shared.js";
import * as prodevMember from "../../../modules/application/inventory/shared/prodev-member.shared.js";
import * as fgSheetQueue from "../../../queues/fg-sheet.queue.js";
import * as rmSheetQueue from "../../../modules/application/inventory/rm/sheet/sheet.queue.js";
import { givePairUnit } from "../../fixtures/pair-unit.js";

const ACTOR = "tpr.actor@test.local";
const fgSheetSpy = spyOn(fgSheetQueue, "enqueueFGSheetSync");
const rmSheetSpy = spyOn(rmSheetQueue, "enqueueRMSheetSync");

async function cleanup(): Promise<void> {
    await prisma.fGRecipe.deleteMany({ where: { fg: { code: { startsWith: "TPR-" } } } });
    await prisma.rmAnchorGroup.deleteMany({ where: { name: { startsWith: "TPR-" } } });
    await prisma.rawMaterial.deleteMany({ where: { slug: { startsWith: "tpr-" } } });
    await prisma.finishGood.deleteMany({ where: { code: { startsWith: "TPR-" } } });
}

beforeEach(async () => {
    await cleanup();
    fgSheetSpy.mockClear();
    fgSheetSpy.mockImplementation(async () => {});
    rmSheetSpy.mockClear();
    rmSheetSpy.mockImplementation(async () => {});
});

afterEach(cleanup);

afterAll(() => {
    fgSheetSpy.mockRestore();
    rmSheetSpy.mockRestore();
});

async function createFG(code: string, deleted = false): Promise<{ id: string; slug: string; code: string }> {
    return prisma.finishGood.create({
        data: { code, slug: code.toLowerCase(), name: `FG ${code}`, deleted_at: deleted ? new Date() : null },
        select: { id: true, slug: true, code: true },
    });
}

async function createRM(slug: string, pairedFgId: string | null, deleted = false): Promise<{ id: string; slug: string }> {
    return prisma.rawMaterial.create({
        data: { slug, name: `RM ${slug}`, barcode: `BC-${slug}`, unit_id: pairedFgId ? await givePairUnit(pairedFgId) : null, paired_fg_id: pairedFgId, deleted_at: deleted ? new Date() : null },
        select: { id: true, slug: true },
    });
}

async function addRecipe(fgId: string, rmId: string): Promise<void> {
    await prisma.fGRecipe.create({ data: { fg_id: fgId, items: { create: [{ rm_id: rmId, quantity: 1 }] } } });
}

async function catchError(run: Promise<unknown>): Promise<unknown> {
    try {
        await run;
    } catch (err) {
        return err;
    }
    throw new Error("expected a rejection");
}

async function lockWaiters(): Promise<number> {
    const [row] = await prisma.$queryRaw<Array<{ waiting: number }>>`
        SELECT COUNT(*)::int AS waiting FROM pg_stat_activity
        WHERE datname = current_database() AND wait_event_type = 'Lock'`;
    return row?.waiting ?? 0;
}

async function waitUntil(done: () => Promise<boolean>): Promise<void> {
    for (let attempt = 0; attempt < 250; attempt += 1) {
        if (await done()) return;
        await Bun.sleep(20);
    }
    throw new Error("race setup timed out");
}

describe("fgService.softDelete with a paired RM", () => {
    test("trashes the live paired RM with the FG", async () => {
        const fg = await createFG("TPR-A");
        const rm = await createRM("tpr-rm-a", fg.id);

        const result = await fgService.softDelete(fg.slug, ACTOR);

        expect(result).toEqual({
            fg_code: "TPR-A",
            slug: fg.slug,
            paired_rm: { id: rm.id, slug: rm.slug, barcode: "BC-tpr-rm-a", name: "RM tpr-rm-a" },
            released_rm: null,
            removed_anchor_group_item: null,
        });
        const rmRow = await prisma.rawMaterial.findUniqueOrThrow({ where: { id: rm.id } });
        expect(rmRow.deleted_at).not.toBeNull();
        expect(rmRow.updated_by).toBe(ACTOR);
        const fgRow = await prisma.finishGood.findUniqueOrThrow({ where: { id: fg.id } });
        expect(fgRow.deleted_at).not.toBeNull();
    });

    for (const role of ["MEMBER", "ANCHOR"] as const) {
        test(`removes the paired RM from its anchor group when its role is ${role}`, async () => {
            const fg = await createFG("TPR-AG");
            const rm = await createRM("tpr-rm-ag", fg.id);
            const other = await createRM("tpr-rm-ag-other", null);
            await prisma.rmAnchorGroup.create({
                data: {
                    name: `TPR-GROUP-${role}`, anchor_unit_label: "pack", units_per_pack: 10, stock_per_anchor_unit: 1,
                    items: {
                        create: role === "MEMBER"
                            ? [{ rm_id: other.id, role: "ANCHOR" }, { rm_id: rm.id, role: "MEMBER", yield_per_anchor_unit: 2 }]
                            : [{ rm_id: rm.id, role: "ANCHOR" }, { rm_id: other.id, role: "MEMBER", yield_per_anchor_unit: 2 }],
                    },
                },
            });

            const result = await fgService.softDelete(fg.slug, ACTOR);

            expect(result.removed_anchor_group_item).toEqual({
                group_name: `TPR-GROUP-${role}`,
                role,
                yield_per_anchor_unit: role === "MEMBER" ? 2 : null,
            });
            expect(await prisma.rmAnchorGroupItem.count({ where: { rm_id: rm.id } })).toBe(0);
            expect(await prisma.rmAnchorGroupItem.count({ where: { rm_id: other.id } })).toBe(1);
        });
    }

    test("deletes only the FG when the paired RM is already in trash", async () => {
        const fg = await createFG("TPR-B");
        const rm = await createRM("tpr-rm-b", fg.id, true);
        const before = await prisma.rawMaterial.findUniqueOrThrow({ where: { id: rm.id } });

        const result = await fgService.softDelete(fg.slug, ACTOR);

        expect(result.paired_rm).toBeNull();
        const after = await prisma.rawMaterial.findUniqueOrThrow({ where: { id: rm.id } });
        expect(after.deleted_at).toEqual(before.deleted_at);
        expect(after.updated_by).toBe(before.updated_by);
        expect(rmSheetSpy).not.toHaveBeenCalled();
    });

    test("deletes an FG that has no paired RM", async () => {
        const fg = await createFG("TPR-C");

        const result = await fgService.softDelete(fg.slug, ACTOR);

        expect(result.paired_rm).toBeNull();
        expect(result.removed_anchor_group_item).toBeNull();
    });

    test("does not block on the FG's own recipe that holds its paired RM", async () => {
        const fg = await createFG("TPR-D");
        const rm = await createRM("tpr-rm-d", fg.id);
        await addRecipe(fg.id, rm.id);

        const result = await fgService.softDelete(fg.slug, ACTOR);

        expect(result.paired_rm?.slug).toBe(rm.slug);
    });

    test("refuses with 409 FG_PAIRED_RM_IN_USE when another live FG uses the RM, and writes nothing", async () => {
        const fg = await createFG("TPR-E");
        const rm = await createRM("tpr-rm-e", fg.id);
        const userB = await createFG("TPR-E-USER-B");
        const userA = await createFG("TPR-E-USER-A");
        await addRecipe(userB.id, rm.id);
        await addRecipe(userA.id, rm.id);
        const group = await prisma.rmAnchorGroup.create({
            data: { name: "TPR-GROUP-E", anchor_unit_label: "pack", units_per_pack: 10, stock_per_anchor_unit: 1, items: { create: [{ rm_id: rm.id, role: "ANCHOR" }] } },
        });

        const err = await catchError(fgService.softDelete(fg.slug, ACTOR));

        expect(err).toMatchObject({ statusCode: 409, code: FG_PAIRED_RM_IN_USE });
        const details = FGPairedRmInUseDetailsSchema.parse((err as { details: unknown }).details);
        expect(details).toEqual({ rm_slug: rm.slug, fg_codes: ["TPR-E-USER-A", "TPR-E-USER-B"], total: 2 });
        expect((err as Error).message).toBe(
            'RM pasangan "RM tpr-rm-e" dipakai di resep FG lain: TPR-E-USER-A, TPR-E-USER-B. Hapus RM dari resep itu dulu.',
        );
        expect((await prisma.finishGood.findUniqueOrThrow({ where: { id: fg.id } })).deleted_at).toBeNull();
        expect((await prisma.rawMaterial.findUniqueOrThrow({ where: { id: rm.id } })).deleted_at).toBeNull();
        expect(await prisma.rmAnchorGroupItem.count({ where: { group_id: group.id } })).toBe(1);
        expect(fgSheetSpy).not.toHaveBeenCalled();
        expect(rmSheetSpy).not.toHaveBeenCalled();
    });

    test("lists the first 20 sorted codes and counts the rest", async () => {
        const fg = await createFG("TPR-F");
        const rm = await createRM("tpr-rm-f", fg.id);
        const codes = Array.from({ length: 21 }, (_, i) => `TPR-F-USER-${String(i).padStart(2, "0")}`);
        await prisma.finishGood.createMany({ data: codes.map((code) => ({ code, slug: code.toLowerCase(), name: code })) });
        const users = await prisma.finishGood.findMany({ where: { code: { in: codes } }, select: { id: true } });
        await prisma.fGRecipe.createMany({ data: users.map((user) => ({ fg_id: user.id })) });
        await prisma.fGRecipeItem.createMany({ data: users.map((user) => ({ fg_id: user.id, rm_id: rm.id, quantity: 1 })) });

        const err = await catchError(fgService.softDelete(fg.slug, ACTOR));

        const details = FGPairedRmInUseDetailsSchema.parse((err as { details: unknown }).details);
        expect(details.fg_codes).toEqual(codes.slice(0, 20));
        expect(details.total).toBe(21);
        expect((err as Error).message).toEndWith(`${codes[19]} (dan 1 lainnya). Hapus RM dari resep itu dulu.`);
    });

    test("does not block on a trashed FG whose recipe uses the RM", async () => {
        const fg = await createFG("TPR-G");
        const rm = await createRM("tpr-rm-g", fg.id);
        const trashedUser = await createFG("TPR-G-USER", true);
        await addRecipe(trashedUser.id, rm.id);

        const result = await fgService.softDelete(fg.slug, ACTOR);

        expect(result.paired_rm?.slug).toBe(rm.slug);
    });

    test("waits for a recipe save of another FG that holds the RM, then answers 409", async () => {
        const fg = await createFG("TPR-H");
        const rm = await createRM("tpr-rm-h", fg.id);
        const user = await createFG("TPR-H-USER");
        let release!: () => void;
        const released = new Promise<void>((resolve) => { release = resolve; });
        let taken!: () => void;
        const lockTaken = new Promise<void>((resolve) => { taken = resolve; });
        // The recipe save shape (recipe.service.ts): FG row FOR UPDATE, then the RM rows FOR SHARE, then the items.
        const recipeSave = prisma.$transaction(async (tx) => {
            await tx.$queryRaw`SELECT id FROM finish_goods WHERE id = ${user.id} FOR UPDATE`;
            await tx.$queryRaw`SELECT id FROM raw_materials WHERE id = ${rm.id} FOR SHARE`;
            await tx.fGRecipe.create({ data: { fg_id: user.id, items: { create: [{ rm_id: rm.id, quantity: 1 }] } } });
            taken();
            await released;
        }, { timeout: 20_000 });
        await lockTaken;

        const deletion = fgService.softDelete(fg.slug, ACTOR).then(() => null, (err: unknown) => err);
        await waitUntil(async () => (await lockWaiters()) >= 1);
        release();
        await recipeSave;
        const err = await deletion;

        expect(err).toMatchObject({ statusCode: 409, code: FG_PAIRED_RM_IN_USE });
        expect((await prisma.finishGood.findUniqueOrThrow({ where: { id: fg.id } })).deleted_at).toBeNull();
        expect((await prisma.rawMaterial.findUniqueOrThrow({ where: { id: rm.id } })).deleted_at).toBeNull();
    });

    test("enqueues the FG and the RM sheet deletes after commit", async () => {
        const fg = await createFG("TPR-I");
        const rm = await createRM("tpr-rm-i", fg.id);

        await fgService.softDelete(fg.slug, ACTOR);

        expect(fgSheetSpy).toHaveBeenCalledTimes(1);
        expect(fgSheetSpy).toHaveBeenCalledWith({ action: "delete", fgId: fg.id });
        expect(rmSheetSpy).toHaveBeenCalledTimes(1);
        expect(rmSheetSpy).toHaveBeenCalledWith({ action: "delete", rawMaterialId: rm.id, slug: rm.slug });
    });

    test("answers 409 instead of 500 when Postgres aborts the transaction as a deadlock", async () => {
        const fg = await createFG("TPR-J");
        const deadlock = new Prisma.PrismaClientKnownRequestError("Raw query failed", {
            code: "P2010",
            clientVersion: Prisma.prismaVersion.client,
            meta: { driverAdapterError: { cause: { originalCode: "40P01" } } },
        });
        // A query inside the transaction fails the way Postgres reports a deadlock victim.
        const guardSpy = spyOn(prodevMember, "assertNotOpenProdevMember").mockRejectedValueOnce(deadlock);

        try {
            await expect(fgService.softDelete(fg.slug, ACTOR)).rejects.toMatchObject({ statusCode: 409, message: "Data sedang diproses. Coba lagi." });
        } finally {
            guardSpy.mockRestore();
        }
        expect((await prisma.finishGood.findUniqueOrThrow({ where: { id: fg.id } })).deleted_at).toBeNull();
    });
});

describe("fgService.softDelete with trashPairedRm false (README TD1–TD4)", () => {
    test("trashes only the FG, keeps the RM live, and releases the pair (AC20)", async () => {
        const fg = await createFG("TPR-R1");
        const rm = await createRM("tpr-rm-r1", fg.id);

        const result = await fgService.softDelete(fg.slug, ACTOR, { trashPairedRm: false });

        expect(result.paired_rm).toBeNull();
        expect(result.released_rm).toEqual({ id: rm.id, slug: rm.slug, barcode: "BC-tpr-rm-r1", name: "RM tpr-rm-r1" });
        const rmRow = await prisma.rawMaterial.findUniqueOrThrow({ where: { id: rm.id } });
        expect(rmRow).toMatchObject({ deleted_at: null, paired_fg_id: null, updated_by: ACTOR });
        expect((await prisma.finishGood.findUniqueOrThrow({ where: { id: fg.id } })).deleted_at).not.toBeNull();
        expect(rmSheetSpy).toHaveBeenCalledWith({ action: "upsert", rawMaterialId: rm.id });
    });

    test("releases a trashed paired RM and keeps it in trash", async () => {
        const fg = await createFG("TPR-R2");
        const rm = await createRM("tpr-rm-r2", fg.id, true);

        const result = await fgService.softDelete(fg.slug, ACTOR, { trashPairedRm: false });

        expect(result.released_rm?.id).toBe(rm.id);
        const rmRow = await prisma.rawMaterial.findUniqueOrThrow({ where: { id: rm.id } });
        expect(rmRow.paired_fg_id).toBeNull();
        expect(rmRow.deleted_at).not.toBeNull();
    });

    test("does not refuse when another live FG uses the RM in its recipe (AB25)", async () => {
        const fg = await createFG("TPR-R3");
        const rm = await createRM("tpr-rm-r3", fg.id);
        const user = await createFG("TPR-R3-USER");
        await addRecipe(user.id, rm.id);

        const result = await fgService.softDelete(fg.slug, ACTOR, { trashPairedRm: false });

        expect(result.released_rm?.id).toBe(rm.id);
        expect((await prisma.rawMaterial.findUniqueOrThrow({ where: { id: rm.id } })).deleted_at).toBeNull();
    });

    test("takes the released RM out of its anchor group", async () => {
        const fg = await createFG("TPR-R4");
        const rm = await createRM("tpr-rm-r4", fg.id);
        const other = await createRM("tpr-rm-r4-other", null);
        await prisma.rmAnchorGroup.create({
            data: {
                name: "TPR-GROUP-RELEASE", anchor_unit_label: "pack", units_per_pack: 10, stock_per_anchor_unit: 1,
                items: { create: [{ rm_id: other.id, role: "ANCHOR" }, { rm_id: rm.id, role: "MEMBER", yield_per_anchor_unit: 2 }] },
            },
        });

        const result = await fgService.softDelete(fg.slug, ACTOR, { trashPairedRm: false });

        expect(result.removed_anchor_group_item).toEqual({ group_name: "TPR-GROUP-RELEASE", role: "MEMBER", yield_per_anchor_unit: 2 });
        expect(await prisma.rmAnchorGroupItem.count({ where: { rm_id: rm.id } })).toBe(0);
    });

    test("an FG without a paired RM goes to trash with released_rm null", async () => {
        const fg = await createFG("TPR-R5");

        const result = await fgService.softDelete(fg.slug, ACTOR, { trashPairedRm: false });

        expect(result.released_rm).toBeNull();
        expect(result.paired_rm).toBeNull();
    });

    test("the default keeps T1: the paired RM goes to trash with the FG", async () => {
        const fg = await createFG("TPR-R6");
        const rm = await createRM("tpr-rm-r6", fg.id);

        const result = await fgService.softDelete(fg.slug, ACTOR);

        expect(result.paired_rm?.id).toBe(rm.id);
        expect(result.released_rm).toBeNull();
    });

    test("a restore after a release restores only the FG (TD3)", async () => {
        const fg = await createFG("TPR-R7");
        const rm = await createRM("tpr-rm-r7", fg.id);
        await fgService.softDelete(fg.slug, ACTOR, { trashPairedRm: false });

        const result = await fgService.restore(fg.slug, ACTOR);

        expect(result.restored_rm).toBeNull();
        expect(result.fg.paired_rm).toBeNull();
        expect((await prisma.rawMaterial.findUniqueOrThrow({ where: { id: rm.id } })).paired_fg_id).toBeNull();
    });
});

describe("fgService.restore with a paired RM", () => {
    test("restores the trashed paired RM with the FG", async () => {
        const fg = await createFG("TPR-R1");
        const rm = await createRM("tpr-rm-r1", fg.id);
        await fgService.softDelete(fg.slug, ACTOR);

        const result = await fgService.restore(fg.slug, ACTOR);

        expect(ResponseFGSchema.parse(result.fg).paired_rm).toEqual({ slug: rm.slug, barcode: "BC-tpr-rm-r1", name: "RM tpr-rm-r1", is_deleted: false });
        expect(result.fg.deleted_at).toBeNull();
        expect(result.restored_rm).toEqual({ id: rm.id, barcode: "BC-tpr-rm-r1" });
        expect((await prisma.rawMaterial.findUniqueOrThrow({ where: { id: rm.id } })).deleted_at).toBeNull();
    });

    test("restores a paired RM that a direct RM delete trashed", async () => {
        const fg = await createFG("TPR-R2", true);
        const rm = await createRM("tpr-rm-r2", fg.id);
        await rmService.softDelete(rm.slug, "rm.user@test.local");

        const result = await fgService.restore(fg.slug, ACTOR);

        expect(result.restored_rm?.id).toBe(rm.id);
        const rmRow = await prisma.rawMaterial.findUniqueOrThrow({ where: { id: rm.id } });
        expect(rmRow.deleted_at).toBeNull();
        expect(rmRow.updated_by).toBe(ACTOR);
    });

    test("restores only the FG when the paired RM is live", async () => {
        const fg = await createFG("TPR-R3", true);
        await createRM("tpr-rm-r3", fg.id);

        const result = await fgService.restore(fg.slug, ACTOR);

        expect(result.restored_rm).toBeNull();
        expect(result.fg.paired_rm?.is_deleted).toBe(false);
        expect(rmSheetSpy).not.toHaveBeenCalled();
    });

    test("restores an FG that has no paired RM", async () => {
        const fg = await createFG("TPR-R4", true);

        const result = await fgService.restore(fg.slug, ACTOR);

        expect(result.restored_rm).toBeNull();
        expect(result.fg.paired_rm).toBeNull();
    });

    test("answers 404 for a live or missing FG", async () => {
        const fg = await createFG("TPR-R5");

        await expect(fgService.restore(fg.slug, ACTOR)).rejects.toMatchObject({ statusCode: 404 });
        await expect(fgService.restore("tpr-missing", ACTOR)).rejects.toMatchObject({ statusCode: 404 });
    });

    test("rolls back the FG restore when the RM restore fails", async () => {
        const fg = await createFG("TPR-R6", true);
        const rm = await createRM("tpr-rm-r6", fg.id, true);
        const restoreSpy = spyOn(rmTrash, "restoreRawMaterial").mockRejectedValueOnce(new Error("rm restore failed"));

        try {
            await expect(fgService.restore(fg.slug, ACTOR)).rejects.toThrow("rm restore failed");
        } finally {
            restoreSpy.mockRestore();
        }

        expect((await prisma.finishGood.findUniqueOrThrow({ where: { id: fg.id } })).deleted_at).not.toBeNull();
        expect((await prisma.rawMaterial.findUniqueOrThrow({ where: { id: rm.id } })).deleted_at).not.toBeNull();
        expect(fgSheetSpy).not.toHaveBeenCalled();
    });

    test("enqueues the FG and the RM sheet upserts after commit", async () => {
        const fg = await createFG("TPR-R7", true);
        const rm = await createRM("tpr-rm-r7", fg.id, true);

        await fgService.restore(fg.slug, ACTOR);

        expect(fgSheetSpy).toHaveBeenCalledWith({ action: "upsert", fgId: fg.id });
        expect(rmSheetSpy).toHaveBeenCalledWith({ action: "upsert", rawMaterialId: rm.id });
    });
});

describe("fgService.list and detail with a paired RM", () => {
    test("each row carries its paired RM, with is_deleted", async () => {
        const live = await createFG("TPR-L-1");
        const trashed = await createFG("TPR-L-2");
        await createFG("TPR-L-3");
        await createRM("tpr-rm-l-1", live.id);
        await createRM("tpr-rm-l-2", trashed.id, true);

        const many = await fgService.list({ search: "TPR-L-", page: 1, take: 20, sortBy: "code", sortOrder: "asc" });
        const one = await fgService.list({ search: "TPR-L-2", page: 1, take: 20, sortBy: "code", sortOrder: "asc" });

        const byCode = new Map(many.items.map((item) => [item.code, ResponseFGSchema.parse(item).paired_rm]));
        expect(byCode.get("TPR-L-1")).toEqual({ slug: "tpr-rm-l-1", barcode: "BC-tpr-rm-l-1", name: "RM tpr-rm-l-1", is_deleted: false });
        expect(byCode.get("TPR-L-2")).toEqual({ slug: "tpr-rm-l-2", barcode: "BC-tpr-rm-l-2", name: "RM tpr-rm-l-2", is_deleted: true });
        expect(byCode.get("TPR-L-3")).toBeNull();
        expect(one.items.map((item) => item.paired_rm?.slug)).toEqual(["tpr-rm-l-2"]);
    });

    test("detail carries the paired RM", async () => {
        const fg = await createFG("TPR-L-4");
        await createRM("tpr-rm-l-4", fg.id);

        const result = await fgService.detail(fg.slug);

        expect(result.paired_rm).toEqual({ slug: "tpr-rm-l-4", barcode: "BC-tpr-rm-l-4", name: "RM tpr-rm-l-4", is_deleted: false });
    });
});
