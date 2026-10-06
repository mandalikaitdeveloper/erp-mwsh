import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { Client } from "pg";
import prisma from "../../../config/prisma.js";
import { updatePercentages } from "../../../modules/application/forecast/settings/settings.service.js";

import { concurrentPercentageSaves } from "./settings.race-fixture.js";

const YEAR = 2089;
const ACTOR = "forecast-growth-remediation@test.local";

async function cleanup() {
    await prisma.forecastConfigHistory.deleteMany({ where: { actor_email: ACTOR } });
    await prisma.forecastPercentage.deleteMany({ where: { year: YEAR } });
}
beforeEach(cleanup);
afterEach(cleanup);

async function concurrentFirstSaves(first: number | null, second: number | null) {
    return concurrentPercentageSaves([
        { year: YEAR, values: [{ month: 1, value: first }] },
        { year: YEAR, values: [{ month: 1, value: second }] },
    ], ACTOR);
}

async function history() {
    return prisma.forecastConfigHistory.findMany({
        where: { actor_email: ACTOR, entity_type: "PERCENTAGE" },
        orderBy: [{ created_at: "asc" }, { id: "asc" }],
    });
}

describe("Growth write precision and history", () => {
    test("race fixture propagates a real barrier acquisition failure before readiness", async () => {
        await expect(concurrentPercentageSaves([
            { year: YEAR, values: [{ month: 1, value: 11 }] },
            { year: YEAR, values: [{ month: 1, value: 22 }] },
        ], ACTOR, { beforeLock: async (tx) => { await tx.$executeRaw`SELECT 1 / 0`; } })).rejects.toThrow();
        expect(await prisma.forecastPercentage.count({ where: { year: YEAR } })).toBe(0);
        expect(await history()).toHaveLength(0);
    }, 5000);

    test("race fixture settles writers despite a real barrier teardown failure", async () => {
        await expect(concurrentPercentageSaves([
            { year: YEAR, values: [{ month: 1, value: 11 }] },
            { year: YEAR, values: [{ month: 1, value: 22 }] },
        ], ACTOR, { afterRelease: async (tx) => { await tx.$executeRaw`SELECT 1 / 0`; } })).rejects.toThrow();
        // Both launched transactions finished before the rejected helper returned.
        expect(await history()).toHaveLength(2);
        await updatePercentages({ year: YEAR, values: [{ month: 1, value: 33 }] }, ACTOR);
        expect(await history()).toHaveLength(3);
    }, 5000);

    test("rejects excess precision at the direct service boundary without writes", async () => {
        for (const value of [1.234, 0.29000000000000004]) {
            await expect(updatePercentages({ year: YEAR, values: [{ month: 1, value }] }, ACTOR)).rejects.toThrow();
        }
        expect(await prisma.forecastPercentage.count({ where: { year: YEAR } })).toBe(0);
        expect(await history()).toHaveLength(0);
    });

    test("records exactly persisted valid decimal values and repeated saves are no-ops", async () => {
        for (const value of [0.29, 1.23, 0, -100, 999.99]) {
            await updatePercentages({ year: YEAR, values: [{ month: 1, value }] }, ACTOR);
            const row = await prisma.forecastPercentage.findUniqueOrThrow({ where: { year_month: { year: YEAR, month: 1 } } });
            expect(Number(row.value)).toBe(value);
            const rows = await history();
            expect(rows.at(-1)?.after).toEqual({ kind: "PERCENTAGE", entries: [{ year: YEAR, month: 1, value }] });
            await updatePercentages({ year: YEAR, values: [{ month: 1, value }] }, ACTOR);
            expect(await history()).toHaveLength(rows.length);
        }
        await updatePercentages({ year: YEAR, values: [{ month: 1, value: null }] }, ACTOR);
        const count = (await history()).length;
        await updatePercentages({ year: YEAR, values: [{ month: 1, value: null }] }, ACTOR);
        expect(await history()).toHaveLength(count);
    });

    test("chains simultaneous first saves from null through the first persisted value", async () => {
        const results = await concurrentFirstSaves(11, 22);
        expect(results.every((result) => result.status === "fulfilled")).toBe(true);
        const rows = await history();
        expect(rows).toHaveLength(2);
        const first = rows.find((row) => JSON.stringify(row.before).includes('"value":null'));
        expect(first).toBeDefined();
        const second = rows.find((row) => row.id !== first?.id);
        expect(second?.before).toEqual(first?.after);
        const persisted = await prisma.forecastPercentage.findMany({ where: { year: YEAR, month: 1 } });
        expect(persisted).toHaveLength(1);
        expect(second?.after).toEqual({ kind: "PERCENTAGE", entries: [{ year: YEAR, month: 1, value: Number(persisted[0]?.value) }] });
    });

    test("simultaneous equal first saves create a single material history entry", async () => {
        const results = await concurrentFirstSaves(0, 0);
        expect(results.every((result) => result.status === "fulfilled")).toBe(true);
        expect(await history()).toHaveLength(1);
    });

    test("one and twelve periods use the same bounded number of database queries", async () => {
        // spyOn forwards to the real pg client; no database response is mocked.
        const querySpy = spyOn(Client.prototype, "query");
        try {
            await updatePercentages({ year: YEAR, values: [{ month: 1, value: 1 }] }, ACTOR);
            const singleQueries = querySpy.mock.calls.length;
            querySpy.mockClear();
            await updatePercentages({ year: YEAR + 1, values: Array.from({ length: 12 }, (_, index) => ({ month: index + 1, value: 1 })) }, ACTOR);
            const twelveQueries = querySpy.mock.calls.length;
            expect(singleQueries).toBeGreaterThan(0);
            expect(twelveQueries).toBe(singleQueries);
            expect(twelveQueries).toBeLessThanOrEqual(10);
            console.info(`Growth query count: 1 period=${singleQueries}, 12 periods=${twelveQueries}`);
        } finally {
            querySpy.mockRestore();
            await prisma.forecastPercentage.deleteMany({ where: { year: YEAR + 1 } });
        }
    });
});
