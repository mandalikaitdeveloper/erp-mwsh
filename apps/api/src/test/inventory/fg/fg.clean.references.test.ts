import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import * as fgService from "../../../modules/application/inventory/fg/fg.service.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { TEST_STAFF_ID } from "../../setup.js";
import { Pool } from "pg";
import { env } from "../../../config/env.js";

const ACTOR = "fg.clean.issuance@test.local";
const FG_PREFIX = "FG-CLEAN-ISS-";
const CHANNEL_CODE = "FG_CLEAN_ISS";
let guardToken: string;

async function cleanup() {
    await prisma.forecast.deleteMany({ where: { fg: { code: { startsWith: FG_PREFIX } } } });
    await prisma.finishGoodForecastParam.deleteMany({ where: { fg: { code: { startsWith: FG_PREFIX } } } });
    await prisma.fGIssuance.deleteMany({ where: { fg: { code: { startsWith: FG_PREFIX } } } });
    await prisma.finishGood.deleteMany({ where: { code: { startsWith: FG_PREFIX } } });
    await prisma.issuanceChannel.deleteMany({ where: { code: CHANNEL_CODE } });
}

async function createFixture(suffix: string) {
    const fg = await prisma.finishGood.create({
        data: {
            code: `${FG_PREFIX}${suffix}`,
            slug: `${FG_PREFIX}${suffix}`.toLowerCase(),
            name: `FG Clean ${suffix}`,
            updated_by: ACTOR,
        },
    });
    const channel = await prisma.issuanceChannel.upsert({
        where: { code: CHANNEL_CODE },
        update: {},
        create: { code: CHANNEL_CODE, name: "FG Clean Issuance", created_by: ACTOR, updated_by: ACTOR },
    });
    await prisma.fGIssuance.createMany({
        data: [
            { fg_id: fg.id, channel_id: channel.id, year: 2026, month: 1, qty: 10, created_by: ACTOR, updated_by: ACTOR },
            { fg_id: fg.id, channel_id: channel.id, year: 2026, month: 2, qty: 20, locked_at: new Date(), locked_by: ACTOR, created_by: ACTOR, updated_by: ACTOR },
        ],
    });
    return fg;
}

beforeAll(async () => {
    await cleanup();
    guardToken = await encryptAccess({
        sub: TEST_STAFF_ID,
        role: "staff",
        perms: ["inventory:fg-issuance:read"],
        is_system: false,
        email: ACTOR,
    });
});
afterAll(cleanup);

describe("FG clean with issuance cascade", () => {
    test("soft-delete and restore preserve issuance rows", async () => {
        const fg = await createFixture("PRESERVE");
        await fgService.softDelete(fg.slug, ACTOR);
        expect(await prisma.fGIssuance.count({ where: { fg_id: fg.id } })).toBe(2);
        await fgService.restore(fg.slug, ACTOR);
        expect(await prisma.fGIssuance.count({ where: { fg_id: fg.id } })).toBe(2);
    });

    test("clean deletes trashed FG and all locked/unlocked issuance rows", async () => {
        const fg = await createFixture("CASCADE");
        await fgService.softDelete(fg.slug, ACTOR);
        const result = await fgService.clean();
        expect(result.count).toBeGreaterThanOrEqual(1);
        expect(await prisma.finishGood.findUnique({ where: { id: fg.id } })).toBeNull();
        expect(await prisma.fGIssuance.count({ where: { fg_id: fg.id } })).toBe(0);
        expect(await prisma.issuanceChannel.count({ where: { code: CHANNEL_CODE } })).toBe(1);
    });

    test("clean does not delete issuance for active or other FG", async () => {
        const trashed = await createFixture("TRASHED");
        const active = await createFixture("ACTIVE");
        await fgService.softDelete(trashed.slug, ACTOR);
        await fgService.clean();
        expect(await prisma.fGIssuance.count({ where: { fg_id: active.id } })).toBe(2);
    });

    test("removed issuance DELETE path returns 404 without changing data", async () => {
        const fg = await createFixture("NO_DELETE");
        const response = await app.request(
            `/api/app/inventory/issuance/fg?fg_slug=${fg.slug}&year=2026&month=1&channel_code=${CHANNEL_CODE}`,
            { method: "DELETE", headers: { Authorization: `Bearer ${guardToken}` } },
        );
        expect(response.status).toBe(404);
        expect(await prisma.fGIssuance.count({ where: { fg_id: fg.id } })).toBe(2);
    });
});

describe("FG clean preserves finalized forecasts", () => {
    test("clean reports no purge if the FG is restored while waiting for its forecast lock", async () => {
        const fg = await createFixture("RESTORE-RACE");
        await prisma.forecast.create({ data: {
            fg_id: fg.id, month: 1, year: 2026, base_forecast: 10, final_forecast: 10,
            forecast_for: new Date(Date.UTC(2026, 0, 1)), generated_in: new Date(Date.UTC(2026, 0, 1)),
        } });
        await fgService.softDelete(fg.slug, ACTOR);
        const pool = new Pool({ connectionString: env.DATABASE_URL, max: 2 });
        const holder = await pool.connect();
        let pending: ReturnType<typeof fgService.clean> | undefined;
        try {
            await holder.query("BEGIN");
            const { rows: [blocker] } = await holder.query<{ pid: number }>("SELECT pg_backend_pid() AS pid");
            await holder.query('SELECT id FROM "forecasts" WHERE fg_id = $1 FOR UPDATE', [fg.id]);
            pending = fgService.clean();
            const deadline = Date.now() + 2000;
            let blocked = false;
            while (!blocked && Date.now() < deadline) {
                const { rows: [state] } = await pool.query<{ blocked: boolean }>(
                    "SELECT EXISTS (SELECT 1 FROM pg_stat_activity WHERE $1 = ANY(pg_blocking_pids(pid))) AS blocked",
                    [blocker!.pid],
                );
                blocked = state!.blocked;
                if (!blocked) await Bun.sleep(10);
            }
            expect(blocked).toBe(true);
            await fgService.restore(fg.slug, ACTOR);
            await holder.query("COMMIT");
            expect(await pending).toEqual({ count: 0, skipped_count: 0 });
            expect((await prisma.finishGood.findUniqueOrThrow({ where: { id: fg.id } })).deleted_at).toBeNull();
        } finally {
            await holder.query("ROLLBACK");
            await pending?.catch(() => undefined);
            holder.release();
            await pool.end();
        }
    });

    test("skips trashed FG with a FINALIZED forecast and reports skipped_count", async () => {
        const kept = await createFixture("FINALIZED");
        const purged = await createFixture("PURGED");
        await prisma.forecast.create({
            data: {
                fg_id: kept.id, month: 1, year: 2026, status: "FINALIZED", is_others_snapshot: false,
                base_forecast: 10, final_forecast: 10,
                forecast_for: new Date(Date.UTC(2026, 0, 1)), generated_in: new Date(Date.UTC(2026, 0, 1)),
            },
        });
        await fgService.softDelete(kept.slug, ACTOR);
        await fgService.softDelete(purged.slug, ACTOR);

        const result = await fgService.clean();

        expect(result.skipped_count).toBeGreaterThanOrEqual(1);
        expect(await prisma.finishGood.findUnique({ where: { id: kept.id } })).not.toBeNull();
        expect(await prisma.forecast.count({ where: { fg_id: kept.id } })).toBe(1);
        expect(await prisma.finishGood.findUnique({ where: { id: purged.id } })).toBeNull();
    });
});
