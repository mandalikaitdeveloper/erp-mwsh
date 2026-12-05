import { randomUUID } from "node:crypto";
import { setSystemTime } from "bun:test";
import type { StockCondition } from "@prisma/client";
import prisma from "../../../../config/prisma.js";
import { create } from "../../../../modules/application/warehouse/item-stock/condition/condition.service.js";
import { ensureSystemWarehouse } from "../../../fixtures/system-warehouse.js";
import { TEST_STAFF_ID, TEST_SUPERADMIN_ID } from "../../../setup.js";
import { cleanupItemStock, newItem, newWarehouse, postStock } from "../stock.fixture.js";

// The clock of the reverse tests (AC58): the reject posts on 2026-11-30, the reversal on 2026-12-02 (Jakarta).
export const NOVEMBER_NOW = new Date("2026-11-30T03:00:00Z");
export const REVERSAL_NOW = new Date("2026-12-02T03:00:00Z");

// Fixtures of the FG reject create (docs/modules/warehouse/item-stock/api.md → Request rules, Behavior rules; README AC17,
// AC98). Real Postgres. Each test starts from a clean prefix: `cleanupRejects` removes the documents, the movements, and the
// sequence rows of the reject tests, then the item stock rows of the prefix. The system Warehouse "Dalam Perjalanan" is kept.

export const REJECT_PREFIX = "irj-";
// `hasKey` stands for a holder of every move key. A test of the 403 builds its own actor with `hasKey` false.
export const REJECT_ACTOR = { id: TEST_STAFF_ID, email: "item-stock-reject@test.local", hasKey: () => true };
export const OTHER_REJECT_ACTOR = { id: TEST_SUPERADMIN_ID, email: "item-stock-reject-2@test.local", hasKey: () => true };
export const GFG_SLUG = `${REJECT_PREFIX}gfg-sby`;
export const QC_SLUG = `${REJECT_PREFIX}gudang-qc`;
export const TRASH_SLUG = `${REJECT_PREFIX}trash`;
const FG_SKU = `${REJECT_PREFIX}fg-a`;
const RM_SKU = `${REJECT_PREFIX}rm-a`;

export type RejectFixture = { fgId: string; rmId: string; gfgId: string };

export type RejectBody = {
    item_id: string;
    location_slug: string;
    occurred_on: string;
    qty: number;
    reason: string;
    notes?: string;
    from_condition: "GOOD" | "RETURN";
    to_condition: "REJECT" | "RETURN";
    idempotency_key: string;
};

// Reject documents first (movements and attachments point to them), then the item stock rows of the prefix.
export async function cleanupRejects(): Promise<void> {
    await prisma.itemStockDocumentAttachment.deleteMany({ where: { document: { item: { sku: { startsWith: REJECT_PREFIX } } } } });
    await prisma.itemStockMovement.deleteMany({ where: { condition_document_id: { not: null }, item: { sku: { startsWith: REJECT_PREFIX } } } });
    await prisma.itemStockConditionDocument.deleteMany({ where: { reversal_of_id: { not: null }, item: { sku: { startsWith: REJECT_PREFIX } } } });
    await prisma.itemStockConditionDocument.deleteMany({ where: { item: { sku: { startsWith: REJECT_PREFIX } } } });
    await prisma.stockDocumentSequence.deleteMany({ where: { document_type: { in: ["IRJ", "IRR", "IRT"] } } });
    await cleanupItemStock(REJECT_PREFIX);
}

// A clean start for one test: two Warehouses that refuse a reject, one live STANDARD Warehouse with GOOD 10 of one FG item,
// and one RM item. The item and Warehouse rows are new, so no test reads a row of another test.
export async function newRejectFixture(): Promise<RejectFixture> {
    await cleanupRejects();
    const gfgId = await newWarehouse({ slug: GFG_SLUG, name: "IRJ Gudang FG", types: ["FINISH_GOODS"] });
    // A QC_INCOMING Warehouse must hold RAW_MATERIAL (warehouses_qc_incoming_type_check).
    await newWarehouse({ slug: QC_SLUG, name: "IRJ Gudang QC", types: ["RAW_MATERIAL"], stockRole: "QC_INCOMING" });
    const trashId = await newWarehouse({ slug: TRASH_SLUG, name: "IRJ Gudang Sampah", types: ["FINISH_GOODS"] });
    await prisma.warehouse.update({ where: { id: trashId }, data: { deleted_at: new Date() } });
    await ensureSystemWarehouse();
    const fgId = await newItem("FG", FG_SKU, "IRJ FG A");
    const rmId = await newItem("RM", RM_SKU, "IRJ RM A");
    await postStock(gfgId, [{ itemId: fgId, itemType: "FG", delta: 10 }]);
    return { fgId, rmId, gfgId };
}

// A valid body of AC17 with the document date of AC17 (2026-12-01). Each test overrides only the field it tests.
export function rejectBody(fixture: RejectFixture, over: Partial<RejectBody> = {}): RejectBody {
    return {
        item_id: fixture.fgId,
        location_slug: GFG_SLUG,
        occurred_on: "2026-12-01",
        qty: 4,
        reason: "Kemasan rusak",
        from_condition: "GOOD",
        to_condition: "REJECT",
        idempotency_key: randomUUID(),
        ...over,
    };
}

// The live balance of one key. A key without a row has no balance: 0.
export async function balanceQty(itemId: string, slug: string, condition: StockCondition = "GOOD"): Promise<number> {
    const row = await prisma.itemStockBalance.findFirst({
        where: { item_id: itemId, stock_condition: condition, warehouse: { slug } },
    });
    return row ? Number(row.qty) : 0;
}

export const documentsOf = (itemId: string) =>
    prisma.itemStockConditionDocument.findMany({ where: { item_id: itemId }, orderBy: { created_at: "asc" } });

// The movements of one document. The posting writes two rows: GOOD out and REJECT in.
export const movementsOf = (documentId: string) =>
    prisma.itemStockMovement.findMany({ where: { condition_document_id: documentId }, orderBy: { id: "asc" } });

// The next value of one monthly sequence. Null when the sequence has no row yet.
export async function sequenceNext(documentType: "IRJ" | "IRR", periodKey: string): Promise<number | null> {
    const row = await prisma.stockDocumentSequence.findUnique({
        where: { document_type_period_key: { document_type: documentType, period_key: periodKey } },
        select: { next_value: true },
    });
    return row ? row.next_value : null;
}

// The database clock before a call (N9). It uses the column expression of `created_at` (naive UTC), so Prisma reads both
// values the same way. A timestamptz read would shift by the session time zone.
export async function dbClock(): Promise<Date> {
    const [row] = await prisma.$queryRaw<Array<{ at: Date }>>`SELECT (clock_timestamp() AT TIME ZONE 'UTC') AS at`;
    return row!.at;
}

export type ReverseBody = { expected_version: number; reason: string; idempotency_key: string };

// A valid reverse body (api.md → Request rules). Each test overrides only the field it tests.
export function reverseBody(over: Partial<ReverseBody> = {}): ReverseBody {
    return { expected_version: 1, reason: "Salah input", idempotency_key: randomUUID(), ...over };
}

// Posts the reject that the reverse tests reverse: `qty` of GOOD to REJECT on 2026-11-30, then the clock moves to 2026-12-02.
// Returns the document slug and id. The caller sets the clock back when it needs another day.
export async function postNovemberReject(fixture: RejectFixture, qty = 4): Promise<{ slug: string; id: string }> {
    setSystemTime(NOVEMBER_NOW);
    const result = await create(rejectBody(fixture, { occurred_on: "2026-11-30", qty }), REJECT_ACTOR);
    setSystemTime(REVERSAL_NOW);
    const row = await prisma.itemStockConditionDocument.findUniqueOrThrow({
        where: { slug: result.document.slug },
        select: { id: true },
    });
    return { slug: result.document.slug, id: row.id };
}

// Holds the GOOD balance row of one item at one Warehouse until `release` runs. A posting that writes that row waits
// behind it, so the posting time comes after the document time (A27). `done` settles when the holder transaction ends.
export async function holdGoodBalance(itemId: string, warehouseId: string): Promise<{ release: () => void; done: Promise<void> }> {
    let release: () => void = () => undefined;
    const released = new Promise<void>((resolve) => {
        release = resolve;
    });
    let locked: () => void = () => undefined;
    const isLocked = new Promise<void>((resolve) => {
        locked = resolve;
    });
    const done = prisma
        .$transaction(async (tx) => {
            await tx.$queryRaw`SELECT id FROM item_stock_balances WHERE item_id = ${itemId} AND warehouse_id = ${warehouseId} AND stock_condition = 'GOOD'::"StockCondition" FOR UPDATE`;
            locked();
            await released;
        })
        .then(() => undefined);
    await Promise.race([isLocked, done]);
    return { release, done };
}

// Waits until one session waits on a lock. The test then knows that the posting is held behind the balance row.
export async function waitUntilLockWaits(): Promise<void> {
    for (let attempt = 0; attempt < 100; attempt += 1) {
        const [row] = await prisma.$queryRaw<Array<{ waiting: number }>>`SELECT COUNT(*)::int AS waiting FROM pg_stat_activity WHERE wait_event_type = 'Lock'`;
        if (row && row.waiting > 0) return;
        await new Promise((resolve) => setTimeout(resolve, 20));
    }
    throw new Error("Posting tidak menunggu kunci");
}

// The id of one document by its slug (the attachment rows point to the id).
export async function documentIdOf(slug: string): Promise<string> {
    const row = await prisma.itemStockConditionDocument.findUniqueOrThrow({ where: { slug }, select: { id: true } });
    return row.id;
}

// Attachment rows of one document, oldest first.
export const attachmentsOf = (documentId: string) =>
    prisma.itemStockDocumentAttachment.findMany({ where: { document_id: documentId }, orderBy: { created_at: "asc" } });

// The columns of one attachment row, written straight to the table (no service, no S3).
export function attachmentRowData(documentId: string, index: number, over: { original_name?: string; title?: string } = {}) {
    return {
        slug: `isda-seed-${randomUUID()}`,
        document_id: documentId,
        title: over.title ?? `Seed ${index + 1}`,
        file_key: `item-stock/reject/${documentId}/seed-${randomUUID()}.pdf`,
        original_name: over.original_name ?? `seed-${index + 1}.pdf`,
        mime_type: "application/pdf",
        size_bytes: PDF_BYTES.length,
        uploaded_by: REJECT_ACTOR.email,
        idempotency_key: randomUUID(),
        request_hash: `${randomUUID()}${randomUUID()}`.replaceAll("-", ""),
    };
}

// Inserts `count` attachment rows, so a test starts at the cap without S3 calls.
export async function seedAttachmentRows(documentId: string, count: number): Promise<void> {
    for (let index = 0; index < count; index += 1) {
        await prisma.itemStockDocumentAttachment.create({ data: attachmentRowData(documentId, index) });
    }
}

// Settles a promise into a value, so a test can await several calls and read each outcome.
export const settle = <T>(promise: Promise<T>) =>
    promise.then(
        (value) => ({ ok: true as const, value }),
        (error: unknown) => ({ ok: false as const, error }),
    );

// Minimal bytes that pass the magic-byte check of each type (lib/document-file.ts).
export const PDF_BYTES = Buffer.from("%PDF-1.4\n% reject attachment test\n%%EOF\n");
export const PNG_BYTES = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);

// The MIME type that Bun gives a multipart part from its extension (L402). `new File` does not set it, so the helper does.
const MIME_BY_EXTENSION: Record<string, string> = { pdf: "application/pdf", jpg: "image/jpeg", png: "image/png", webp: "image/webp" };

// A File as the route passes it to the service. An unknown extension gives no known type: "application/octet-stream".
export const attachmentFile = (name: string, bytes: Buffer, type?: string): File => {
    const extension = name.slice(name.lastIndexOf(".") + 1).toLowerCase();
    const mime = type ?? MIME_BY_EXTENSION[extension] ?? "application/octet-stream";
    return new File([new Uint8Array(bytes)], name, { type: mime });
};

// Holds the FOR UPDATE lock of one document row until `release` runs. An upload that reaches its lock waits behind it.
export async function holdDocumentLock(documentId: string): Promise<{ release: () => void; done: Promise<void> }> {
    let release: () => void = () => undefined;
    const released = new Promise<void>((resolve) => {
        release = resolve;
    });
    let locked: () => void = () => undefined;
    const isLocked = new Promise<void>((resolve) => {
        locked = resolve;
    });
    const done = prisma
        .$transaction(async (tx) => {
            await tx.$queryRaw`SELECT id FROM item_stock_condition_documents WHERE id = ${documentId}::uuid FOR UPDATE`;
            locked();
            await released;
        })
        .then(() => undefined);
    await Promise.race([isLocked, done]);
    return { release, done };
}

// Waits until `count` sessions wait on a lock. Each upload that passed its pre-check waits here.
export async function waitUntilLockWaiters(count: number): Promise<void> {
    for (let attempt = 0; attempt < 200; attempt += 1) {
        const [row] = await prisma.$queryRaw<Array<{ waiting: number }>>`SELECT COUNT(*)::int AS waiting FROM pg_stat_activity WHERE wait_event_type = 'Lock'`;
        if (row && row.waiting >= count) return;
        await new Promise((resolve) => setTimeout(resolve, 20));
    }
    throw new Error("Upload tidak menunggu kunci");
}
