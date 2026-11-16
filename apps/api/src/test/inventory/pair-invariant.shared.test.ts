import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { ITEM_ERROR_CODE } from "@erp/shared/inventory/item/item.schema";
import prisma from "../../config/prisma.js";
import * as fgService from "../../modules/application/inventory/fg/fg.service.js";
import { pairTestUnitId } from "../fixtures/pair-unit.js";
import { deleteItemLeftovers, deleteItems, itemActor, seedItem } from "./fg/fg-item.fixture.js";

/*
 * Replaces the pair invariant tests of pair-invariant.shared.ts (FG README P10–P14, plan T3 "replaced").
 * One item now holds both roles (item master README "Rules that this design replaces"), so:
 * - P11 "one unit and not Others on both sides" holds by construction: one `items` row carries the unit and
 *   is_others for both roles. A change through the FG menu changes the one row and needs the write key of
 *   every active role (api.md "Permission matrix", IM5) instead of a trigger (P10, P14).
 * - P13 "lock FG before RM" becomes the item lock (IM4): one row, locked once (lib/item-lock.ts; the
 *   sorted multi-item lock and its no-deadlock race are T2's tests in src/test/lib/item-lock.test.ts).
 */

const P = "PINV-";

beforeEach(async () => {
    await deleteItems({ sku: { startsWith: P } });
    await deleteItemLeftovers(P);
});
afterEach(async () => {
    await deleteItems({ sku: { startsWith: P } });
    await deleteItemLeftovers(P);
    await prisma.unit.deleteMany({ where: { slug: "pinv-box" } });
});

describe("one unit and one Others flag per dual-role item (replaces P11, P12)", () => {
    test("a unit change through the FG menu changes the one item row that the RM role reads", async () => {
        const pcs = await pairTestUnitId();
        const item = await seedItem({ sku: `${P}UNIT`, slug: "pinv-unit", roles: ["FG", "RM"], unit_id: pcs });

        await fgService.update(item.slug, { unit: "PINV-BOX" }, itemActor("pinv@test.local", ["inventory:fg:write", "inventory:rm:write"]));

        const after = await prisma.item.findUniqueOrThrow({ where: { id: item.id }, include: { unit: true, rm_detail: true } });
        expect(after.unit?.slug).toBe("pinv-box");
        expect(after.rm_detail?.removed_at).toBeNull();
        expect(await prisma.item.count({ where: { sku: `${P}UNIT` } })).toBe(1);
    });

    test("a unit change of a dual-role item without inventory:rm:write is refused with 403 and changes nothing", async () => {
        const pcs = await pairTestUnitId();
        const item = await seedItem({ sku: `${P}UNIT2`, slug: "pinv-unit2", roles: ["FG", "RM"], unit_id: pcs });

        await expect(fgService.update(item.slug, { unit: "PINV-BOX" }, itemActor("pinv@test.local", ["inventory:fg:write"])))
            .rejects.toMatchObject({ statusCode: 403, code: ITEM_ERROR_CODE.ITEM_ROLE_FORBIDDEN });

        expect((await prisma.item.findUniqueOrThrow({ where: { id: item.id } })).unit_id).toBe(pcs);
        expect(await prisma.unit.count({ where: { slug: "pinv-box" } })).toBe(0);
    });

    test("Others on a dual-role item needs inventory:rm:write; an FG-only item needs inventory:fg:write only", async () => {
        const dual = await seedItem({ sku: `${P}OTH`, slug: "pinv-oth", roles: ["FG", "RM"] });
        const fgOnly = await seedItem({ sku: `${P}OTH2`, slug: "pinv-oth2", roles: ["FG"] });
        const fgWriter = itemActor("pinv@test.local", ["inventory:fg:write"]);

        await expect(fgService.setForecastEligibility([dual.slug], true, fgWriter)).rejects.toMatchObject({ statusCode: 403 });
        expect(await fgService.setForecastEligibility([fgOnly.slug], true, fgWriter)).toEqual({ affected: 1 });

        expect((await prisma.item.findUniqueOrThrow({ where: { id: dual.id } })).is_others).toBe(false);
        expect((await prisma.item.findUniqueOrThrow({ where: { id: fgOnly.id } })).is_others).toBe(true);
    });
});

describe("item lock instead of the pair lock order (replaces P13)", () => {
    test("an FG write waits while another transaction holds the item row, then reads the committed state", async () => {
        const item = await seedItem({ sku: `${P}LOCK`, slug: "pinv-lock", roles: ["FG", "RM"] });
        let release!: () => void;
        const held = new Promise<void>((resolve) => { release = resolve; });
        let locked = false;
        const holder = prisma.$transaction(async (tx) => {
            await tx.$queryRaw`SELECT id FROM items WHERE id = ${item.id} FOR UPDATE`;
            await tx.item.update({ where: { id: item.id }, data: { deleted_at: new Date() } });
            locked = true;
            await held;
        }, { timeout: 20_000 });
        for (let attempt = 0; attempt < 250 && !locked; attempt += 1) await Bun.sleep(20);

        const writer = fgService.changeStatus(item.slug, "DISCONTINUE", itemActor("pinv@test.local"));
        let waiting = 0;
        for (let attempt = 0; attempt < 250 && waiting === 0; attempt += 1) {
            const [row] = await prisma.$queryRaw<Array<{ waiting: number }>>`
                SELECT COUNT(*)::int AS waiting FROM pg_stat_activity
                WHERE datname = current_database() AND wait_event_type = 'Lock'`;
            waiting = row?.waiting ?? 0;
            if (waiting === 0) await Bun.sleep(20);
        }
        release();
        await holder;

        expect(waiting).toBeGreaterThan(0);
        // The writer saw the Trash committed while it waited: 404 ITEM_NOT_FOUND (N7), no status change.
        await expect(writer).rejects.toMatchObject({ statusCode: 404, code: ITEM_ERROR_CODE.ITEM_NOT_FOUND });
        expect((await prisma.item.findUniqueOrThrow({ where: { id: item.id } })).status).toBe("ACTIVE");
    }, 30_000);
});
