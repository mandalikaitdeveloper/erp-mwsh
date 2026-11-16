import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import * as fgService from "../../../modules/application/inventory/fg/fg.service.js";
import { deleteItems, itemActor, seedItem } from "./fg-item.fixture.js";

const ACTOR = itemActor("fg-bulk-others@test.local");
const PREFIX = "FGBO-";

const cleanup = () => deleteItems({ sku: { startsWith: PREFIX } });
beforeEach(cleanup);
afterAll(cleanup);

describe("setForecastEligibility updates only the items that change", () => {
    test("an item already at the target value is not written and does not count", async () => {
        const same = await seedItem({ sku: `${PREFIX}SAME`, slug: "fgbo-same", is_others: true });
        const change = await seedItem({ sku: `${PREFIX}CHG`, slug: "fgbo-chg", is_others: false });
        const before = await prisma.item.findUniqueOrThrow({ where: { id: same.id }, select: { updated_at: true, updated_by: true } });

        const result = await fgService.setForecastEligibility([same.slug, change.slug], true, ACTOR);

        expect(result).toEqual({ affected: 1 });
        const after = await prisma.item.findUniqueOrThrow({ where: { id: same.id }, select: { updated_at: true, updated_by: true } });
        expect(after).toEqual(before);
        expect((await prisma.item.findUniqueOrThrow({ where: { id: change.id } })).is_others).toBe(true);
    });

    test("no item changes: nothing is written and affected is zero", async () => {
        const same = await seedItem({ sku: `${PREFIX}NONE`, slug: "fgbo-none", is_others: false });

        const result = await fgService.setForecastEligibility([same.slug], false, ACTOR);

        expect(result).toEqual({ affected: 0 });
    });
});
