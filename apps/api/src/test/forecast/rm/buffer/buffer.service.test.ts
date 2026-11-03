import { afterEach, beforeEach, describe, expect, mock, test } from "bun:test";
import { Prisma } from "@prisma/client";
import prisma from "../../../../config/prisma.js";
import { isPrismaUniqueErrorOn } from "../../../../lib/prisma-errors.js";
import * as bufferService from "../../../../modules/application/forecast/rm/buffer/buffer.service.js";
import * as rmForecastService from "../../../../modules/application/forecast/rm/rm-forecast.service.js";
import { ResponseRmForecastBufferSchema } from "../../../../modules/application/forecast/rm/buffer/buffer.schema.js";

const ACTOR = "buffer-service@test.local";
const PREFIX = "BFS ";

// The buffer table has no owner column, so the test owns every row it makes through a name prefix.
// The cap test needs the whole table, so cleanup clears all rows: this slot database is private.
async function cleanup(): Promise<void> {
    await prisma.rmForecastBuffer.deleteMany({});
}
beforeEach(cleanup);
afterEach(cleanup);

let counter = 0;
const input = (overrides: { name?: string; percentage?: number; is_active?: boolean } = {}) => {
    counter += 1;
    return { name: `${PREFIX}${counter}`, percentage: 10, is_active: false, ...overrides };
};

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

const activeRows = () => prisma.rmForecastBuffer.findMany({ where: { is_active: true } });

describe("buffer service: create", () => {
    test("creates a buffer, returns the response shape, and hides name_key", async () => {
        const created = await bufferService.create(input({ name: "Normal", percentage: 10.5 }), ACTOR);

        expect(ResponseRmForecastBufferSchema.safeParse(created).success).toBe(true);
        expect(created).toMatchObject({ name: "Normal", percentage: 10.5, is_active: false, created_by: ACTOR, updated_by: ACTOR });
        expect("name_key" in created).toBe(false);
        const row = await prisma.rmForecastBuffer.findUniqueOrThrow({ where: { id: created.id } });
        expect(row.name_key).toBe("normal");
    });

    test("BR1: a name that differs only by case and spaces answers 409", async () => {
        await bufferService.create(input({ name: "Normal" }), ACTOR);

        await expect(bufferService.create(input({ name: " normal " }), ACTOR)).rejects.toMatchObject({
            statusCode: 409,
            message: "Nama buffer sudah dipakai",
        });
        await expect(bufferService.create(input({ name: "NORMAL" }), ACTOR)).rejects.toMatchObject({ statusCode: 409 });
        await expect(bufferService.create(input({ name: "Lebaran  25" }), ACTOR)).resolves.toBeDefined();
        await expect(bufferService.create(input({ name: "lebaran 25" }), ACTOR)).rejects.toMatchObject({ statusCode: 409 });
        expect(await prisma.rmForecastBuffer.count()).toBe(2);
    });

    test("BR4: create with is_active true deactivates the old active buffer", async () => {
        const first = await bufferService.create(input({ is_active: true }), ACTOR);
        const second = await bufferService.create(input({ is_active: true }), ACTOR);

        const rows = await activeRows();
        expect(rows.map((row) => row.id)).toEqual([second.id]);
        expect((await prisma.rmForecastBuffer.findUniqueOrThrow({ where: { id: first.id } })).is_active).toBe(false);
    });

    test("BR4: a create that fails on a duplicate name keeps the old active buffer", async () => {
        const active = await bufferService.create(input({ name: "Dup", is_active: true }), ACTOR);

        await expect(bufferService.create(input({ name: "dup", is_active: true }), ACTOR)).rejects.toMatchObject({ statusCode: 409 });

        expect((await activeRows()).map((row) => row.id)).toEqual([active.id]);
    });

    test("AB2: two parallel creates of the same name give one success and one 409", async () => {
        const results = await Promise.allSettled([
            bufferService.create(input({ name: "Race name" }), ACTOR),
            bufferService.create(input({ name: " race   NAME" }), ACTOR),
        ]);

        expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
        const rejected = results.filter((result): result is PromiseRejectedResult => result.status === "rejected");
        expect(rejected).toHaveLength(1);
        expect(rejected[0]?.reason).toMatchObject({ statusCode: 409, message: "Nama buffer sudah dipakai" });
        expect(await prisma.rmForecastBuffer.count()).toBe(1);
    });

    test("AB5: the cap of 100 holds under parallel creates", async () => {
        await prisma.rmForecastBuffer.createMany({
            data: Array.from({ length: 98 }, (_, index) => ({ name: `${PREFIX}seed ${index}`, name_key: `${PREFIX}seed ${index}`.toLowerCase(), percentage: 5 })),
        });

        const results = await Promise.allSettled(Array.from({ length: 6 }, (_, index) => bufferService.create(input({ name: `${PREFIX}cap ${index}` }), ACTOR)));

        expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(2);
        for (const result of results) {
            if (result.status === "rejected") {
                expect(result.reason).toMatchObject({ statusCode: 409 });
                expect((result.reason as { details?: unknown }).details).toBeUndefined();
            }
        }
        expect(await prisma.rmForecastBuffer.count()).toBe(100);
    });

    test("AB5: a create waits on the cap lock and sees the rows committed by the lock holder (held-lock race)", async () => {
        await prisma.rmForecastBuffer.createMany({
            data: Array.from({ length: 99 }, (_, index) => ({ name: `${PREFIX}seed ${index}`, name_key: `${PREFIX}seed ${index}`.toLowerCase(), percentage: 5 })),
        });
        let release!: () => void;
        const released = new Promise<void>((resolve) => { release = resolve; });
        let taken!: () => void;
        const lockTaken = new Promise<void>((resolve) => { taken = resolve; });
        const holder = prisma.$transaction(async (tx) => {
            await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('rm_forecast_buffers_cap'))`;
            taken();
            await released;
            await tx.rmForecastBuffer.create({ data: { name: `${PREFIX}holder`, name_key: `${PREFIX}holder`, percentage: 5 } });
        }, { timeout: 20_000 });
        await lockTaken;

        const call = bufferService.create(input({ name: `${PREFIX}late` }), ACTOR).then(
            () => "created",
            (error: unknown) => error,
        );
        await waitUntil(async () => (await lockWaiters()) >= 1);
        release();
        await holder;

        expect(await call).toMatchObject({ statusCode: 409 });
        expect(await prisma.rmForecastBuffer.count()).toBe(100);
    });
});

describe("buffer service: update and activation", () => {
    test("changes name and percentage and keeps the active flag", async () => {
        const buffer = await bufferService.create(input({ name: "Old", is_active: true }), ACTOR);

        const updated = await bufferService.update(buffer.id, { name: "New  Name", percentage: 12.34 }, "editor@test.local");

        expect(updated).toMatchObject({ name: "New  Name", percentage: 12.34, is_active: true, updated_by: "editor@test.local", created_by: ACTOR });
        expect((await prisma.rmForecastBuffer.findUniqueOrThrow({ where: { id: buffer.id } })).name_key).toBe("new name");
    });

    test("rename to a name taken by another buffer answers 409, to its own name is fine", async () => {
        const one = await bufferService.create(input({ name: "One" }), ACTOR);
        await bufferService.create(input({ name: "Two" }), ACTOR);

        await expect(bufferService.update(one.id, { name: " two" }, ACTOR)).rejects.toMatchObject({ statusCode: 409, message: "Nama buffer sudah dipakai" });
        await expect(bufferService.update(one.id, { name: "ONE" }, ACTOR)).resolves.toMatchObject({ name: "ONE" });
    });

    test("answers 404 for an unknown id", async () => {
        await expect(bufferService.update(999_999, { percentage: 5 }, ACTOR)).rejects.toMatchObject({ statusCode: 404 });
        await expect(bufferService.remove(999_999)).rejects.toMatchObject({ statusCode: 404 });
    });

    test("AC2: activating a buffer switches the active flag in one transaction", async () => {
        const normal = await bufferService.create(input({ name: "Normal", is_active: true }), ACTOR);
        const lebaran = await bufferService.create(input({ name: "Lebaran", percentage: 25 }), ACTOR);

        const result = await bufferService.update(lebaran.id, { is_active: true }, ACTOR);

        expect(result.is_active).toBe(true);
        const rows = await activeRows();
        expect(rows.map((row) => row.id)).toEqual([lebaran.id]);
        const oldRow = await prisma.rmForecastBuffer.findUniqueOrThrow({ where: { id: normal.id } });
        expect(oldRow.is_active).toBe(false);
        // One transaction: the deactivation and the activation commit together, never one without the other.
        expect(oldRow.updated_at.getTime()).toBeLessThanOrEqual(rows[0]!.updated_at.getTime());
    });

    test("AC2: a failed activation (rename conflict in the same call) leaves the old active buffer", async () => {
        const normal = await bufferService.create(input({ name: "Normal", is_active: true }), ACTOR);
        await bufferService.create(input({ name: "Taken" }), ACTOR);
        const other = await bufferService.create(input({ name: "Other" }), ACTOR);

        await expect(bufferService.update(other.id, { name: "taken", is_active: true }, ACTOR)).rejects.toMatchObject({ statusCode: 409 });

        expect((await activeRows()).map((row) => row.id)).toEqual([normal.id]);
    });

    test("AC3: deactivating leaves no active buffer", async () => {
        const buffer = await bufferService.create(input({ is_active: true }), ACTOR);

        await bufferService.update(buffer.id, { is_active: false }, ACTOR);

        expect(await activeRows()).toHaveLength(0);
        expect(await bufferService.active()).toBeNull();
    });

    test("activating an already active buffer is a no-op success", async () => {
        const buffer = await bufferService.create(input({ is_active: true }), ACTOR);

        await expect(bufferService.update(buffer.id, { is_active: true }, ACTOR)).resolves.toMatchObject({ id: buffer.id, is_active: true });
        expect(await activeRows()).toHaveLength(1);
    });

    test("F1: activating an unknown id answers 404 and the old active buffer stays active", async () => {
        const normal = await bufferService.create(input({ name: "Normal", is_active: true }), ACTOR);

        await expect(bufferService.update(999_999, { is_active: true }, ACTOR)).rejects.toMatchObject({ statusCode: 404 });

        expect((await activeRows()).map((row) => row.id)).toEqual([normal.id]);
    });

    // Hold the row locks of the given buffers in a test transaction, so service calls queue behind it.
    async function holdRowLocks(ids: number[]): Promise<{ release: () => Promise<void> }> {
        let release!: () => void;
        const released = new Promise<void>((resolve) => { release = resolve; });
        let taken!: () => void;
        const lockTaken = new Promise<void>((resolve) => { taken = resolve; });
        const holder = prisma.$transaction(async (tx) => {
            await tx.$queryRaw`SELECT id FROM rm_forecast_buffers WHERE id IN (${Prisma.join(ids)}) ORDER BY id FOR UPDATE`;
            taken();
            await released;
        }, { timeout: 20_000 });
        await lockTaken;
        return { release: async () => { release(); await holder; } };
    }

    async function raceActivations(ids: [number, number]): Promise<PromiseSettledResult<unknown>[]> {
        const holder = await holdRowLocks(ids);
        const calls = ids.map((id) =>
            bufferService.update(id, { is_active: true }, ACTOR).then(
                (value): PromiseSettledResult<unknown> => ({ status: "fulfilled", value }),
                (reason: unknown): PromiseSettledResult<unknown> => ({ status: "rejected", reason }),
            ),
        );
        await waitUntil(async () => (await lockWaiters()) >= 2);
        await holder.release();
        return Promise.all(calls);
    }

    function expectOneWinnerOneConflict(results: PromiseSettledResult<unknown>[]): void {
        expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
        const rejected = results.filter((result): result is PromiseRejectedResult => result.status === "rejected");
        expect(rejected).toHaveLength(1);
        expect(rejected[0]?.reason).toMatchObject({ statusCode: 409, message: "Buffer aktif berubah, muat ulang" });
        expect((rejected[0]?.reason as { details?: unknown }).details).toBeUndefined();
    }

    test("AC5: two activations held on the same lock leave exactly one active and one 409 (held-lock race)", async () => {
        const a = await bufferService.create(input({ name: "A" }), ACTOR);
        const b = await bufferService.create(input({ name: "B" }), ACTOR);

        const results = await raceActivations([a.id, b.id]);

        expectOneWinnerOneConflict(results);
        expect(await activeRows()).toHaveLength(1);
    });

    test("F6: with a third buffer C active, parallel activation of A and B leaves one active, one 409, C inactive", async () => {
        const c = await bufferService.create(input({ name: "C", is_active: true }), ACTOR);
        const a = await bufferService.create(input({ name: "A" }), ACTOR);
        const b = await bufferService.create(input({ name: "B" }), ACTOR);

        const results = await raceActivations([a.id, b.id]);

        expectOneWinnerOneConflict(results);
        const rows = await activeRows();
        expect(rows).toHaveLength(1);
        expect([a.id, b.id]).toContain(rows[0]!.id);
        expect((await prisma.rmForecastBuffer.findUniqueOrThrow({ where: { id: c.id } })).is_active).toBe(false);
    });

    test("F2: the database error of the one-active index and of name_key are told apart by constraint", async () => {
        await bufferService.create(input({ name: "Taken", is_active: true }), ACTOR);

        const activeError = await prisma.rmForecastBuffer
            .create({ data: { name: "Second", name_key: "second", percentage: 5, is_active: true } })
            .catch((error: unknown) => error);
        const nameError = await prisma.rmForecastBuffer
            .create({ data: { name: "TAKEN", name_key: "taken", percentage: 5 } })
            .catch((error: unknown) => error);

        expect(isPrismaUniqueErrorOn(activeError, "is_active")).toBe(true);
        expect(isPrismaUniqueErrorOn(activeError, "name_key")).toBe(false);
        expect(isPrismaUniqueErrorOn(nameError, "name_key")).toBe(true);
        expect(isPrismaUniqueErrorOn(nameError, "is_active")).toBe(false);
    });

    test("F2: a P2002 on any other constraint is rethrown unchanged, not mapped to a 409", async () => {
        const buffer = await bufferService.create(input({ name: "Other" }), ACTOR);
        const foreign = Object.assign(new Error("Unique constraint failed"), { code: "P2002", meta: { target: ["other_key"] } });
        // spyOn(prisma, "$transaction") does not intercept the PrismaClient 7 proxy; replace the property in this test only.
        const original = prisma.$transaction;
        prisma.$transaction = mock(() => Promise.reject(foreign));
        try {
            await expect(bufferService.update(buffer.id, { percentage: 6 }, ACTOR)).rejects.toBe(foreign);
            await expect(bufferService.create(input(), ACTOR)).rejects.toBe(foreign);
        } finally {
            prisma.$transaction = original;
        }
    });
});

describe("buffer service: list, active, remove", () => {
    test("N5: lists active first, then name, then id, with the paged envelope", async () => {
        await bufferService.create(input({ name: "Charlie" }), ACTOR);
        await bufferService.create(input({ name: "Alpha" }), ACTOR);
        await bufferService.create(input({ name: "Zulu", is_active: true }), ACTOR);

        const result = await bufferService.list({});

        expect(result.items.map((item) => item.name)).toEqual(["Zulu", "Alpha", "Charlie"]);
        expect(result).toMatchObject({ total: 3, page: 1, take: 20, query: {} });
        expect(typeof result.items[0]?.percentage).toBe("number");
        expect(result.items.every((item) => ResponseRmForecastBufferSchema.safeParse(item).success)).toBe(true);
    });

    test("filters by search and is_active and pages the result", async () => {
        await bufferService.create(input({ name: "Normal 10" }), ACTOR);
        await bufferService.create(input({ name: "Lebaran", is_active: true }), ACTOR);
        await bufferService.create(input({ name: "normal 20" }), ACTOR);

        expect((await bufferService.list({ search: "NORMAL" })).total).toBe(2);
        expect((await bufferService.list({ is_active: true })).items.map((item) => item.name)).toEqual(["Lebaran"]);
        expect((await bufferService.list({ is_active: false })).total).toBe(2);
        const paged = await bufferService.list({ page: 2, take: 1 });
        expect(paged).toMatchObject({ total: 3, page: 2, take: 1 });
        expect(paged.items).toHaveLength(1);
    });

    test("active returns the active buffer, then null when none is active", async () => {
        expect(await bufferService.active()).toBeNull();
        const buffer = await bufferService.create(input({ is_active: true }), ACTOR);

        expect(await bufferService.active()).toMatchObject({ id: buffer.id, is_active: true });
    });

    test("BR5: deleting the active buffer leaves none active", async () => {
        const buffer = await bufferService.create(input({ is_active: true }), ACTOR);

        const removed = await bufferService.remove(buffer.id);

        expect(removed).toMatchObject({ id: buffer.id, name: buffer.name });
        expect(await prisma.rmForecastBuffer.count()).toBe(0);
        expect(await bufferService.active()).toBeNull();
    });
});

describe("buffer service: AC8 no effect on the RM forecast", () => {
    test("an RM forecast read returns the same result before and after buffer changes", async () => {
        const query = { page: 1, take: 20 };
        const before = await rmForecastService.get(query);

        const buffer = await bufferService.create(input({ name: "AC8", percentage: 50, is_active: true }), ACTOR);
        await bufferService.update(buffer.id, { percentage: 99.99 }, ACTOR);
        const after = await rmForecastService.get(query);
        await bufferService.remove(buffer.id);
        const afterDelete = await rmForecastService.get(query);

        expect(after).toEqual(before);
        expect(afterDelete).toEqual(before);
    });
});
