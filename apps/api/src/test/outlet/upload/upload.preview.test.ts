import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { redisClient } from "../../../config/redis.js";
import { NotFoundError } from "../../../lib/errors.js";
import { OUTLET_UPLOAD_PREVIEW_TTL_SECONDS } from "../../../modules/application/outlet/upload/upload.schema.js";
import {
    buildPreviewSession,
    getInvalidPreviewPage,
    previewSessionKey,
    readOwnedPreviewSession,
    readPreviewSession,
    savePreviewSession,
} from "../../../modules/application/outlet/upload/upload.shared.js";
import { prepareUpload } from "../../../modules/application/outlet/upload/upload.service.js";

const PREFIX = "UPW-";
const OUT = `${PREFIX}OUT`;
const FG = `${PREFIX}FG`;
const ACTOR = "upload.preview@test.local";
const OTHER = "upload.other@test.local";

const fileOf = (value: unknown): File =>
    new File([JSON.stringify(value)], "sales.json", { type: "application/json" });

const row = (over: Record<string, unknown> = {}) => ({
    outlet_code: OUT,
    product_code: FG,
    date: "2026-04-01",
    quantity: 1,
    ...over,
});

const REF = "upw-ref";

async function cleanup() {
    await prisma.outlet.deleteMany({ where: { code: { startsWith: PREFIX } } });
    await prisma.item.deleteMany({ where: { sku: { startsWith: PREFIX } } });
    await prisma.itemCategory.deleteMany({ where: { slug: REF } });
    await prisma.unit.deleteMany({ where: { slug: REF } });
    await prisma.finishGoodSize.deleteMany({ where: { size: 9942 } });
}

async function preparedWithInvalid() {
    return prepareUpload("SALES", fileOf([
        row({ date: "2026-04-01", quantity: 1 }),
        row({ date: "2026-04-02", quantity: 2 }),
        row({ date: "2026-04-03", quantity: "x" }),
        row({ date: "2026-04-04", quantity: null }),
        row({ date: "2026-04-05", quantity: -1 }),
    ]));
}

function sessionFor(prepared: Awaited<ReturnType<typeof prepareUpload>>, uploadId: string, owner = ACTOR) {
    return buildPreviewSession(prepared, {
        upload_id: uploadId,
        owner,
        replaces_existing: false,
        current_revision: null,
    });
}

beforeAll(async () => {
    await cleanup();
    await prisma.outlet.create({ data: { code: OUT, slug: "upw-out", name: "Preview Outlet" } });
    const [category, unit, size] = await Promise.all([
        prisma.itemCategory.upsert({ where: { slug: REF }, update: {}, create: { slug: REF, name: "UPW REF" } }),
        prisma.unit.upsert({ where: { slug: REF }, update: {}, create: { slug: REF, name: "UPW REF UNIT" } }),
        prisma.finishGoodSize.upsert({ where: { size: 9942 }, update: {}, create: { size: 9942 } }),
    ]);
    await prisma.item.create({ data: { sku: FG, type: "FG", name: "Preview FG", category_id: category.id, unit_id: unit.id, size_id: size.id, gender: "WOMEN", updated_by: PREFIX } });
});

afterAll(cleanup);

describe("preview sessions", () => {
    test("save then read round-trips owner, preview, rows and output hash with a bounded TTL", async () => {
        const prepared = await preparedWithInvalid();
        const uploadId = crypto.randomUUID();
        const session = sessionFor(prepared, uploadId);
        await savePreviewSession(uploadId, session);

        const loaded = await readPreviewSession(uploadId);
        expect(loaded).not.toBeNull();
        expect(loaded!.owner).toBe(ACTOR);
        expect(loaded!.preview.kind).toBe("SALES");
        expect(loaded!.preview.upload_id).toBe(uploadId);
        expect(loaded!.preview.expires_at.getTime()).toBe(session.preview.expires_at.getTime());
        expect(loaded!.rows).toEqual(prepared.rows);
        expect(loaded!.invalid).toHaveLength(3);
        expect(loaded!.output_hash).toBe(prepared.output_hash);

        const ttl = await redisClient.ttl(previewSessionKey(uploadId));
        expect(ttl).toBeGreaterThan(0);
        expect(ttl).toBeLessThanOrEqual(OUTLET_UPLOAD_PREVIEW_TTL_SECONDS);
    });

    test("unknown session id returns null", async () => {
        expect(await readPreviewSession(crypto.randomUUID())).toBeNull();
    });

    test("ownership and kind isolation return 404 via readOwnedPreviewSession", async () => {
        const prepared = await preparedWithInvalid();
        const uploadId = crypto.randomUUID();
        await savePreviewSession(uploadId, sessionFor(prepared, uploadId, ACTOR));

        const owned = await readOwnedPreviewSession(uploadId, ACTOR, "SALES");
        expect(owned.preview.upload_id).toBe(uploadId);

        await expect(readOwnedPreviewSession(uploadId, OTHER, "SALES")).rejects.toThrow(NotFoundError);
        await expect(readOwnedPreviewSession(uploadId, ACTOR, "BARDAT")).rejects.toThrow(NotFoundError);
        await expect(readOwnedPreviewSession(crypto.randomUUID(), ACTOR, "SALES")).rejects.toThrow(NotFoundError);
    });

    test("paginates invalid reports via GetPagination without exposing valid rows", async () => {
        const prepared = await preparedWithInvalid();
        const uploadId = crypto.randomUUID();
        await savePreviewSession(uploadId, sessionFor(prepared, uploadId));
        const session = await readOwnedPreviewSession(uploadId, ACTOR, "SALES");

        const first = getInvalidPreviewPage(session, { page: 1, take: 2 });
        expect(first.items).toHaveLength(2);
        expect(first.total).toBe(3);
        expect(first.page).toBe(1);
        expect(first.take).toBe(2);
        expect(first.query).toEqual({ page: 1, take: 2 });
        expect(first.items[0]!).toMatchObject({ row_number: 3, date: "2026-04-03" });
        expect(first.items[0]!).not.toHaveProperty("quantity");

        const second = getInvalidPreviewPage(session, { page: 2, take: 2 });
        expect(second.items).toHaveLength(1);
        expect(second.items[0]!.row_number).toBe(5);
    });

    test("BARDAT sessions keep their own kind and refuse SALES access", async () => {
        const prepared = await prepareUpload("BARDAT", fileOf([row({ quantity: 4 })]));
        const uploadId = crypto.randomUUID();
        await savePreviewSession(uploadId, sessionFor(prepared, uploadId));

        const loaded = await readOwnedPreviewSession(uploadId, ACTOR, "BARDAT");
        expect(loaded.preview.kind).toBe("BARDAT");
        expect(loaded.preview.summary.total_quantity).toBe(4);
        await expect(readOwnedPreviewSession(uploadId, ACTOR, "SALES")).rejects.toThrow(NotFoundError);
    });
});
