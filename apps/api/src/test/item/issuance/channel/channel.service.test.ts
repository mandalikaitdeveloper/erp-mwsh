import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import prisma from "../../../../config/prisma.js";
import { legacyFg, legacyFgIssuance } from "../../../fixtures/legacy-rows.js";
import { cleanupChannelItems, createChannelItem } from "./channel-item.fixture.js";
import * as channelService from "../../../../modules/application/item/issuance/channel/channel.service.js";

const ACTOR = "channel.service@test.local";

async function cleanup() {
    await legacyFgIssuance.deleteMany({ where: { fg: { slug: { startsWith: "svc-ch-" } } } });
    await legacyFg.deleteMany({ where: { slug: { startsWith: "svc-ch-" } } });
    await cleanupChannelItems("SVC-CH-");
    await prisma.issuanceChannel.deleteMany({ where: { code: { startsWith: "SVC_CH_" } } });
}

beforeAll(cleanup);
afterAll(cleanup);

describe("channel.service", () => {
    test("list filters by is_active", async () => {
        await prisma.issuanceChannel.create({
            data: { code: "SVC_CH_INACTIVE", name: "Inactive", is_active: false, created_by: ACTOR, updated_by: ACTOR },
        });
        const result = await channelService.list({ is_active: true });
        expect(result.items.every((channel) => channel.is_active)).toBe(true);
    });

    test("list paginates channels using page and take", async () => {
        await Promise.all(["PAGE_A", "PAGE_B", "PAGE_C"].map((suffix) =>
            prisma.issuanceChannel.create({
                data: {
                    code: `SVC_CH_${suffix}`,
                    name: suffix,
                    created_by: ACTOR,
                    updated_by: ACTOR,
                },
            })));

        const first = await channelService.list({ page: 1, take: 2 });
        const second = await channelService.list({ page: 2, take: 2 });
        const testCodes = [...first.items, ...second.items]
            .map((channel) => channel.code)
            .filter((code) => code.startsWith("SVC_CH_PAGE_"));

        expect(first.page).toBe(1);
        expect(first.take).toBe(2);
        expect(second.page).toBe(2);
        expect(second.take).toBe(2);
        expect(new Set(testCodes).size).toBe(testCodes.length);
    });

    test("create succeeds", async () => {
        const created = await channelService.create({ code: "SVC_CH_NEW", name: "New Channel" }, ACTOR);
        expect(created.code).toBe("SVC_CH_NEW");
    });

    test("create duplicate code → 400", async () => {
        await channelService.create({ code: "SVC_CH_DUP", name: "Dup" }, ACTOR);
        await expect(channelService.create({ code: "SVC_CH_DUP", name: "Dup Again" }, ACTOR))
            .rejects.toMatchObject({ statusCode: 400 });
    });

    test("update name succeeds", async () => {
        const created = await channelService.create({ code: "SVC_CH_UPD", name: "Old Name" }, ACTOR);
        const updated = await channelService.update(created.id, { name: "New Name" }, ACTOR);
        expect(updated.name).toBe("New Name");
    });

    test("update code → 400 CHANNEL_CODE_IMMUTABLE", async () => {
        const created = await channelService.create({ code: "SVC_CH_IMMUT", name: "X" }, ACTOR);
        await expect(channelService.update(created.id, { code: "SVC_CH_CHANGED" }, ACTOR))
            .rejects.toMatchObject({ statusCode: 400, code: "CHANNEL_CODE_IMMUTABLE" });
    });

    test("delete without issuances → OK", async () => {
        const created = await channelService.create({ code: "SVC_CH_DEL_OK", name: "Del OK" }, ACTOR);
        await expect(channelService.deleteChannel(created.id)).resolves.toBeUndefined();
    });

    test("delete not found → 404", async () => {
        await expect(channelService.deleteChannel(999_999_999))
            .rejects.toMatchObject({ statusCode: 404 });
    });

    test("delete with FG item issuances → 409 CHANNEL_HAS_ISSUANCES", async () => {
        const channel = await channelService.create({ code: "SVC_CH_HAS_ISS", name: "Has Issuance" }, ACTOR);
        const fg = await createChannelItem("SVC-CH-FG", "FG");
        await prisma.itemIssuance.create({
            data: { item_id: fg.id, item_type: fg.type, channel_id: channel.id, year: 2026, month: 7, qty: 1, created_by: ACTOR },
        });
        await expect(channelService.deleteChannel(channel.id))
            .rejects.toMatchObject({ statusCode: 409, code: "CHANNEL_HAS_ISSUANCES" });
    });

    test("delete with RM item issuances → 409 CHANNEL_HAS_ISSUANCES", async () => {
        const channel = await channelService.create({ code: "SVC_CH_HAS_RM_ISS", name: "Has RM Issuance" }, ACTOR);
        const rm = await createChannelItem("SVC-CH-RM", "RM");
        await prisma.itemIssuance.create({
            data: { item_id: rm.id, item_type: rm.type, channel_id: channel.id, year: 2026, month: 7, qty: 1, created_by: ACTOR },
        });
        await expect(channelService.deleteChannel(channel.id))
            .rejects.toMatchObject({ statusCode: 409, code: "CHANNEL_HAS_ISSUANCES" });
    });

    // FK-GUARD (legacy-rows.ts): the Restrict FK of the frozen legacy FG issuance table keeps its channel. It may outlive S12d.
    test("delete with a frozen legacy FG issuance → 409 CHANNEL_HAS_ISSUANCES", async () => {
        const channel = await channelService.create({ code: "SVC_CH_HAS_OLD_ISS", name: "Has Old Issuance" }, ACTOR);
        const fg = await legacyFg.create({
            data: { code: "SVC-CH-OLD-FG", slug: "svc-ch-old-fg", name: "SVC CH OLD FG", updated_by: ACTOR },
        });
        await legacyFgIssuance.create({
            data: { fg_id: fg.id, channel_id: channel.id, year: 2026, month: 7, qty: 1, created_by: ACTOR },
        });
        await expect(channelService.deleteChannel(channel.id))
            .rejects.toMatchObject({ statusCode: 409, code: "CHANNEL_HAS_ISSUANCES" });
    });
});
