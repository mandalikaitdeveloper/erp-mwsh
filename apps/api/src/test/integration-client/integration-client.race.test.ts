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
    await prisma.outlet.createMany({ data: ["mkg", "bsd"].map((key) => ({ slug: `${PREFIX}${key}`, code: `ICR-${key.toUpperCase()}`, name: key })) });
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
});
