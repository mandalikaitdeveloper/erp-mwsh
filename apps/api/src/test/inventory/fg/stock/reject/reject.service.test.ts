import { afterAll, afterEach, beforeEach, describe, expect, setSystemTime, spyOn, test } from "bun:test";
import { ResponseRejectFGSchema } from "@erp/shared/inventory/fg/stock/reject/reject.schema";
import { ResponseDocumentAttachmentSchema } from "@erp/shared/inventory/document-attachment/document-attachment.schema";
import pg from "pg";
import prisma from "../../../../../config/prisma.js";
import * as s3Lib from "../../../../../lib/s3.js";
import { ensureQcWarehouse } from "../../../../fixtures/qc-warehouse.js";
import * as rejectService from "../../../../../modules/application/inventory/fg/stock/reject/reject.service.js";

// S06: FG reject reclassifies GOOD to REJECT at one location; reverse restores it once (ST-02/04/05/06/07/13).
const ACTOR = { id: "fg-reject-actor", email: "fg-reject.test@test.local" };
const OTHER_ACTOR = { id: "fg-reject-other", email: "fg-reject.test@test.local" };
const P = "RJT-";
const putSpy = spyOn(s3Lib, "putObject").mockImplementation(async () => {});
const deleteSpy = spyOn(s3Lib, "deleteObject").mockImplementation(async () => {});
const presignSpy = spyOn(s3Lib, "presignUrl").mockImplementation((key: string) => `https://s3.test/${key}`);

// The business day and month follow the clock of each test (set in beforeEach), not the clock at module load.
let today = "";
let period = new Date(0);
const ids = { fg: "", wh: "", wh2: "", outlet: "" };

async function cleanup() {
    const docs = await prisma.stockConditionDocument.findMany({ where: { created_by: ACTOR.email }, select: { id: true } });
    const docIds = docs.map((doc) => doc.id);
    await prisma.stockMovement.deleteMany({ where: { OR: [{ created_by: ACTOR.email }, { condition_document_id: { in: docIds } }] } });
    await prisma.stockDocumentAttachment.deleteMany({ where: { document_id: { in: docIds } } });
    // Reversal documents reference their original (FK RESTRICT): delete them first.
    await prisma.stockConditionDocument.deleteMany({ where: { id: { in: docIds }, reversal_of_id: { not: null } } });
    await prisma.stockConditionDocument.deleteMany({ where: { id: { in: docIds } } });
    await prisma.fGStock.deleteMany({ where: { fg: { code: { startsWith: P } } } });
    await prisma.finishGood.deleteMany({ where: { code: { startsWith: P } } });
    await prisma.warehouse.deleteMany({ where: { slug: { startsWith: "rjt-" } } });
    await prisma.outlet.deleteMany({ where: { code: { startsWith: P } } });
    // Each test starts the monthly number at 1 (#135); this file owns the reject sequence rows.
    await prisma.stockDocumentSequence.deleteMany();
}

beforeEach(async () => {
    await cleanup();
    today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
    period = new Date(`${today.slice(0, 7)}-01T00:00:00.000Z`);
    putSpy.mockClear();
    deleteSpy.mockClear();
    ids.fg = (await prisma.finishGood.create({ data: { code: `${P}FG`, slug: "rjt-fg", name: "Reject FG" } })).id;
    ids.wh = (await prisma.warehouse.create({ data: { slug: "rjt-wh", name: "Reject WH", type: ["FINISH_GOODS"] } })).id;
    ids.wh2 = (await prisma.warehouse.create({ data: { slug: "rjt-wh-2", name: "Reject WH 2", type: ["FINISH_GOODS"] } })).id;
    ids.outlet = (await prisma.outlet.create({ data: { code: `${P}OUT`, slug: "rjt-outlet", name: "Reject Outlet" } })).id;
    await prisma.fGStock.createMany({ data: [
        { fg_id: ids.fg, location_id: ids.wh, stock_condition: "GOOD", period_month: period, qty: 50 },
        { fg_id: ids.fg, location_id: ids.wh2, stock_condition: "GOOD", period_month: period, qty: 30 },
        { fg_id: ids.fg, location_id: ids.outlet, stock_condition: "GOOD", period_month: period, qty: 20 },
    ] });
});
afterEach(cleanup);
afterAll(() => {
    putSpy.mockRestore();
    deleteSpy.mockRestore();
    presignSpy.mockRestore();
});

const balance = async (location_id: string, stock_condition: "GOOD" | "REJECT") =>
    (await prisma.fGStock.findUnique({ where: { fg_stock_period_unique: { fg_id: ids.fg, location_id, stock_condition, period_month: period } } }))?.qty ?? 0;

const request = (overrides: Partial<Parameters<typeof rejectService.create>[0]> = {}) => ({
    fg_slug: "rjt-fg", location_type: "WAREHOUSE" as const, location_slug: "rjt-wh", occurred_on: today,
    qty: 3, reason: "Kemasan rusak", idempotency_key: crypto.randomUUID(), ...overrides,
});

const pdf = (name = "bukti.pdf") => new File([Buffer.concat([Buffer.from("%PDF-1.7\n"), Buffer.alloc(16)])], name, { type: "application/pdf" });

describe("rejectService.create", () => {
    test("GOOD 50 becomes GOOD 47 and REJECT 3; the physical total stays 50 (ST-02, ST-13)", async () => {
        const { document, replayed } = await rejectService.create(request(), ACTOR);
        expect(replayed).toBe(false);
        expect(ResponseRejectFGSchema.parse(document)).toEqual(document);
        expect(document).toMatchObject({
            status: "POSTED", operation: "RECLASSIFY", version: 1, qty: 3, occurred_on: today,
            fg: { slug: "rjt-fg", code: `${P}FG`, name: "Reject FG" },
            location: { type: "WAREHOUSE", slug: "rjt-wh", name: "Reject WH" },
            balances: { good: { before: 50, after: 47 }, reject: { before: 0, after: 3 } },
            reversal_of: null, reversed_by: null, attachments: [], created_by: ACTOR.email,
        });
        expect(await balance(ids.wh, "GOOD")).toBe(47);
        expect(await balance(ids.wh, "REJECT")).toBe(3);
        expect(await balance(ids.wh2, "GOOD")).toBe(30);
        const movements = await prisma.stockMovement.findMany({ where: { posting_group_id: document.posting_group_id } });
        expect(movements).toHaveLength(2);
        expect(new Set(movements.map((m) => m.location_id))).toEqual(new Set([ids.wh]));
        expect(movements.every((m) => m.condition_document_id !== null)).toBe(true);
    });

    test("an outlet keeps its own reject balance (ST-03)", async () => {
        const { document } = await rejectService.create(request({ location_type: "OUTLET", location_slug: "rjt-outlet", qty: 5 }), ACTOR);
        expect(document.location).toEqual({ type: "OUTLET", slug: "rjt-outlet", name: "Reject Outlet" });
        expect(await balance(ids.outlet, "GOOD")).toBe(15);
        expect(await balance(ids.outlet, "REJECT")).toBe(5);
        expect(await balance(ids.wh, "REJECT")).toBe(0);
    });

    test("the full GOOD balance can be rejected; more than GOOD is rejected without any change (ST-04)", async () => {
        await rejectService.create(request({ qty: 50 }), ACTOR);
        expect(await balance(ids.wh, "GOOD")).toBe(0);
        await expect(rejectService.create(request({ qty: 1 }), ACTOR)).rejects.toMatchObject({ statusCode: 400, code: "STOCK_INSUFFICIENT" });
        expect(await prisma.stockConditionDocument.count({ where: { created_by: ACTOR.email } })).toBe(1);
        expect(await prisma.stockMovement.count({ where: { entity_id: ids.fg } })).toBe(2);
    });

    test("an identical retry replays the first document; a different payload is a conflict (ST-05)", async () => {
        const body = request();
        const first = await rejectService.create(body, ACTOR);
        const retry = await rejectService.create({ ...body }, ACTOR);
        expect(retry).toEqual({ document: first.document, replayed: true });
        await expect(rejectService.create({ ...body, qty: 4 }, ACTOR)).rejects.toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });
        expect((await rejectService.create(body, OTHER_ACTOR)).replayed).toBe(false);
        expect(await balance(ids.wh, "REJECT")).toBe(6);
    });

    test("concurrent rejects never make GOOD negative (ST-06)", async () => {
        const settled = await Promise.allSettled([
            rejectService.create(request({ qty: 30 }), ACTOR),
            rejectService.create(request({ qty: 30 }), ACTOR),
        ]);
        expect(settled.filter((s) => s.status === "fulfilled")).toHaveLength(1);
        expect(await balance(ids.wh, "GOOD")).toBe(20);
        expect(await balance(ids.wh, "REJECT")).toBe(30);
    });

    test("rejects an unknown FG or location, a QC warehouse, and a date outside the window", async () => {
        await expect(rejectService.create(request({ fg_slug: "rjt-none" }), ACTOR)).rejects.toMatchObject({ statusCode: 404 });
        await expect(rejectService.create(request({ location_slug: "rjt-none" }), ACTOR)).rejects.toMatchObject({ statusCode: 404 });
        await expect(rejectService.create(request({ location_type: "OUTLET", location_slug: "rjt-wh" }), ACTOR)).rejects.toMatchObject({ statusCode: 404 });
        await expect(rejectService.create(request({ occurred_on: "2099-01-01" }), ACTOR)).rejects.toMatchObject({ statusCode: 400 });
        await expect(rejectService.create(request({ occurred_on: "2020-01-01" }), ACTOR)).rejects.toMatchObject({ statusCode: 400 });
        // The one QC Warehouse holds RM only; give it FG too so the refusal proves the role, not the type.
        const qc = await ensureQcWarehouse();
        await prisma.warehouse.update({ where: { id: qc.id }, data: { type: ["RAW_MATERIAL", "FINISH_GOODS"] } });
        await expect(rejectService.create(request({ location_slug: qc.slug }), ACTOR)).rejects.toMatchObject({ statusCode: 400 });
    });
});

describe("rejectService.reverse", () => {
    test("reverses a document fully once and keeps the original (ST-07)", async () => {
        const { document } = await rejectService.create(request(), ACTOR);
        const body = { expected_version: 1, idempotency_key: crypto.randomUUID(), reason: "Salah input" };
        const { document: reversal, replayed } = await rejectService.reverse(document.slug, body, ACTOR);
        expect(replayed).toBe(false);
        expect(ResponseRejectFGSchema.parse(reversal)).toEqual(reversal);
        expect(reversal).toMatchObject({
            operation: "REVERSAL", status: "POSTED", qty: 3, reason: "Salah input",
            reversal_of: { slug: document.slug, document_number: document.document_number },
            balances: { good: { before: 47, after: 50 }, reject: { before: 3, after: 0 } },
        });
        const original = await rejectService.detail(document.slug);
        expect(original).toMatchObject({ status: "REVERSED", version: 2, reason: "Kemasan rusak", reversed_by: { slug: reversal.slug } });
        expect(await balance(ids.wh, "GOOD")).toBe(50);
        expect(await balance(ids.wh, "REJECT")).toBe(0);

        expect(await rejectService.reverse(document.slug, body, ACTOR)).toEqual({ document: reversal, replayed: true });
        await expect(rejectService.reverse(document.slug, { ...body, idempotency_key: crypto.randomUUID() }, ACTOR)).rejects.toMatchObject({ statusCode: 409 });
        await expect(rejectService.reverse(document.slug, { ...body, expected_version: 2, idempotency_key: crypto.randomUUID() }, ACTOR)).rejects.toMatchObject({ statusCode: 409 });
        await expect(rejectService.reverse(reversal.slug, { ...body, idempotency_key: crypto.randomUUID() }, ACTOR)).rejects.toMatchObject({ statusCode: 400 });
    });

    test("a stale version returns 409 STALE_VERSION", async () => {
        const { document } = await rejectService.create(request(), ACTOR);
        await expect(rejectService.reverse(document.slug, { expected_version: 5, idempotency_key: crypto.randomUUID(), reason: "Stale" }, ACTOR))
            .rejects.toMatchObject({ statusCode: 409, code: "STALE_VERSION" });
    });

    test("reverse is refused when the REJECT balance is no longer available", async () => {
        const { document } = await rejectService.create(request(), ACTOR);
        await prisma.fGStock.updateMany({ where: { fg_id: ids.fg, location_id: ids.wh, stock_condition: "REJECT" }, data: { qty: 1 } });
        await expect(rejectService.reverse(document.slug, { expected_version: 1, idempotency_key: crypto.randomUUID(), reason: "Retur sudah dikirim" }, ACTOR))
            .rejects.toMatchObject({ statusCode: 400, code: "STOCK_INSUFFICIENT" });
        expect((await rejectService.detail(document.slug)).status).toBe("POSTED");
    });

    test("an unknown document returns 404 STOCK_DOCUMENT_NOT_FOUND", async () => {
        await expect(rejectService.reverse("scd-none", { expected_version: 1, idempotency_key: crypto.randomUUID(), reason: "x" }, ACTOR))
            .rejects.toMatchObject({ statusCode: 404, code: "STOCK_DOCUMENT_NOT_FOUND" });
    });
});

describe("rejectService.list", () => {
    test("filters by location and status and pages the documents", async () => {
        const first = await rejectService.create(request(), ACTOR);
        await rejectService.create(request({ location_type: "OUTLET", location_slug: "rjt-outlet" }), ACTOR);
        await rejectService.reverse(first.document.slug, { expected_version: 1, idempotency_key: crypto.randomUUID(), reason: "Batal" }, ACTOR);
        const atOutlet = await rejectService.list({ location_type: "OUTLET", location_slug: "rjt-outlet", fg_slug: "rjt-fg", page: 1, take: 25, sortBy: "created_at", sortOrder: "desc" });
        expect(atOutlet.items.map((d) => d.location.slug)).toEqual(["rjt-outlet"]);
        const reversed = await rejectService.list({ status: "REVERSED", fg_slug: "rjt-fg", page: 1, take: 25, sortBy: "created_at", sortOrder: "desc" });
        expect(reversed.items.map((d) => d.slug)).toEqual([first.document.slug]);
        const all = await rejectService.list({ fg_slug: "rjt-fg", page: 1, take: 2, sortBy: "created_at", sortOrder: "asc" });
        expect(all.total).toBe(3);
        expect(all.items).toHaveLength(2);
        expect(all.items.every((d) => ResponseRejectFGSchema.safeParse(d).success)).toBe(true);
    });
});

describe("rejectService attachments", () => {
    test("upload, download, and delete keep a tombstone and bump the document version", async () => {
        const { document } = await rejectService.create(request(), ACTOR);
        const body = { title: "Foto rusak", expected_version: 1, idempotency_key: crypto.randomUUID() };
        const uploaded = await rejectService.uploadAttachment(document.slug, body, pdf(), ACTOR);
        expect(uploaded.replayed).toBe(false);
        expect(ResponseDocumentAttachmentSchema.parse(uploaded.attachment)).toMatchObject({ title: "Foto rusak", mime_type: "application/pdf", deleted_at: null });
        expect(putSpy).toHaveBeenCalledTimes(1);
        expect((await rejectService.uploadAttachment(document.slug, body, pdf(), ACTOR)).replayed).toBe(true);
        expect(putSpy).toHaveBeenCalledTimes(1);

        const detail = await rejectService.detail(document.slug);
        expect(detail.version).toBe(2);
        expect(detail.attachments.map((a) => a.slug)).toEqual([uploaded.attachment.slug]);

        const download = await rejectService.getAttachmentDownload(document.slug, uploaded.attachment.slug);
        expect(download.url).toStartWith("https://s3.test/");

        const removed = await rejectService.removeAttachment(document.slug, uploaded.attachment.slug, { expected_version: 2, idempotency_key: crypto.randomUUID(), reason: "Salah file" }, ACTOR);
        expect(removed.attachment.deleted_at).toBeInstanceOf(Date);
        expect((await rejectService.detail(document.slug)).version).toBe(3);
        await expect(rejectService.getAttachmentDownload(document.slug, uploaded.attachment.slug)).rejects.toMatchObject({ statusCode: 404 });
        expect(await prisma.stockDocumentAttachment.count({ where: { slug: uploaded.attachment.slug } })).toBe(1);
    });

    test("an attachment of another document is not found", async () => {
        const a = await rejectService.create(request(), ACTOR);
        const b = await rejectService.create(request({ location_slug: "rjt-wh-2" }), ACTOR);
        const uploaded = await rejectService.uploadAttachment(a.document.slug, { title: "A", expected_version: 1, idempotency_key: crypto.randomUUID() }, pdf(), ACTOR);
        await expect(rejectService.getAttachmentDownload(b.document.slug, uploaded.attachment.slug)).rejects.toMatchObject({ statusCode: 404 });
        await expect(rejectService.removeAttachment(b.document.slug, uploaded.attachment.slug, { expected_version: 1, idempotency_key: crypto.randomUUID(), reason: "x" }, ACTOR))
            .rejects.toMatchObject({ statusCode: 404 });
    });

    test("rejects an invalid file, a stale version, and cleans the object when metadata fails", async () => {
        const { document } = await rejectService.create(request(), ACTOR);
        const fake = new File([Buffer.from("not a pdf")], "x.pdf", { type: "application/pdf" });
        await expect(rejectService.uploadAttachment(document.slug, { title: "X", expected_version: 1, idempotency_key: crypto.randomUUID() }, fake, ACTOR))
            .rejects.toMatchObject({ statusCode: 400, code: "DOCUMENT_FILE_INVALID" });
        expect(putSpy).not.toHaveBeenCalled();
        await expect(rejectService.uploadAttachment(document.slug, { title: "X", expected_version: 9, idempotency_key: crypto.randomUUID() }, pdf(), ACTOR))
            .rejects.toMatchObject({ statusCode: 409, code: "STALE_VERSION" });
        expect(deleteSpy).toHaveBeenCalledTimes(1);
    });

    test("the active attachment limit returns DOCUMENT_LIMIT_REACHED", async () => {
        const { document } = await rejectService.create(request(), ACTOR);
        const row = await prisma.stockConditionDocument.findUniqueOrThrow({ where: { slug: document.slug } });
        await prisma.stockDocumentAttachment.createMany({ data: Array.from({ length: 30 }, (_, i) => ({
            slug: `rjt-att-${i}-${crypto.randomUUID()}`, document_id: row.id, title: `A${i}`, file_key: `rjt/${crypto.randomUUID()}.pdf`,
            original_name: "a.pdf", mime_type: "application/pdf", size_bytes: 10, uploaded_by: ACTOR.email,
            idempotency_key: crypto.randomUUID(), request_hash: "a".repeat(64),
        })) });
        await expect(rejectService.uploadAttachment(document.slug, { title: "X", expected_version: 1, idempotency_key: crypto.randomUUID() }, pdf(), ACTOR))
            .rejects.toMatchObject({ statusCode: 400, code: "DOCUMENT_LIMIT_REACHED" });
    });

    // #136: deleted attachments keep their S3 object until the purge job, so they count toward a total cap.
    const seedAttachments = (documentId: string, active: number, deleted: number) =>
        prisma.stockDocumentAttachment.createMany({ data: Array.from({ length: active + deleted }, (_, i) => ({
            slug: `rjt-tot-${i}-${crypto.randomUUID()}`, document_id: documentId, title: `T${i}`, file_key: `rjt/${crypto.randomUUID()}.pdf`,
            original_name: "t.pdf", mime_type: "application/pdf", size_bytes: 10, uploaded_by: ACTOR.email,
            idempotency_key: crypto.randomUUID(), request_hash: "t".repeat(64),
            ...(i < deleted ? { deleted_at: new Date(), deleted_by: ACTOR.email, delete_reason: "uji" } : {}),
        })) });

    test("90 rows (61 deleted, 29 active) refuse an upload with DOCUMENT_ATTACHMENT_TOTAL_REACHED (#136)", async () => {
        const { document } = await rejectService.create(request(), ACTOR);
        const row = await prisma.stockConditionDocument.findUniqueOrThrow({ where: { slug: document.slug } });
        await seedAttachments(row.id, 29, 61);

        await expect(rejectService.uploadAttachment(document.slug, { title: "X", expected_version: 1, idempotency_key: crypto.randomUUID() }, pdf(), ACTOR))
            .rejects.toMatchObject({ statusCode: 400, code: "DOCUMENT_ATTACHMENT_TOTAL_REACHED" });
        expect(putSpy).not.toHaveBeenCalled();
    });

    test("89 rows with 29 active still accept one upload (#136)", async () => {
        const { document } = await rejectService.create(request(), ACTOR);
        const row = await prisma.stockConditionDocument.findUniqueOrThrow({ where: { slug: document.slug } });
        await seedAttachments(row.id, 29, 60);

        const uploaded = await rejectService.uploadAttachment(document.slug, { title: "Ke-90", expected_version: 1, idempotency_key: crypto.randomUUID() }, pdf(), ACTOR);

        expect(uploaded.replayed).toBe(false);
        expect(await prisma.stockDocumentAttachment.count({ where: { document_id: row.id } })).toBe(90);
    });

    test("a deleted attachment cannot be downloaded (N3)", async () => {
        const { document } = await rejectService.create(request(), ACTOR);
        const uploaded = await rejectService.uploadAttachment(document.slug, { title: "Hapus", expected_version: 1, idempotency_key: crypto.randomUUID() }, pdf(), ACTOR);
        await rejectService.removeAttachment(document.slug, uploaded.attachment.slug, { expected_version: 2, idempotency_key: crypto.randomUUID(), reason: "Salah file" }, ACTOR);

        await expect(rejectService.getAttachmentDownload(document.slug, uploaded.attachment.slug)).rejects.toMatchObject({ statusCode: 404 });
    });
});

describe("rejectService — document number sequence (#135)", () => {
    const head = () => {
        const now = new Date();
        return `${now.getUTCFullYear()}${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
    };
    const setSequence = (type: "RJF" | "RJR", next_value: number) =>
        prisma.stockDocumentSequence.upsert({
            where: { document_type_period_key: { document_type: type, period_key: head() } },
            create: { document_type: type, period_key: head(), next_value },
            update: { next_value },
        });

    test("continues after the backfilled value of the month and counts reversals apart", async () => {
        await setSequence("RJF", 42);

        const { document } = await rejectService.create(request(), ACTOR);
        const { document: reversal } = await rejectService.reverse(document.slug, { expected_version: 1, idempotency_key: crypto.randomUUID(), reason: "Salah input" }, ACTOR);

        expect(document.document_number).toBe(`RJF-${head()}-00042`);
        expect(reversal.document_number).toBe(`RJR-${head()}-00001`);
    });

    test("10 parallel creates get 10 distinct consecutive numbers", async () => {
        const settled = await Promise.all(Array.from({ length: 10 }, () => rejectService.create(request({ qty: 1 }), ACTOR)));

        const numbers = settled.map((result) => Number(result.document.document_number.slice(-5))).sort((a, b) => a - b);
        expect(numbers).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    });

    test("5 parallel creates with one idempotency key post once and replay the rest", async () => {
        const body = request({ qty: 2 });

        const settled = await Promise.all(Array.from({ length: 5 }, () => rejectService.create(body, ACTOR)));

        expect(new Set(settled.map((result) => result.document.slug)).size).toBe(1);
        expect(settled.filter((result) => !result.replayed)).toHaveLength(1);
        expect(await balance(ids.wh, "REJECT")).toBe(2);
    });

    test("a refused create or reverse consumes no number (security review: sequence burn)", async () => {
        await expect(rejectService.create(request({ qty: 999 }), ACTOR)).rejects.toMatchObject({ statusCode: 400, code: "STOCK_INSUFFICIENT" });
        await expect(rejectService.create(request({ fg_slug: "rjt-none" }), ACTOR)).rejects.toMatchObject({ statusCode: 404 });
        await expect(rejectService.create(request({ location_slug: "rjt-none" }), ACTOR)).rejects.toMatchObject({ statusCode: 404 });
        const { document } = await rejectService.create(request(), ACTOR);
        const reverse = (expected_version: number) => ({ expected_version, idempotency_key: crypto.randomUUID(), reason: "Uji" });
        await expect(rejectService.reverse(document.slug, reverse(9), ACTOR)).rejects.toMatchObject({ statusCode: 409, code: "STALE_VERSION" });
        await expect(rejectService.reverse("scd-none", reverse(1), ACTOR)).rejects.toMatchObject({ statusCode: 404 });
        const { document: reversal } = await rejectService.reverse(document.slug, reverse(1), ACTOR);
        await expect(rejectService.reverse(document.slug, reverse(2), ACTOR)).rejects.toMatchObject({ statusCode: 409, code: "STOCK_DOCUMENT_REVERSED" });

        const { document: next } = await rejectService.create(request(), ACTOR);

        expect(document.document_number).toBe(`RJF-${head()}-00001`);
        expect(reversal.document_number).toBe(`RJR-${head()}-00001`);
        expect(next.document_number).toBe(`RJF-${head()}-00002`);
        expect((await prisma.stockDocumentSequence.findUniqueOrThrow({ where: { document_type_period_key: { document_type: "RJR", period_key: head() } } })).next_value).toBe(2);
    });

    test("allocates 99999 and then refuses with STOCK_DOCUMENT_SEQUENCE_EXHAUSTED", async () => {
        await setSequence("RJF", 99999);

        const { document } = await rejectService.create(request(), ACTOR);

        expect(document.document_number).toBe(`RJF-${head()}-99999`);
        await expect(rejectService.create(request(), ACTOR)).rejects.toMatchObject({ statusCode: 409, code: "STOCK_DOCUMENT_SEQUENCE_EXHAUSTED" });
    });

    test("the posting transaction takes no advisory lock for the number", async () => {
        const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
        await client.connect();
        try {
            // Hold the FG item row lock: a create blocks inside postStockEntries, after its number exists.
            await client.query("BEGIN");
            // An unrelated session lock must not affect the posting transaction assertion.
            await client.query("SELECT pg_advisory_xact_lock(264)");
            await client.query("SELECT id FROM finish_goods WHERE id = $1 FOR UPDATE", [ids.fg]);
            const pending = rejectService.create(request(), ACTOR);
            let advisory = -1;
            for (let attempt = 0; attempt < 250; attempt += 1) {
                const waiting = await client.query<{ pid: number }>(`
                    SELECT DISTINCT pid FROM pg_locks
                    WHERE database = (SELECT oid FROM pg_database WHERE datname = current_database())
                      AND pg_backend_pid() = ANY(pg_blocking_pids(pid))
                `);
                if (waiting.rows.length > 0) {
                    const locks = await client.query<{ n: number }>(`
                        SELECT COUNT(*)::int AS n FROM pg_locks
                        WHERE locktype = 'advisory'
                          AND database = (SELECT oid FROM pg_database WHERE datname = current_database())
                          AND pid = ANY($1::int[])
                    `, [waiting.rows.map(({ pid }) => pid)]);
                    advisory = locks.rows[0]?.n ?? -1;
                    break;
                }
                await Bun.sleep(20);
            }
            await client.query("ROLLBACK");
            await pending;
            expect(advisory).toBe(0);
        } finally {
            await client.end();
        }
    });
});

describe("rejectService — Asia/Jakarta business date (SEC-BE-05)", () => {
    afterEach(() => { setSystemTime(); });

    test("a reject and its reverse for today post at 00:30 WIB on the first day of a month", async () => {
        // Pin 00:30 WIB on the first day of the next month: still the last day in UTC.
        // The next month is a new period; the beforeEach fixture holds the current month.
        const firstDay = new Date(Date.UTC(period.getUTCFullYear(), period.getUTCMonth() + 1, 1));
        const dayAfter = new Date(Date.UTC(period.getUTCFullYear(), period.getUTCMonth() + 1, 2));
        const firstDayText = firstDay.toISOString().slice(0, 10);
        await prisma.fGStock.create({ data: { fg_id: ids.fg, location_id: ids.wh, stock_condition: "GOOD", period_month: firstDay, qty: 10 } });
        setSystemTime(new Date(Date.UTC(period.getUTCFullYear(), period.getUTCMonth() + 1, 0, 17, 30)));
        const { document } = await rejectService.create(request({ occurred_on: firstDayText, qty: 2 }), ACTOR);
        expect(document.occurred_on).toBe(firstDayText);
        const { document: reversal } = await rejectService.reverse(document.slug, { expected_version: 1, idempotency_key: crypto.randomUUID(), reason: "Awal bulan" }, ACTOR);
        expect(reversal.occurred_on).toBe(firstDayText);
        expect((await prisma.fGStock.findUniqueOrThrow({ where: { fg_stock_period_unique: { fg_id: ids.fg, location_id: ids.wh, stock_condition: "GOOD", period_month: firstDay } } })).qty).toBe(10);
        await expect(rejectService.create(request({ occurred_on: dayAfter.toISOString().slice(0, 10) }), ACTOR)).rejects.toMatchObject({ statusCode: 400, code: "STOCK_DATE_INVALID" });
    });
});

describe("rejectService — concurrent identical requests (review r1 F3)", () => {
    async function lockWaiters(): Promise<number> {
        const [row] = await prisma.$queryRaw<Array<{ waiting: number }>>`
            SELECT COUNT(*)::int AS waiting FROM pg_stat_activity
            WHERE datname = current_database() AND wait_event_type = 'Lock'
        `;
        return row?.waiting ?? 0;
    }
    async function waitUntil(done: () => Promise<boolean>): Promise<void> {
        for (let attempt = 0; attempt < 250; attempt += 1) {
            if (await done()) return;
            await Bun.sleep(20);
        }
        throw new Error("race setup timed out");
    }
    // A test transaction holds the document row lock, so both requests pass their early replay lookup and wait.
    async function holdDocumentLock(slug: string): Promise<{ release: () => Promise<void> }> {
        let release!: () => void;
        const released = new Promise<void>((resolve) => { release = resolve; });
        let taken!: () => void;
        const lockTaken = new Promise<void>((resolve) => { taken = resolve; });
        const holder = prisma.$transaction(async (tx) => {
            await tx.$queryRaw`SELECT id FROM stock_condition_documents WHERE slug = ${slug} FOR UPDATE`;
            taken();
            await released;
        }, { timeout: 20_000 });
        await lockTaken;
        return { release: async () => { release(); await holder; } };
    }

    test("two identical reverses with the same expected_version return one reversal", async () => {
        const { document } = await rejectService.create(request(), ACTOR);
        const body = { expected_version: 1, idempotency_key: crypto.randomUUID(), reason: "Ganda" };
        const hold = await holdDocumentLock(document.slug);
        const first = rejectService.reverse(document.slug, body, ACTOR);
        const second = rejectService.reverse(document.slug, { ...body }, ACTOR);
        await waitUntil(async () => (await lockWaiters()) >= 2);
        await hold.release();
        const results = await Promise.all([first, second]);

        expect(results.map((r) => r.replayed).sort()).toEqual([false, true]);
        expect(new Set(results.map((r) => r.document.slug)).size).toBe(1);
        expect(await balance(ids.wh, "REJECT")).toBe(0);
        expect(await balance(ids.wh, "GOOD")).toBe(50);
    });

    test("two identical uploads return one attachment and delete the second object", async () => {
        const { document } = await rejectService.create(request(), ACTOR);
        const body = { title: "Ganda", expected_version: 1, idempotency_key: crypto.randomUUID() };
        const hold = await holdDocumentLock(document.slug);
        const first = rejectService.uploadAttachment(document.slug, body, pdf(), ACTOR);
        const second = rejectService.uploadAttachment(document.slug, { ...body }, pdf(), ACTOR);
        await waitUntil(async () => (await lockWaiters()) >= 2);
        await hold.release();
        const results = await Promise.all([first, second]);

        expect(results.map((r) => r.replayed).sort()).toEqual([false, true]);
        expect(new Set(results.map((r) => r.attachment.slug)).size).toBe(1);
        expect(putSpy).toHaveBeenCalledTimes(2);
        expect(deleteSpy).toHaveBeenCalledTimes(1);
        expect((await rejectService.detail(document.slug)).version).toBe(2);
    });
});

describe("rejectService — identical upload at the attachment limit (review r2 F1)", () => {
    test("the second identical upload returns the replay, not DOCUMENT_LIMIT_REACHED", async () => {
        const { document } = await rejectService.create(request(), ACTOR);
        const row = await prisma.stockConditionDocument.findUniqueOrThrow({ where: { slug: document.slug } });
        await prisma.stockDocumentAttachment.createMany({ data: Array.from({ length: 29 }, (_, i) => ({
            slug: `rjt-lim-${i}-${crypto.randomUUID()}`, document_id: row.id, title: `L${i}`, file_key: `rjt/${crypto.randomUUID()}.pdf`,
            original_name: "l.pdf", mime_type: "application/pdf", size_bytes: 10, uploaded_by: ACTOR.email,
            idempotency_key: crypto.randomUUID(), request_hash: "a".repeat(64),
        })) });
        const body = { title: "Ke-30", expected_version: 1, idempotency_key: crypto.randomUUID() };

        // Deterministic order: request B passes its first replay lookup; request A then commits the 30th
        // attachment before B counts the active attachments. Prisma delegates create a new function on each
        // access, so the hook sits on the pg driver: it runs A once, right before the first COUNT query.
        let first: Awaited<ReturnType<typeof rejectService.uploadAttachment>> | undefined;
        let interleaved = false;
        const originalQuery = pg.Client.prototype.query;
        const querySpy = spyOn(pg.Client.prototype, "query").mockImplementation(function (this: pg.Client, ...args: Parameters<pg.Client["query"]>) {
            const config: unknown = args[0];
            const text = typeof config === "string" ? config : typeof config === "object" && config !== null && "text" in config ? config.text : undefined;
            if (!interleaved && typeof text === "string" && /count\(/i.test(text) && text.includes("stock_document_attachments")) {
                interleaved = true;
                return rejectService.uploadAttachment(document.slug, { ...body }, pdf(), ACTOR).then((result) => {
                    first = result;
                    return Reflect.apply(originalQuery, this, args);
                });
            }
            return Reflect.apply(originalQuery, this, args);
        // reason: pg.Client["query"] is an overloaded signature that a single implementation cannot express.
        } as pg.Client["query"]);
        try {
            const second = await rejectService.uploadAttachment(document.slug, body, pdf(), ACTOR);
            expect(interleaved).toBe(true);
            expect(first?.replayed).toBe(false);
            expect(second).toEqual({ attachment: first!.attachment, replayed: true });
        } finally {
            querySpy.mockRestore();
        }
        expect(await prisma.stockDocumentAttachment.count({ where: { document_id: row.id, deleted_at: null } })).toBe(30);
        // The replayed request never stored an object: one upload for the first request only.
        expect(putSpy).toHaveBeenCalledTimes(1);
    });
});
