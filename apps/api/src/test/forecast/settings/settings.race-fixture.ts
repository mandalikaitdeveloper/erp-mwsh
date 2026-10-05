import { expect } from "bun:test";
import type { Prisma } from "@prisma/client";
import type { RequestForecastPercentageDTO, ResponseForecastPercentageDTO } from "../../../modules/application/forecast/settings/settings.schema.js";
import prisma from "../../../config/prisma.js";
import { updatePercentages } from "../../../modules/application/forecast/settings/settings.service.js";

// A real table lock permits both initial SELECTs, but blocks their writes.
// With the service lock the second writer waits on the advisory lock instead.
export async function concurrentPercentageSaves(
    payloads: [RequestForecastPercentageDTO, RequestForecastPercentageDTO],
    actorEmail: string,
    barrierHooks: {
        beforeLock?: (tx: Prisma.TransactionClient) => Promise<void>;
        afterRelease?: (tx: Prisma.TransactionClient) => Promise<void>;
    } = {},
): Promise<PromiseSettledResult<ResponseForecastPercentageDTO[]>[]> {
    let release = () => {};
    let ready = () => {};
    const released = new Promise<void>((resolve) => { release = resolve; });
    const locked = new Promise<void>((resolve) => { ready = resolve; });
    const barrier = prisma.$transaction(async (tx) => {
        await barrierHooks.beforeLock?.(tx);
        await tx.$executeRaw`LOCK TABLE "forecast_percentages" IN SHARE MODE`;
        ready();
        await released;
        await barrierHooks.afterRelease?.(tx);
    }, { timeout: 10000 });
    let saves: Promise<PromiseSettledResult<ResponseForecastPercentageDTO[]>[]> = Promise.resolve([]);
    try {
        // Propagate startup/lock errors instead of leaving readiness pending.
        await Promise.race([locked, barrier.then(() => {
            throw new Error("Growth race barrier ended before readiness");
        })]);
        saves = Promise.allSettled(payloads.map((data) => updatePercentages(data, actorEmail)));
        const deadline = Date.now() + 3000;
        let waiting = 0;
        while (Date.now() < deadline && waiting < 2) {
            const rows = await prisma.$queryRaw<Array<{ count: number }>>`
                SELECT COUNT(*)::int AS count FROM pg_stat_activity
                WHERE datname = current_database() AND wait_event_type = 'Lock'
                  AND (query LIKE '%forecast_percentages%' OR query LIKE '%pg_advisory_xact_lock%')
            `;
            waiting = rows[0]?.count ?? 0;
            if (waiting < 2) await Bun.sleep(5);
        }
        expect(waiting).toBe(2);
    } finally {
        release();
        try {
            await barrier;
        } finally {
            // Settle writes even when barrier teardown rejects before cleanup.
            await saves;
        }
    }
    return saves;
}
