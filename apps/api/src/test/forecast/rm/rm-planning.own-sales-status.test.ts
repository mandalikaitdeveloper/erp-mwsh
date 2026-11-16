import { afterAll, afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { fetchRmPlanningScope } from "../../../modules/application/forecast/rm/internal/rm-planning.scope.shared.js";
import { deleteItems, seedItem } from "../../inventory/fg/fg-item.fixture.js";

const ACTOR = "rm-own-sales-status@test.local";
const PREFIX = "OWNST-";
const CHANNEL = "OWNST-CH";

async function cleanup(): Promise<void> {
    await deleteItems({ sku: { startsWith: PREFIX } });
    await prisma.issuanceChannel.deleteMany({ where: { code: CHANNEL } });
}
beforeEach(cleanup);
afterEach(cleanup);
afterAll(cleanup);

describe("default order own-sales demand (IM3)", () => {
    test("a NEW_LAUNCHING dual-role item stays out of the default demand order", async () => {
        const channel = await prisma.issuanceChannel.create({ data: { code: CHANNEL, name: "Own sales status", created_by: ACTOR } });
        const launching = await seedItem({ sku: `${PREFIX}A`, slug: `${PREFIX}a`.toLowerCase(), roles: ["FG", "RM"], status: "NEW_LAUNCHING" });
        const active = await seedItem({ sku: `${PREFIX}B`, slug: `${PREFIX}b`.toLowerCase(), roles: ["FG", "RM"], status: "ACTIVE" });
        await prisma.itemIssuance.createMany({
            data: [
                { item_id: launching.id, channel_id: channel.id, year: 2099, month: 12, qty: 500, created_by: ACTOR },
                { item_id: active.id, channel_id: channel.id, year: 2099, month: 12, qty: 5, created_by: ACTOR },
            ],
        });

        const scope = await fetchRmPlanningScope(prisma, {
            visibility: "ALL", sortBy: undefined, sortOrder: "asc",
            anchor: { month: 12, year: 2099 }, activeMode: false, skip: 0, take: 100, search: PREFIX,
        });

        // A non-ACTIVE item is never a planning RM, so its own sales cannot reach the order (guard, IM3).
        expect(scope.rmIds).toEqual([active.id]);
    });
});
