import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import prisma from "../../config/prisma.js";
import * as service from "../../modules/application/integration-client/integration-client.service.js";
import { cleanupIntegrationClients } from "../integration/integration.fixture.js";

const PREFIX = "icr-";
const ACTOR = "race@test.local";
const write = ["integration:stock:write" as const];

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

beforeAll(async () => {
    await cleanupIntegrationClients();
    await prisma.outlet.deleteMany({ where: { slug: { startsWith: PREFIX } } });
    await prisma.outlet.createMany({ data: ["mkg", "bsd", "pvj"].map((key) => ({ slug: `${PREFIX}${key}`, code: `ICR-${key.toUpperCase()}`, name: key })) });
});

afterAll(async () => {
    await cleanupIntegrationClients();
    await prisma.outlet.deleteMany({ where: { slug: { startsWith: PREFIX } } });
});

describe("integration-client.service — parallel saves (AC11, D14)", () => {
    test("two parallel saves of one client, {MKG} and {BSD}, end with exactly one of the sets", async () => {
        const { client } = await service.create({ name: "Race", code: "it_race_sl", scopes: write }, ACTOR);
        let release!: () => void;
        const released = new Promise<void>((resolve) => { release = resolve; });
        let locked!: () => void;
        const lockTaken = new Promise<void>((resolve) => { locked = resolve; });
        const holder = prisma.$transaction(async (tx) => {
            await tx.$queryRaw`SELECT id FROM integration_clients WHERE code = ${client.code} FOR NO KEY UPDATE`;
            locked();
            await released;
        }, { timeout: 20_000 });
        await lockTaken;

        const saves = [
            service.update(client.code, { stock_outlet_slugs: [`${PREFIX}mkg`] }, ACTOR),
            service.update(client.code, { stock_outlet_slugs: [`${PREFIX}bsd`] }, ACTOR),
        ];
        await waitUntil(async () => (await lockWaiters()) >= 2);
        release();
        await holder;
        const results = await Promise.allSettled(saves);

        expect(results.every((result) => result.status === "fulfilled")).toBe(true);
        const active = await prisma.integrationStockLocation.findMany({
            where: { client: { code: client.code }, removed_at: null }, select: { outlet: { select: { code: true } } },
        });
        expect(active).toHaveLength(1);
        expect(["ICR-MKG", "ICR-BSD"]).toContain(active[0]!.outlet.code);
        expect(await prisma.integrationStockLocation.count({ where: { client: { code: client.code } } })).toBe(2);
    }, 30_000);

    test("two clients that claim one outlet in parallel: one save wins, the other answers 409 (BR5, AB10)", async () => {
        const [{ client: first }, { client: second }] = await Promise.all([
            service.create({ name: "Race A", code: "it_race_ca", scopes: write }, ACTOR),
            service.create({ name: "Race B", code: "it_race_cb", scopes: write }, ACTOR),
        ]);
        let release!: () => void;
        const released = new Promise<void>((resolve) => { release = resolve; });
        let locked!: () => void;
        const lockTaken = new Promise<void>((resolve) => { locked = resolve; });
        const holder = prisma.$transaction(async (tx) => {
            await tx.$queryRaw`SELECT id FROM outlets WHERE slug = ${`${PREFIX}pvj`} FOR UPDATE`;
            locked();
            await released;
        }, { timeout: 20_000 });
        await lockTaken;

        const saves = [first, second].map((client) => service.update(client.code, { stock_outlet_slugs: [`${PREFIX}pvj`] }, ACTOR));
        await waitUntil(async () => (await lockWaiters()) >= 2);
        release();
        await holder;
        const results = await Promise.allSettled(saves);

        expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
        const [rejected] = results.filter((result): result is PromiseRejectedResult => result.status === "rejected");
        expect(rejected?.reason).toMatchObject({ statusCode: 409, code: "STOCK_LOCATION_ALREADY_ASSIGNED" });
        expect(await prisma.integrationStockLocation.count({ where: { outlet: { slug: `${PREFIX}pvj` }, removed_at: null } })).toBe(1);
    }, 30_000);

    test("a trashed outlet that clean deletes while the save waits on its lock answers 404, not a foreign key error (BR5)", async () => {
        const { client } = await service.create({ name: "Race gone", code: "it_race_gone", scopes: write }, ACTOR);
        const gone = await prisma.outlet.create({ data: { slug: `${PREFIX}gone`, code: "ICR-GONE", name: "gone", deleted_at: new Date() } });
        let release!: () => void;
        const released = new Promise<void>((resolve) => { release = resolve; });
        let deleted!: () => void;
        const deletedInHolder = new Promise<void>((resolve) => { deleted = resolve; });
        const holder = prisma.$transaction(async (tx) => {
            await tx.$queryRaw`SELECT id FROM outlets WHERE id = ${gone.id} FOR UPDATE`;
            await tx.outlet.delete({ where: { id: gone.id } });
            deleted();
            await released;
        }, { timeout: 20_000 });
        await deletedInHolder;

        const save = service.update(client.code, { stock_outlet_slugs: [`${PREFIX}gone`] }, ACTOR);
        await waitUntil(async () => (await lockWaiters()) >= 1);
        release();
        await holder;

        await expect(save).rejects.toMatchObject({ statusCode: 404 });
        expect(await prisma.integrationStockLocation.count({ where: { client: { code: client.code } } })).toBe(0);
    }, 30_000);
});
