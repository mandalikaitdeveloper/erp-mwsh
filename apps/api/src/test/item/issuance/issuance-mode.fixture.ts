import type { Prisma } from "@prisma/client";
import prisma from "../../../config/prisma.js";

// Test helpers of the item issuance mode gate and held-lock races. A holder keeps its locks until its
// release() runs (T07, AB2, AB3). S12b moved the held-lock helpers here from the removed RM Issuance fixture.

export type Holder = { release: () => Promise<void> };

// Runs `step` in a transaction that keeps its locks until `release` runs.
export async function hold(step: (tx: Prisma.TransactionClient) => Promise<unknown>): Promise<Holder> {
    let release!: () => void;
    const released = new Promise<void>((resolve) => { release = resolve; });
    let taken!: () => void;
    const lockTaken = new Promise<void>((resolve) => { taken = resolve; });
    const holder = prisma.$transaction(async (tx) => {
        await step(tx);
        taken();
        await released;
    }, { timeout: 20_000 });
    await Promise.race([lockTaken, holder]);
    return { release: async () => { release(); await holder; } };
}

export async function lockWaiters(): Promise<number> {
    const [row] = await prisma.$queryRaw<Array<{ waiting: number }>>`
        SELECT COUNT(*)::int AS waiting FROM pg_stat_activity
        WHERE datname = current_database() AND wait_event_type = 'Lock'`;
    return row?.waiting ?? 0;
}

export async function waitUntil(done: () => Promise<boolean>, attempts = 250): Promise<void> {
    for (let attempt = 0; attempt < attempts; attempt += 1) {
        if (await done()) return;
        await Bun.sleep(20);
    }
    throw new Error("race setup timed out");
}

// Upsert, not update: a test may delete the singleton row to test the missing-row rule (BR3).
// The file that calls it saves the row first and restores it after (L361).
export const setFgForecastActive = (active: boolean) =>
    prisma.forecastSetting.upsert({
        where: { id: 1 },
        create: { id: 1, fg_forecast_active: active },
        update: { fg_forecast_active: active },
    });
