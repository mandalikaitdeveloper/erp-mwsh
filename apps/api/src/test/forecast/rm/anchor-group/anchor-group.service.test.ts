import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import prisma from "../../../../config/prisma.js";
import { fx } from "../rm-item.fixture.js";
import * as anchorGroupService from "../../../../modules/application/forecast/rm/anchor-group/anchor-group.service.js";
import type { RequestRmAnchorGroupDTO } from "../../../../modules/application/forecast/rm/anchor-group/anchor-group.schema.js";
import { givePairUnit } from "../../../fixtures/pair-unit.js";

const ACTOR = "anchor-group-service@test.local";
const RM_PREFIX = "AGS-";
const FG_PREFIX = "AGSFG-";
const GROUP_PREFIX = "AGS group";

async function cleanup(): Promise<void> {
    await prisma.rmAnchorGroup.deleteMany({ where: { name: { startsWith: GROUP_PREFIX } } });
    await prisma.fGRecipeItem.deleteMany({ where: { recipe: { fg: { item: { sku: { startsWith: FG_PREFIX } } } } } });
    await prisma.fGRecipeItem.deleteMany({ where: { rm: { item: { sku: { startsWith: RM_PREFIX } } } } });
    await prisma.fGRecipe.deleteMany({ where: { fg: { item: { sku: { startsWith: FG_PREFIX } } } } });
    await fx.rawMaterial.deleteMany({ where: { barcode: { startsWith: RM_PREFIX } } });
    await fx.finishGood.deleteMany({ where: { code: { startsWith: FG_PREFIX } } });
}
beforeEach(cleanup);
afterEach(cleanup);

let counter = 0;
const next = () => (counter += 1);

async function createFg(options: { deleted?: boolean } = {}) {
    const n = next();
    return fx.finishGood.create({
        data: {
            code: `${FG_PREFIX}${n}`,
            slug: `${FG_PREFIX}${n}`.toLowerCase(),
            name: `AGS FG ${n}`,
            is_others: false,
            status: "ACTIVE",
            deleted_at: options.deleted ? new Date() : null,
            updated_by: ACTOR,
        },
    });
}

async function createRm(options: { pairedFgId?: string; others?: boolean; deleted?: boolean } = {}) {
    const n = next();
    return fx.rawMaterial.create({
        data: {
            barcode: `${RM_PREFIX}${n}`,
            slug: `${RM_PREFIX}${n}`.toLowerCase(),
            name: `AGS RM ${n}`,
            is_others: options.others ?? false,
            unit_id: options.pairedFgId ? await givePairUnit(options.pairedFgId) : null, paired_fg_id: options.pairedFgId ?? null,
            deleted_at: options.deleted ? new Date() : null,
        },
    });
}

async function createRecipe(fgId: string, rmIds: string[]) {
    await prisma.fGRecipe.upsert({ where: { fg_id: fgId }, create: { fg_id: fgId, updated_by: ACTOR }, update: {} });
    for (const rmId of rmIds) {
        await prisma.fGRecipeItem.create({ data: { fg_id: fgId, rm_id: rmId, quantity: new Prisma.Decimal(1) } });
    }
}

/** A member RM paired with an FG whose recipe holds the member line (and optionally more RM). */
async function createMember(extraRmIds: string[] = []) {
    const fg = await createFg();
    const rm = await createRm({ pairedFgId: fg.id });
    await createRecipe(fg.id, [rm.id, ...extraRmIds]);
    return { fg, rm };
}

let groupCounter = 0;
function body(anchorSlug: string, memberSlugs: string[], overrides: Partial<RequestRmAnchorGroupDTO> = {}): RequestRmAnchorGroupDTO {
    groupCounter += 1;
    return {
        name: `${GROUP_PREFIX} ${groupCounter}`,
        anchor_rm_slug: anchorSlug,
        anchor_unit_label: "lembar",
        units_per_pack: 100,
        reference_packs: 140,
        reference_stock_quantity: 5000,
        minimum_order_packs: 20,
        safety_percentage: 25,
        members: memberSlugs.map((rm_slug) => ({ rm_slug, yield_per_anchor_unit: 256 })),
        ...overrides,
    };
}

async function groupCount(): Promise<number> {
    return prisma.rmAnchorGroup.count({ where: { name: { startsWith: GROUP_PREFIX } } });
}

describe("anchor-group service: create", () => {
    test("stores the group with its anchor and members and reports it valid", async () => {
        const anchor = await createRm();
        const member = await createMember();

        const created = await anchorGroupService.create(body(anchor.slug, [member.rm.slug]), ACTOR);

        expect(created.is_valid).toBe(true);
        expect(created.invalid_reasons).toEqual([]);
        expect(created.updated_by).toBe(ACTOR);
        // BR16: 5000 ÷ (140 × 100) = 0.357142857 (9 decimals, half-up).
        expect(created.stock_per_anchor_unit).toBe(0.357142857);
        expect([created.reference_packs, created.reference_stock_quantity, created.minimum_order_packs]).toEqual([140, 5000, 20]);
        expect(created.items.map((item) => [item.rm_slug, item.role, item.yield_per_anchor_unit])).toEqual([
            [anchor.slug, "ANCHOR", null],
            [member.rm.slug, "MEMBER", 256],
        ]);
    });

    test("BR16: a derived value that rounds to 0 answers 422 on reference_stock_quantity and stores nothing", async () => {
        const anchor = await createRm();
        const member = await createMember();
        const before = await groupCount();

        await expect(anchorGroupService.create(
            body(anchor.slug, [member.rm.slug], { reference_packs: 100_000, units_per_pack: 100_000, reference_stock_quantity: 0.000000001 }),
            ACTOR,
        )).rejects.toMatchObject({ statusCode: 422, details: [{ path: ["reference_stock_quantity"] }] });
        expect(await groupCount()).toBe(before);
    });

    test("BR14: safety_percentage is stored, returned by create, detail, and list, and changed by update", async () => {
        const anchor = await createRm();
        const member = await createMember();

        const created = await anchorGroupService.create(body(anchor.slug, [member.rm.slug], { safety_percentage: 37.5 }), ACTOR);
        expect(created.safety_percentage).toBe(37.5);
        expect((await anchorGroupService.detail(created.id)).safety_percentage).toBe(37.5);
        const listed = await anchorGroupService.list({ search: created.name } as Parameters<typeof anchorGroupService.list>[0]);
        expect(listed.items.find((item) => item.id === created.id)?.safety_percentage).toBe(37.5);

        const updated = await anchorGroupService.update(
            created.id,
            body(anchor.slug, [member.rm.slug], { name: created.name, safety_percentage: 0 }),
            ACTOR,
        );
        expect(updated.safety_percentage).toBe(0);
    });

    test("accepts a member FG recipe that also holds the group anchor RM", async () => {
        const anchor = await createRm();
        const member = await createMember([anchor.id]);

        const created = await anchorGroupService.create(body(anchor.slug, [member.rm.slug]), ACTOR);

        expect(created.is_valid).toBe(true);
    });

    test("404 for an RM slug that does not exist", async () => {
        const member = await createMember();

        await expect(anchorGroupService.create(body("ags-missing-anchor", [member.rm.slug]), ACTOR))
            .rejects.toMatchObject({ statusCode: 404, code: "ITEM_NOT_FOUND" });
        expect(await groupCount()).toBe(0);
    });

    test("404 for a deleted RM", async () => {
        const anchor = await createRm({ deleted: true });
        const member = await createMember();

        await expect(anchorGroupService.create(body(anchor.slug, [member.rm.slug]), ACTOR))
            .rejects.toMatchObject({ statusCode: 404, code: "ITEM_NOT_FOUND" });
    });

    test("404 for a member whose paired FG is deleted", async () => {
        const anchor = await createRm();
        const fg = await createFg({ deleted: true });
        const rm = await createRm({ pairedFgId: fg.id });
        await createRecipe(fg.id, [rm.id]);

        await expect(anchorGroupService.create(body(anchor.slug, [rm.slug]), ACTOR))
            .rejects.toMatchObject({ statusCode: 404, code: "ITEM_NOT_FOUND" });
    });

    test("404 wins over 409 when one RM is missing and another breaks a rule", async () => {
        const anchor = await createRm();
        const unpaired = await createRm();

        await expect(anchorGroupService.create(body(anchor.slug, [unpaired.slug, "ags-missing-member"]), ACTOR))
            .rejects.toMatchObject({ statusCode: 404 });
    });

    test("409 and nothing stored for a member RM without paired_fg_id", async () => {
        const anchor = await createRm();
        const unpaired = await createRm();

        await expect(anchorGroupService.create(body(anchor.slug, [unpaired.slug]), ACTOR))
            .rejects.toMatchObject({ statusCode: 409, code: "CONFLICT" });
        expect(await groupCount()).toBe(0);
    });

    test("a member whose own recipe has no line is valid: the member is its own FG item (IM13)", async () => {
        const anchor = await createRm();
        const fg = await createFg();
        const rm = await createRm({ pairedFgId: fg.id });

        const created = await anchorGroupService.create(body(anchor.slug, [rm.slug]), ACTOR);

        expect(created.is_valid).toBe(true);
    });

    test("409 for a member RM that another FG recipe also uses", async () => {
        const anchor = await createRm();
        const member = await createMember();
        const otherFg = await createFg();
        await createRecipe(otherFg.id, [member.rm.id]);

        await expect(anchorGroupService.create(body(anchor.slug, [member.rm.slug]), ACTOR))
            .rejects.toMatchObject({ statusCode: 409 });
    });

    test("409 for a member FG recipe with a line of another RM (BR5b)", async () => {
        const anchor = await createRm();
        const oldAnchor = await createRm();
        const member = await createMember([oldAnchor.id]);

        await expect(anchorGroupService.create(body(anchor.slug, [member.rm.slug]), ACTOR))
            .rejects.toMatchObject({ statusCode: 409 });
    });

    test("409 for an Others RM as anchor", async () => {
        const anchor = await createRm({ others: true });
        const member = await createMember();

        await expect(anchorGroupService.create(body(anchor.slug, [member.rm.slug]), ACTOR))
            .rejects.toMatchObject({ statusCode: 409 });
    });

    test("409 for an RM that already belongs to a group", async () => {
        const anchor = await createRm();
        const member = await createMember();
        await anchorGroupService.create(body(anchor.slug, [member.rm.slug]), ACTOR);
        const otherAnchor = await createRm();

        await expect(anchorGroupService.create(body(otherAnchor.slug, [member.rm.slug]), ACTOR))
            .rejects.toMatchObject({ statusCode: 409 });
        expect(await groupCount()).toBe(1);
    });

    test("409 for a taken group name", async () => {
        const anchor = await createRm();
        const member = await createMember();
        const first = body(anchor.slug, [member.rm.slug]);
        await anchorGroupService.create(first, ACTOR);
        const otherAnchor = await createRm();
        const otherMember = await createMember();

        await expect(anchorGroupService.create(body(otherAnchor.slug, [otherMember.rm.slug], { name: first.name }), ACTOR))
            .rejects.toMatchObject({ statusCode: 409 });
    });

    test("M1: the 201st group answers 409 with the cap message", async () => {
        const anchor = await createRm();
        const member = await createMember();
        const room = 200 - (await prisma.rmAnchorGroup.count());
        await prisma.rmAnchorGroup.createMany({
            data: Array.from({ length: room }, (_, index) => ({
                name: `${GROUP_PREFIX} cap ${index}`,
                anchor_unit_label: "lembar",
                units_per_pack: 100,
                stock_per_anchor_unit: new Prisma.Decimal(1),
                updated_by: ACTOR,
            })),
        });

        await expect(anchorGroupService.create(body(anchor.slug, [member.rm.slug]), ACTOR)).rejects.toMatchObject({
            statusCode: 409,
            message: "Jumlah grup anchor sudah mencapai batas 200",
        });
        expect(await prisma.rmAnchorGroup.count()).toBe(200);
    });

    test("AB2: the same create sent twice in parallel gives one success and one 409", async () => {
        const anchor = await createRm();
        const member = await createMember();
        const request = body(anchor.slug, [member.rm.slug]);

        const results = await Promise.allSettled([
            anchorGroupService.create(request, ACTOR),
            anchorGroupService.create(request, ACTOR),
        ]);

        expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
        const rejected = results.filter((result): result is PromiseRejectedResult => result.status === "rejected");
        expect(rejected).toHaveLength(1);
        expect(rejected[0]!.reason).toMatchObject({ statusCode: 409 });
        expect(await groupCount()).toBe(1);
    });

    test("AB3: two groups that add the same RM in parallel give one success and one 409", async () => {
        const anchorA = await createRm();
        const anchorB = await createRm();
        const member = await createMember();

        const results = await Promise.allSettled([
            anchorGroupService.create(body(anchorA.slug, [member.rm.slug]), ACTOR),
            anchorGroupService.create(body(anchorB.slug, [member.rm.slug]), ACTOR),
        ]);

        expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
        const rejected = results.filter((result): result is PromiseRejectedResult => result.status === "rejected");
        expect(rejected[0]!.reason).toMatchObject({ statusCode: 409 });
        expect(await prisma.rmAnchorGroupItem.count({ where: { rm_id: member.rm.id } })).toBe(1);
    });

    test("AB3: one RM as anchor of one group and member of another in parallel gives one success", async () => {
        const anchor = await createRm();
        const member = await createMember();
        const otherMember = await createMember();

        const results = await Promise.allSettled([
            anchorGroupService.create(body(anchor.slug, [member.rm.slug]), ACTOR),
            anchorGroupService.create(body(member.rm.slug, [otherMember.rm.slug]), ACTOR),
        ]);

        expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
        expect(await prisma.rmAnchorGroupItem.count({ where: { rm_id: member.rm.id } })).toBe(1);
    });
});

describe("anchor-group service: update, detail, list, delete", () => {
    test("update replaces the items and keeps the group id", async () => {
        const anchor = await createRm();
        const memberA = await createMember();
        const memberB = await createMember();
        const created = await anchorGroupService.create(body(anchor.slug, [memberA.rm.slug]), ACTOR);

        const updated = await anchorGroupService.update(
            created.id,
            body(anchor.slug, [memberB.rm.slug], { name: created.name, units_per_pack: 50 }),
            ACTOR,
        );

        expect(updated.id).toBe(created.id);
        expect(updated.units_per_pack).toBe(50);
        expect(updated.items.map((item) => item.rm_slug)).toEqual([anchor.slug, memberB.rm.slug]);
        expect(await prisma.rmAnchorGroupItem.count({ where: { rm_id: memberA.rm.id } })).toBe(0);
    });

    test("AB2: parallel updates of one group are serialized and all answer 200", async () => {
        const anchor = await createRm();
        const members = [await createMember(), await createMember(), await createMember(), await createMember()];
        const created = await anchorGroupService.create(body(anchor.slug, [members[0]!.rm.slug]), ACTOR);
        const bodies = members.map((member, index) =>
            body(anchor.slug, [member.rm.slug], { name: created.name, units_per_pack: 60 + index }),
        );

        const results = await Promise.allSettled(bodies.map((request) => anchorGroupService.update(created.id, request, ACTOR)));

        expect(results.map((result) => result.status)).toEqual(bodies.map(() => "fulfilled"));
        const final = await anchorGroupService.detail(created.id);
        const actual = { units: final.units_per_pack, members: final.items.filter((item) => item.role === "MEMBER").map((item) => item.rm_slug) };
        const expected = bodies.map((request) => ({ units: request.units_per_pack, members: request.members.map((member) => member.rm_slug) }));
        expect(expected).toContainEqual(actual);
    });

    test.each(["others", "deleted"] as const)("C5: a save that waits on a held RM row validates the committed state (%s)", async (change) => {
        const anchor = await createRm();
        const member = await createMember();
        let save: Promise<unknown> = Promise.resolve();
        let outcome: PromiseSettledResult<unknown> | undefined;

        await prisma.$transaction(async (tx) => {
            // Another transaction holds the anchor row and changes what BR6 reads.
            await tx.item.update({
                where: { id: anchor.id },
                data: change === "others" ? { is_others: true } : { deleted_at: new Date() },
            });
            save = anchorGroupService.create(body(anchor.slug, [member.rm.slug]), ACTOR).then(
                (value) => { outcome = { status: "fulfilled", value }; },
                (reason) => { outcome = { status: "rejected", reason }; },
            );
            await new Promise((resolve) => setTimeout(resolve, 400));
            expect(outcome).toBeUndefined();
        });
        await save;

        expect(outcome?.status).toBe("rejected");
        expect(await groupCount()).toBe(0);
    });

    test("update can keep an RM that is already in the same group", async () => {
        const anchor = await createRm();
        const member = await createMember();
        const created = await anchorGroupService.create(body(anchor.slug, [member.rm.slug]), ACTOR);

        const updated = await anchorGroupService.update(created.id, body(anchor.slug, [member.rm.slug], { name: created.name }), ACTOR);

        expect(updated.is_valid).toBe(true);
    });

    test("update 409 and no change when a new member breaks BR5", async () => {
        const anchor = await createRm();
        const member = await createMember();
        const created = await anchorGroupService.create(body(anchor.slug, [member.rm.slug]), ACTOR);
        const unpaired = await createRm();

        await expect(anchorGroupService.update(created.id, body(anchor.slug, [unpaired.slug], { name: created.name }), ACTOR))
            .rejects.toMatchObject({ statusCode: 409 });
        const stored = await anchorGroupService.detail(created.id);
        expect(stored.items.map((item) => item.rm_slug)).toEqual([anchor.slug, member.rm.slug]);
    });

    test("update and detail 404 for an unknown id", async () => {
        const anchor = await createRm();
        const member = await createMember();

        await expect(anchorGroupService.update(999_999_999, body(anchor.slug, [member.rm.slug]), ACTOR))
            .rejects.toMatchObject({ statusCode: 404 });
        await expect(anchorGroupService.detail(999_999_999)).rejects.toMatchObject({ statusCode: 404 });
    });

    test("remove deletes the group and its items, the RM stay", async () => {
        const anchor = await createRm();
        const member = await createMember();
        const created = await anchorGroupService.create(body(anchor.slug, [member.rm.slug]), ACTOR);

        await anchorGroupService.remove(created.id);

        expect(await groupCount()).toBe(0);
        expect(await prisma.rmAnchorGroupItem.count({ where: { rm_id: { in: [anchor.id, member.rm.id] } } })).toBe(0);
        expect(await fx.rawMaterial.count({ where: { id: { in: [anchor.id, member.rm.id] } } })).toBe(2);
        await expect(anchorGroupService.remove(created.id)).rejects.toMatchObject({ statusCode: 404 });
    });

    test("AC5a: a group whose member loses its FG role (IM7) is listed invalid with a reason", async () => {
        const anchor = await createRm();
        const member = await createMember();
        const created = await anchorGroupService.create(body(anchor.slug, [member.rm.slug]), ACTOR);
        await prisma.finishGoodDetail.update({ where: { item_id: member.rm.id }, data: { removed_at: new Date() } });

        const listed = await anchorGroupService.list({ search: created.name });

        expect(listed.total).toBe(1);
        expect(listed.items[0]!.is_valid).toBe(false);
        expect(listed.items[0]!.invalid_reasons.length).toBeGreaterThan(0);
        const detail = await anchorGroupService.detail(created.id);
        expect(detail.is_valid).toBe(false);
    });

    test("list pages by name then id, and searches the group name and the RM name", async () => {
        const anchorA = await createRm();
        const memberA = await createMember();
        const anchorB = await createRm();
        const memberB = await createMember();
        const a = await anchorGroupService.create(body(anchorA.slug, [memberA.rm.slug], { name: `${GROUP_PREFIX} bravo` }), ACTOR);
        const b = await anchorGroupService.create(body(anchorB.slug, [memberB.rm.slug], { name: `${GROUP_PREFIX} alpha` }), ACTOR);

        const page = await anchorGroupService.list({ search: GROUP_PREFIX, page: 1, take: 1 });
        expect(page.total).toBe(2);
        expect(page.items.map((item) => item.id)).toEqual([b.id]);

        const byRm = await anchorGroupService.list({ search: anchorA.name });
        expect(byRm.items.map((item) => item.id)).toEqual([a.id]);
    });
});
