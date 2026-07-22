import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import prisma from "../../../../config/prisma.js";
import * as channelService from "../../../../modules/application/inventory/fg/issuance/channel/channel.service.js";

const ACTOR = "channel.service@test.local";

async function cleanup() {
    await prisma.fGIssuance.deleteMany({ where: { fg: { slug: { startsWith: "svc-ch-" } } } });
    await prisma.finishGood.deleteMany({ where: { slug: { startsWith: "svc-ch-" } } });
    await prisma.fGIssuanceChannel.deleteMany({ where: { code: { startsWith: "SVC_CH_" } } });
}

beforeAll(cleanup);
afterAll(cleanup);

describe("channel.service", () => {
    test("list filters by is_active", async () => {
        await prisma.fGIssuanceChannel.create({
            data: { code: "SVC_CH_INACTIVE", name: "Inactive", is_active: false, created_by: ACTOR, updated_by: ACTOR },
        });
        const result = await channelService.list({ is_active: true });
        expect(result.items.every((channel) => channel.is_active)).toBe(true);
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
});
