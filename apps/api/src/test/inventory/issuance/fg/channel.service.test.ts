import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import prisma from "../../../../config/prisma.js";
import * as channelService from "../../../../modules/application/inventory/issuance/channel/channel.service.js";

const ACTOR = "channel.service@test.local";

async function cleanup() {
    await prisma.fGIssuance.deleteMany({ where: { fg: { slug: { startsWith: "svc-ch-" } } } });
    await prisma.rMIssuance.deleteMany({ where: { rm: { slug: { startsWith: "svc-ch-" } } } });
    await prisma.finishGood.deleteMany({ where: { slug: { startsWith: "svc-ch-" } } });
    await prisma.rawMaterial.deleteMany({ where: { slug: { startsWith: "svc-ch-" } } });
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

    test("delete with issuances → 409 CHANNEL_HAS_ISSUANCES", async () => {
        const channel = await channelService.create({ code: "SVC_CH_HAS_ISS", name: "Has Issuance" }, ACTOR);
        const fg = await prisma.finishGood.create({
            data: { code: "SVC-CH-FG", slug: "svc-ch-fg", name: "SVC CH FG", updated_by: ACTOR },
        });
        await prisma.fGIssuance.create({
            data: { fg_id: fg.id, channel_id: channel.id, year: 2026, month: 7, qty: 1, created_by: ACTOR },
        });
        await expect(channelService.deleteChannel(channel.id))
            .rejects.toMatchObject({ statusCode: 409, code: "CHANNEL_HAS_ISSUANCES" });
    });

    test("delete with RM issuances → 409 CHANNEL_HAS_ISSUANCES", async () => {
        const channel = await channelService.create({ code: "SVC_CH_HAS_RM_ISS", name: "Has RM Issuance" }, ACTOR);
        const rm = await prisma.rawMaterial.create({
            data: { barcode: "SVC-CH-RM", slug: "svc-ch-rm", name: "SVC CH RM", is_can_forecast: true, updated_by: ACTOR },
        });
        await prisma.rMIssuance.create({
            data: { rm_id: rm.id, channel_id: channel.id, year: 2026, month: 7, qty: 1, created_by: ACTOR },
        });
        await expect(channelService.deleteChannel(channel.id))
            .rejects.toMatchObject({ statusCode: 409, code: "CHANNEL_HAS_ISSUANCES" });
        await prisma.rMIssuance.deleteMany({ where: { rm_id: rm.id } });
        await prisma.rawMaterial.delete({ where: { id: rm.id } });
    });
});
