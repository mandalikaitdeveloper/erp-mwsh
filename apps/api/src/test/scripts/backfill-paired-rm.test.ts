import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../config/prisma.js";
import { applyBackfill, planBackfill } from "../../../scripts/backfill-paired-rm.js";
import { givePairUnit, pairTestUnitId } from "../fixtures/pair-unit.js";

const RM_PREFIX = "BFPR-";
const FG_PREFIX = "BFPR-";

async function cleanup(): Promise<void> {
    await prisma.rmAnchorGroup.deleteMany({ where: { name: { startsWith: "BFPR group" } } });
    await prisma.rawMaterial.deleteMany({ where: { barcode: { startsWith: RM_PREFIX } } });
    await prisma.finishGood.deleteMany({ where: { code: { startsWith: FG_PREFIX } } });
}
beforeEach(cleanup);
afterEach(cleanup);

let counter = 0;
async function createFg(code: string, options: { deleted?: boolean } = {}) {
    counter += 1;
    return prisma.finishGood.create({
        data: { code, slug: `bfpr-fg-${counter}`, name: `BFPR FG ${counter}`, is_others: false, status: "ACTIVE", unit_id: await pairTestUnitId(), deleted_at: options.deleted ? new Date() : null },
    });
}
async function createRm(barcode: string, options: { others?: boolean; deleted?: boolean; pairedFgId?: string } = {}) {
    counter += 1;
    return prisma.rawMaterial.create({
        data: {
            barcode, slug: `bfpr-rm-${counter}`, name: `BFPR RM ${counter}`,
            is_others: options.others ?? false, deleted_at: options.deleted ? new Date() : null, unit_id: await pairTestUnitId(), paired_fg_id: options.pairedFgId ?? null,
        },
    });
}
const pairedOf = async (rmId: string) => (await prisma.rawMaterial.findUniqueOrThrow({ where: { id: rmId } })).paired_fg_id;
const mine = (plan: Awaited<ReturnType<typeof planBackfill>>) => ({
    pairs: plan.pairs.filter((pair) => pair.code.startsWith(RM_PREFIX)),
    skipped: plan.skipped.filter((entry) => entry.code.startsWith(RM_PREFIX)),
});

describe("planBackfill", () => {
    test("matches an RM and an FG with the same code, ignoring case and spaces", async () => {
        const fg = await createFg("BFPR-KTL-1");
        const rm = await createRm(" bfpr-ktl-1 ");

        const plan = mine(await planBackfill(prisma));

        expect(plan.pairs).toEqual([expect.objectContaining({ rm_id: rm.id, fg_id: fg.id })]);
    });

    test("skips deleted, Others, already paired, grouped, and ambiguous candidates and says why", async () => {
        const deletedFg = await createFg("BFPR-DELFG", { deleted: true });
        await createRm("BFPR-DELFG");
        await createFg("BFPR-OTH");
        await createRm("BFPR-OTH", { others: true });
        await createFg("BFPR-DELRM");
        await createRm("BFPR-DELRM", { deleted: true });
        const takenFg = await createFg("BFPR-TAKEN");
        await createRm("BFPR-TAKEN");
        await createRm("BFPR-OWNER", { pairedFgId: takenFg.id });
        const pairedFg = await createFg("BFPR-PAIRED");
        await createRm("BFPR-PAIRED", { pairedFgId: pairedFg.id });
        await createFg("BFPR-GRP");
        const grouped = await createRm("BFPR-GRP");
        const anchor = await createRm("BFPR-ANCHOR");
        await prisma.rmAnchorGroup.create({
            data: {
                name: "BFPR group", anchor_unit_label: "lembar", units_per_pack: 1, stock_per_anchor_unit: 1,
                items: { create: [{ rm_id: anchor.id, role: "ANCHOR" }, { rm_id: grouped.id, role: "MEMBER", yield_per_anchor_unit: 1 }] },
            },
        });
        await createFg("BFPR-AMB");
        await createFg("bfpr-amb");
        await createRm("BFPR-AMB");

        const plan = mine(await planBackfill(prisma));

        expect(plan.pairs).toEqual([]);
        const reasons = new Map(plan.skipped.map((entry) => [entry.code, entry.reason]));
        expect(reasons.get("BFPR-DELFG")).toBeDefined();
        expect(reasons.get("BFPR-OTH")).toBeDefined();
        expect(reasons.get("BFPR-DELRM")).toBeDefined();
        expect(reasons.get("BFPR-TAKEN")).toBeDefined();
        expect(reasons.get("BFPR-PAIRED")).toBeDefined();
        expect(reasons.get("BFPR-GRP")).toBeDefined();
        expect(reasons.get("BFPR-AMB")).toMatch(/lebih dari satu|ambiguous/i);
        expect(deletedFg.deleted_at).not.toBeNull();
    });
});

describe("planBackfill: pair units (FG README P11, plan N13)", () => {
    test("skips a candidate whose FG and RM units differ or are empty, and says why", async () => {
        const other = (await prisma.unit.create({ data: { slug: "bfpr-other-unit", name: "BFPR Other" } })).id;
        try {
            await createFg("BFPR-UNITDIFF");
            const diffRm = await createRm("BFPR-UNITDIFF");
            await prisma.rawMaterial.update({ where: { id: diffRm.id }, data: { unit_id: other } });
            await createFg("BFPR-UNITNONE");
            const noneRm = await createRm("BFPR-UNITNONE");
            await prisma.rawMaterial.update({ where: { id: noneRm.id }, data: { unit_id: null } });
            await createFg("BFPR-UNITSAME");
            await createRm("BFPR-UNITSAME");

            const plan = mine(await planBackfill(prisma));

            expect(plan.pairs.map((pair) => pair.code)).toEqual(["BFPR-UNITSAME"]);
            expect(plan.skipped.filter((entry) => entry.code.startsWith("BFPR-UNIT"))).toEqual([
                { code: "BFPR-UNITDIFF", reason: "Unit FG dan RM berbeda atau kosong" },
                { code: "BFPR-UNITNONE", reason: "Unit FG dan RM berbeda atau kosong" },
            ]);
        } finally {
            await cleanup();
            await prisma.unit.deleteMany({ where: { slug: "bfpr-other-unit" } });
        }
    });

    test("apply skips a pair whose unit changed after the plan and still writes the other pairs", async () => {
        const other = (await prisma.unit.create({ data: { slug: "bfpr-other-unit", name: "BFPR Other" } })).id;
        try {
            await createFg("BFPR-LATEUNIT");
            const lateRm = await createRm("BFPR-LATEUNIT");
            const okFg = await createFg("BFPR-LATEOK");
            const okRm = await createRm("BFPR-LATEOK");
            const plan = await planBackfill(prisma);
            await prisma.rawMaterial.update({ where: { id: lateRm.id }, data: { unit_id: other } });

            const result = await applyBackfill(prisma, plan, { apply: true });

            expect(result.guarded).toBeGreaterThanOrEqual(1);
            expect(await pairedOf(lateRm.id)).toBeNull();
            expect(await pairedOf(okRm.id)).toBe(okFg.id);
        } finally {
            await cleanup();
            await prisma.unit.deleteMany({ where: { slug: "bfpr-other-unit" } });
        }
    });
});

describe("planBackfill: unmatched", () => {
    test("C10: an RM without an FG of the same code is reported as unmatched", async () => {
        await createRm("BFPR-LONELY");
        await createRm("BFPR-DELETED-LONELY", { deleted: true });
        await createRm("BFPR-OTHERS-LONELY", { others: true });
        const paired = await createFg("BFPR-ALREADY");
        await createRm("BFPR-ALREADY-RM", { pairedFgId: paired.id });

        const plan = mine(await planBackfill(prisma));

        expect(plan.pairs).toEqual([]);
        const reasons = new Map(plan.skipped.map((entry) => [entry.code, entry.reason]));
        expect(reasons.get("BFPR-LONELY")).toBe("unmatched");
        expect(reasons.has("BFPR-DELETED-LONELY")).toBe(false);
        expect(reasons.has("BFPR-OTHERS-LONELY")).toBe(false);
        expect(reasons.has("BFPR-ALREADY-RM")).toBe(false);
    });
});

describe("applyBackfill", () => {
    test("a dry run writes 0 rows", async () => {
        await createFg("BFPR-DRY");
        const rm = await createRm("BFPR-DRY");

        const result = await applyBackfill(prisma, await planBackfill(prisma), { apply: false });

        expect(result.updated).toBe(0);
        expect(await pairedOf(rm.id)).toBeNull();
    });

    test("apply pairs the RM and the FG", async () => {
        const fg = await createFg("BFPR-APPLY");
        const rm = await createRm("BFPR-APPLY");

        const result = await applyBackfill(prisma, await planBackfill(prisma), { apply: true });

        expect(result.updated).toBeGreaterThanOrEqual(1);
        expect(await pairedOf(rm.id)).toBe(fg.id);
    });

    test("C6: apply rechecks every candidate rule when eligibility changes between plan and apply", async () => {
        const cases = {
            others: async (rm: { id: string }) => { await prisma.rawMaterial.update({ where: { id: rm.id }, data: { is_others: true } }); },
            rmDeleted: async (rm: { id: string }) => { await prisma.rawMaterial.update({ where: { id: rm.id }, data: { deleted_at: new Date() } }); },
            fgDeleted: async (_rm: { id: string }, fg: { id: string }) => { await prisma.finishGood.update({ where: { id: fg.id }, data: { deleted_at: new Date() } }); },
            codeChanged: async (rm: { id: string }) => { await prisma.rawMaterial.update({ where: { id: rm.id }, data: { barcode: "BFPR-CHANGED" } }); },
            ambiguous: async (_rm: { id: string }) => { await createFg("bfpr-case-ambiguous"); },
            grouped: async (rm: { id: string }) => {
                const anchor = await createRm("BFPR-CASE-ANCHOR");
                await prisma.rmAnchorGroup.create({
                    data: {
                        name: "BFPR group case", anchor_unit_label: "lembar", units_per_pack: 1, stock_per_anchor_unit: 1,
                        items: { create: [{ rm_id: anchor.id, role: "ANCHOR" }, { rm_id: rm.id, role: "MEMBER", yield_per_anchor_unit: 1 }] },
                    },
                });
            },
        };
        const prepared = [];
        for (const [name, change] of Object.entries(cases)) {
            const code = `BFPR-CASE-${name.toUpperCase()}`;
            const fg = await createFg(code);
            const rm = await createRm(code);
            prepared.push({ name, rm, fg, change });
        }
        const plan = await planBackfill(prisma);
        expect(mine(plan).pairs.map((pair) => pair.code).sort()).toEqual(prepared.map((item) => `BFPR-CASE-${item.name.toUpperCase()}`).sort());
        for (const item of prepared) await item.change(item.rm, item.fg);

        const result = await applyBackfill(prisma, plan, { apply: true });

        for (const item of prepared) expect([item.name, await pairedOf(item.rm.id)]).toEqual([item.name, null]);
        expect(result.guarded).toBeGreaterThanOrEqual(prepared.length);
    });

    test("apply recheck: an RM paired after the plan is not overwritten (paired_fg_id IS NULL guard)", async () => {
        await createFg("BFPR-RACE");
        const rm = await createRm("BFPR-RACE");
        const other = await createFg("BFPR-OTHERFG");
        const plan = await planBackfill(prisma);
        await prisma.rawMaterial.update({ where: { id: rm.id }, data: { unit_id: await givePairUnit(other.id), paired_fg_id: other.id } });

        const result = await applyBackfill(prisma, plan, { apply: true });

        expect(await pairedOf(rm.id)).toBe(other.id);
        expect(result.guarded).toBeGreaterThanOrEqual(1);
    });
});
