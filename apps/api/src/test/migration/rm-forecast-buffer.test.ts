import { afterEach, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import prisma from "../../config/prisma.js";

type IndexRow = { indexname: string; indexdef: string };
type ConstraintRow = { conname: string; def: string };
type PermissionRow = { slug: string; permissions: string[] };

const BUFFER_KEY = "forecast:rm:buffer";
const ADJUST_KEY = "forecast:rm:adjust";
const PERMISSION_SQL = readFileSync(
    join(import.meta.dir, "../../../prisma/migrations/20261103081755_rm_forecast_buffer_permission/migration.sql"),
    "utf8",
);

class Rollback extends Error {}

async function insertBuffer(name: string, percentage: number, isActive: boolean) {
    await prisma.$executeRaw`
        INSERT INTO "rm_forecast_buffers" ("name", "name_key", "percentage", "is_active", "updated_at")
        VALUES (${name}, ${name.toLowerCase()}, ${percentage}, ${isActive}, now())`;
}

afterEach(async () => {
    await prisma.$executeRaw`DELETE FROM "rm_forecast_buffers" WHERE "name_key" LIKE 'mig-test-%'`;
});

describe("rm_forecast_buffers migration", () => {
    test("creates the unique name_key index and the partial unique one-active index", async () => {
        const rows = await prisma.$queryRaw<IndexRow[]>`
            SELECT indexname, indexdef FROM pg_indexes
            WHERE schemaname = 'public' AND tablename = 'rm_forecast_buffers'`;
        const nameKey = rows.find((row) => row.indexname === "rm_forecast_buffers_name_key_key");
        expect(nameKey?.indexdef).toContain("UNIQUE");
        expect(nameKey?.indexdef).toContain("(name_key)");
        const oneActive = rows.find((row) => row.indexname === "rm_forecast_buffers_one_active");
        expect(oneActive?.indexdef).toContain("UNIQUE");
        expect(oneActive?.indexdef).toContain("WHERE (is_active = true)");
    });

    test("creates the named percentage CHECK", async () => {
        const rows = await prisma.$queryRaw<ConstraintRow[]>`
            SELECT conname, pg_get_constraintdef(oid) AS def FROM pg_constraint
            WHERE conrelid = 'rm_forecast_buffers'::regclass AND contype = 'c'`;
        expect(rows.map((row) => row.conname)).toEqual(["rm_forecast_buffers_percentage_check"]);
    });

    test("rejects percentage 0 and 1000, accepts the bounds", async () => {
        await expect(insertBuffer("mig-test-zero", 0, false)).rejects.toThrow();
        await expect(insertBuffer("mig-test-thousand", 1000, false)).rejects.toThrow();
        await insertBuffer("mig-test-min", 0.01, false);
        await insertBuffer("mig-test-max", 999.99, false);
    });

    test("rejects a second active row", async () => {
        await insertBuffer("mig-test-active-a", 10, true);
        await expect(insertBuffer("mig-test-active-b", 20, true)).rejects.toThrow();
    });

    test("rm_forecasts.buffer_percentage_snapshot is a nullable numeric(5,2)", async () => {
        const rows = await prisma.$queryRaw<
            Array<{ is_nullable: string; data_type: string; numeric_precision: number; numeric_scale: number }>
        >`
            SELECT is_nullable, data_type, numeric_precision, numeric_scale FROM information_schema.columns
            WHERE table_schema = 'public' AND table_name = 'rm_forecasts'
              AND column_name = 'buffer_percentage_snapshot'`;
        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({ is_nullable: "YES", data_type: "numeric", numeric_precision: 5, numeric_scale: 2 });
    });

    test("creates the named snapshot CHECK on rm_forecasts", async () => {
        const rows = await prisma.$queryRaw<ConstraintRow[]>`
            SELECT conname, pg_get_constraintdef(oid) AS def FROM pg_constraint
            WHERE conrelid = 'rm_forecasts'::regclass AND contype = 'c'
              AND conname = 'rm_forecasts_buffer_percentage_snapshot_check'`;
        expect(rows).toHaveLength(1);
        expect(rows[0]?.def).toContain("buffer_percentage_snapshot");
    });

    test("snapshot CHECK rejects 0 and negatives, NULL and bounds pass the CHECK", async () => {
        // The CHECK runs before the deferred-style FK trigger: a missing rm_id fails on the FK
        // only when the CHECK passes. This avoids creating a real raw material row.
        const insert = (snapshot: number | null) =>
            prisma.$executeRaw`
                INSERT INTO "rm_forecasts"
                    ("rm_id", "month", "year", "base_forecast", "final_forecast", "forecast_for", "generated_in",
                     "buffer_percentage_snapshot", "updated_at")
                VALUES ('mig-test-missing-rm', 1, 2099, 0, 0, '2099-01-01', '2099-01-01', ${snapshot}, now())`;
        const message = async (snapshot: number | null) => {
            try {
                await insert(snapshot);
                return "inserted";
            } catch (error) {
                return String(error);
            }
        };
        expect(await message(0)).toContain("rm_forecasts_buffer_percentage_snapshot_check");
        expect(await message(-1)).toContain("rm_forecasts_buffer_percentage_snapshot_check");
        // 1000 never reaches the CHECK: numeric(5,2) overflows first.
        expect(await message(1000)).toContain("numeric field overflow");
        for (const ok of [null, 0.01, 999.99]) {
            const result = await message(ok);
            expect(result).not.toContain("rm_forecasts_buffer_percentage_snapshot_check");
            expect(result).not.toBe("inserted");
        }
    });

    test("permission SQL grants the key only to roles holding forecast:rm:adjust, and is idempotent", async () => {
        const run = async (tx: Parameters<Parameters<typeof prisma.$transaction>[0]>[0]) => {
            const division = await tx.division.create({ data: { name: "Mig Test", slug: "mig-test-division" } });
            const posWith = await tx.position.create({ data: { name: "Mig With", slug: "mig-test-with" } });
            const posWithout = await tx.position.create({ data: { name: "Mig Without", slug: "mig-test-without" } });
            await tx.role.create({
                data: {
                    slug: "mig-test-with",
                    division_id: division.id,
                    position_id: posWith.id,
                    permissions: ["forecast:read", ADJUST_KEY],
                },
            });
            await tx.role.create({
                data: {
                    slug: "mig-test-without",
                    division_id: division.id,
                    position_id: posWithout.id,
                    permissions: ["forecast:read"],
                },
            });
            const read = () =>
                tx.$queryRaw<PermissionRow[]>`
                    SELECT slug, permissions FROM "roles" WHERE slug LIKE 'mig-test-%' ORDER BY slug`;

            await tx.$executeRawUnsafe(PERMISSION_SQL);
            const first = await read();
            await tx.$executeRawUnsafe(PERMISSION_SQL);
            const second = await read();
            return { first, second };
        };

        let outcome: Awaited<ReturnType<typeof run>> | undefined;
        try {
            await prisma.$transaction(async (tx) => {
                outcome = await run(tx);
                throw new Rollback();
            });
        } catch (error) {
            if (!(error instanceof Rollback)) throw error;
        }

        expect(outcome).toBeDefined();
        const withRole = outcome!.first.find((row) => row.slug === "mig-test-with");
        const withoutRole = outcome!.first.find((row) => row.slug === "mig-test-without");
        expect(withRole?.permissions).toEqual(["forecast:read", ADJUST_KEY, BUFFER_KEY]);
        expect(withoutRole?.permissions).toEqual(["forecast:read"]);
        expect(outcome!.second).toEqual(outcome!.first);

        const leftover = await prisma.role.count({ where: { slug: { startsWith: "mig-test-" } } });
        expect(leftover).toBe(0);
    });
});
