import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ConflictError, NotFoundError } from "../../../lib/errors.js";
import prisma from "../../../config/prisma.js";
import { redisClient } from "../../../config/redis.js";
import {
    acquireRedisLease,
    periodLockKey,
    previewSessionKey,
    releaseRedisLease,
    renewRedisLease,
    resolveOutletPeriodPath,
    sessionLockKey,
} from "../../../modules/application/outlet/upload/upload.shared.js";
import {
    execute,
    getPreview,
    preview,
} from "../../../modules/application/outlet/upload/upload.service.js";

const PREFIX = "UPX-";
const OUT = `${PREFIX}OUT`;
const FG = `${PREFIX}FG`;
const ACTOR = "upload.execute@test.local";
const OTHER = "upload.execute.other@test.local";

const fileOf = (rows: unknown[], name = "sales.json"): File =>
    new File([JSON.stringify(rows)], name, { type: "application/json" });

const row = (over: Record<string, unknown> = {}) => ({
    outlet_code: OUT,
    product_code: FG,
    date: "2026-04-01",
    quantity: 1,
    ...over,
});

let storageRoot = "";

const activePath = (kind: "SALES" | "BARDAT", year: number, month: number) =>
    resolveOutletPeriodPath(kind, year, month);

const activeBytes = async (kind: "SALES" | "BARDAT", year: number, month: number): Promise<string | null> =>
    readFile(activePath(kind, year, month), "utf8").catch(() => null);

const sha = (bytes: string) => createHash("sha256").update(Buffer.from(bytes)).digest("hex");

const REF = "upx-ref";

async function cleanup() {
    await prisma.outlet.deleteMany({ where: { code: { startsWith: PREFIX } } });
    await prisma.item.deleteMany({ where: { sku: { startsWith: PREFIX } } });
    await prisma.itemCategory.deleteMany({ where: { slug: REF } });
    await prisma.unit.deleteMany({ where: { slug: REF } });
    await prisma.finishGoodSize.deleteMany({ where: { size: 9943 } });
    const keys = await redisClient.keys("outlet:json:*");
    if (keys.length > 0) await redisClient.del(...keys);
}

beforeAll(async () => {
    storageRoot = await mkdtemp(join(tmpdir(), "outlet-json-"));
    process.env.OUTLET_JSON_STORAGE_DIR = storageRoot;
    await cleanup();
    await prisma.outlet.create({ data: { code: OUT, slug: "upx-out", name: "Execute Outlet" } });
    const [category, unit, size] = await Promise.all([
        prisma.itemCategory.upsert({ where: { slug: REF }, update: {}, create: { slug: REF, name: "UPX REF" } }),
        prisma.unit.upsert({ where: { slug: REF }, update: {}, create: { slug: REF, name: "UPX REF UNIT" } }),
        prisma.finishGoodSize.upsert({ where: { size: 9943 }, update: {}, create: { size: 9943 } }),
    ]);
    await prisma.item.create({ data: { sku: FG, type: "FG", name: "Execute FG", category_id: category.id, unit_id: unit.id, size_id: size.id, gender: "WOMEN", updated_by: PREFIX } });
});

afterAll(async () => {
    delete process.env.OUTLET_JSON_STORAGE_DIR;
    await cleanup();
    await rm(storageRoot, { recursive: true, force: true });
});

describe("preview", () => {
    test("does not create or replace the active file", async () => {
        const dto = await preview("SALES", fileOf([row({ date: "2026-01-05" })]), ACTOR);
        expect(dto.replaces_existing).toBe(false);
        expect(dto.current_revision).toBeNull();
        expect(await activeBytes("SALES", 2026, 1)).toBeNull();
    });

    test("getPreview paginates invalid rows and omits valid rows", async () => {
        const dto = await preview("SALES", fileOf([
            row({ date: "2026-01-06", quantity: 1 }),
            row({ date: "2026-01-07", quantity: "x" }),
            row({ date: "2026-01-08", quantity: null }),
            row({ date: "2026-01-09", quantity: -1 }),
        ]), ACTOR);
        const detail = await getPreview("SALES", dto.upload_id, { page: 1, take: 2 }, ACTOR);
        expect(detail.preview.upload_id).toBe(dto.upload_id);
        expect(detail.invalid.total).toBe(3);
        expect(detail.invalid.items).toHaveLength(2);
        expect(detail).not.toHaveProperty("rows");
        await expect(getPreview("SALES", dto.upload_id, { page: 1, take: 2 }, OTHER)).rejects.toThrow(NotFoundError);
        await expect(getPreview("BARDAT", dto.upload_id, { page: 1, take: 2 }, ACTOR)).rejects.toThrow(NotFoundError);
    });
});

describe("execute", () => {
    test("an identical new upload rejects a master deleted after preview", async () => {
        const file = fileOf([row({ date: "2026-10-01", quantity: 4 })]);
        const first = await preview("SALES", file, ACTOR);
        await execute("SALES", { upload_id: first.upload_id }, ACTOR);
        const next = await preview("SALES", file, ACTOR);
        const committed = await activeBytes("SALES", 2026, 10);
        await prisma.item.update({ where: { sku: FG }, data: { deleted_at: new Date() } });
        try {
            await expect(execute("SALES", { upload_id: next.upload_id }, ACTOR)).rejects.toThrow(ConflictError);
            expect(await activeBytes("SALES", 2026, 10)).toBe(committed);
        } finally {
            await prisma.item.update({ where: { sku: FG }, data: { deleted_at: null } });
        }
    });

    test("AC4: an item sent to Trash after the preview refuses the save with 409 and keeps the file", async () => {
        const seed = await preview("SALES", fileOf([row({ date: "2026-11-01", quantity: 1 })]), ACTOR);
        await execute("SALES", { upload_id: seed.upload_id }, ACTOR);
        const committed = await activeBytes("SALES", 2026, 11);
        expect(committed).not.toBeNull();
        const dto = await preview("SALES", fileOf([row({ date: "2026-11-02", quantity: 3 })]), ACTOR);
        await prisma.item.update({ where: { sku: FG }, data: { deleted_at: new Date() } });
        try {
            await expect(execute("SALES", { upload_id: dto.upload_id }, ACTOR)).rejects.toMatchObject({
                statusCode: 409, message: "Master berubah sejak preview, buat preview ulang",
            });
            expect(await activeBytes("SALES", 2026, 11)).toBe(committed);
        } finally {
            await prisma.item.update({ where: { sku: FG }, data: { deleted_at: null } });
        }
    });

    test("writes the active file, returns a receipt, and replays it without rewriting", async () => {
        const dto = await preview("SALES", fileOf([row({ date: "2026-02-10", quantity: 7 })]), ACTOR);
        const first = await execute("SALES", { upload_id: dto.upload_id }, ACTOR);
        const expected = JSON.stringify([{ outlet_code: OUT, product_code: FG, date: "2026-02-10", quantity: 7 }]);
        expect(await activeBytes("SALES", 2026, 2)).toBe(expected);
        expect(first.revision).toBe(sha(expected));
        expect(first.replaced).toBe(false);
        expect(first.stored_rows).toBe(1);
        expect(first.invalid_rows).toBe(0);

        const second = await execute("SALES", { upload_id: dto.upload_id }, ACTOR);
        expect(second.revision).toBe(first.revision);
        expect(second.saved_at.getTime()).toBe(first.saved_at.getTime());
        expect(await activeBytes("SALES", 2026, 2)).toBe(expected);
    });

    test("replace swaps the whole month including dropped rows", async () => {
        const first = await preview("SALES", fileOf([
            row({ date: "2026-03-01", quantity: 1 }),
            row({ date: "2026-03-02", quantity: 2 }),
        ]), ACTOR);
        await execute("SALES", { upload_id: first.upload_id }, ACTOR);

        const second = await preview("SALES", fileOf([row({ date: "2026-03-03", quantity: 5 })]), ACTOR);
        expect(second.replaces_existing).toBe(true);
        expect(second.current_revision).toBe(sha(await activeBytes("SALES", 2026, 3) ?? ""));
        const result = await execute("SALES", { upload_id: second.upload_id }, ACTOR);
        expect(result.replaced).toBe(true);
        expect(await activeBytes("SALES", 2026, 3)).toBe(
            JSON.stringify([{ outlet_code: OUT, product_code: FG, date: "2026-03-03", quantity: 5 }]),
        );
    });

    test("a stale preview loses the period race to the first commit (409)", async () => {
        const p1 = await preview("SALES", fileOf([row({ date: "2026-04-01", quantity: 1 })]), ACTOR);
        const p2 = await preview("SALES", fileOf([row({ date: "2026-04-01", quantity: 2 })]), ACTOR);
        await execute("SALES", { upload_id: p1.upload_id }, ACTOR);
        const committed = await activeBytes("SALES", 2026, 4);
        await expect(execute("SALES", { upload_id: p2.upload_id }, ACTOR)).rejects.toThrow(ConflictError);
        expect(await activeBytes("SALES", 2026, 4)).toBe(committed);
    });

    test("conflicting kinds for the same month commit independently", async () => {
        const sales = await preview("SALES", fileOf([row({ date: "2026-05-01", quantity: 1 })]), ACTOR);
        const bardat = await preview("BARDAT", fileOf([row({ date: "2026-05-01", quantity: 9 })], "bardat.json"), ACTOR);
        await execute("SALES", { upload_id: sales.upload_id }, ACTOR);
        await execute("BARDAT", { upload_id: bardat.upload_id }, ACTOR);
        expect(await activeBytes("SALES", 2026, 5)).toContain('"quantity":1');
        expect(await activeBytes("BARDAT", 2026, 5)).toContain('"quantity":9');
    });

    test("ownership and kind isolation reject execute with 404", async () => {
        const dto = await preview("SALES", fileOf([row({ date: "2026-06-01" })]), ACTOR);
        await expect(execute("SALES", { upload_id: dto.upload_id }, OTHER)).rejects.toThrow(NotFoundError);
        await expect(execute("BARDAT", { upload_id: dto.upload_id }, ACTOR)).rejects.toThrow(NotFoundError);
        await expect(execute("SALES", { upload_id: crypto.randomUUID() }, ACTOR)).rejects.toThrow(NotFoundError);
    });

    test("recovers when the receipt write is lost after rename", async () => {
        const seed = await preview("SALES", fileOf([row({ date: "2026-07-01", quantity: 3 })]), ACTOR);
        const originalSession = await redisClient.get(previewSessionKey(seed.upload_id));
        if (!originalSession) throw new Error("Missing preview session");
        await execute("SALES", { upload_id: seed.upload_id }, ACTOR);
        const committed = await activeBytes("SALES", 2026, 7);

        // Simulate a lost receipt: reinstall the original preview session.
        await redisClient.setex(
            previewSessionKey(seed.upload_id),
            1800,
            originalSession,
        );

        const recovered = await execute("SALES", { upload_id: seed.upload_id }, ACTOR);
        expect(recovered.revision).toBe(sha(committed ?? ""));
        expect(recovered.replaced).toBe(true);
        expect(await activeBytes("SALES", 2026, 7)).toBe(committed);
    });

    test("a lease held by another owner blocks execute and preserves the old file", async () => {
        const seed = await preview("SALES", fileOf([row({ date: "2026-08-01", quantity: 1 })]), ACTOR);
        await execute("SALES", { upload_id: seed.upload_id }, ACTOR);
        const committed = await activeBytes("SALES", 2026, 8);

        const next = await preview("SALES", fileOf([row({ date: "2026-08-01", quantity: 2 })]), ACTOR);
        const held = await acquireRedisLease(periodLockKey("SALES", 2026, 8));
        await expect(execute("SALES", { upload_id: next.upload_id }, ACTOR)).rejects.toThrow(ConflictError);
        await releaseRedisLease(held);
        expect(await activeBytes("SALES", 2026, 8)).toBe(committed);
    });

    test("a held session lease blocks a duplicate execute", async () => {
        const seed = await preview("SALES", fileOf([row({ date: "2026-09-01", quantity: 1 })]), ACTOR);
        const held = await acquireRedisLease(sessionLockKey(seed.upload_id));
        await expect(execute("SALES", { upload_id: seed.upload_id }, ACTOR)).rejects.toThrow(ConflictError);
        await releaseRedisLease(held);
    });
});

describe("redis compare-token lease", () => {
    test("an old token cannot release or renew a newer owner's lease", async () => {
        const lease = await acquireRedisLease("outlet:json:execute:test-lease");
        await redisClient.set("outlet:json:execute:test-lease", "newer-owner", "PX", 120_000);
        await releaseRedisLease(lease);
        expect(await redisClient.get("outlet:json:execute:test-lease")).toBe("newer-owner");
        expect(await renewRedisLease(lease)).toBe(false);
        await redisClient.del("outlet:json:execute:test-lease");
    });
});
