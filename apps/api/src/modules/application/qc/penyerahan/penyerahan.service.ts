import { Prisma, type QCDestinationKind, type WarehouseType } from "@prisma/client";
import prisma from "../../../../config/prisma.js";
import { ConflictError, ValidationError } from "../../../../lib/errors.js";
import { findMainWarehouse } from "../../../../lib/warehouse-destination.js";
import { GetPagination } from "../../../../lib/utils/pagination.js";
import type { PaginatedResponse } from "../../../../types/index.js";
import { itemQtyOfLine, postItemQcGroups, readItemLines } from "../internal/direct-stock.shared.js";
import { syncPenyerahanDrafts } from "../internal/penyerahan-draft.shared.js";
import {
    assertPurchaseCategory,
    findQcReplay,
    isConcurrentUniqueViolation,
    lockItemLots,
    nextQcNumbers,
    postingConflict,
    qcItemFields,
    qcItemLineSelect,
    qcNotFound,
    qcRequestHash,
    qcScope,
    readablePurchaseCategories,
    readsEveryPurchaseCategory,
    staleVersion,
    storeQcResult,
    supplierCategoryWhere,
    toQty,
    writeAuditEvents,
    type PurchaseCategoryAction,
    type QCActor,
    type QCClient,
    type QCIdempotency,
    type QCReplay,
} from "../internal/qc.shared.js";
import {
    ResponseQCPenyerahanPrintSchema,
    ResponseQCPenyerahanSchema,
    type QueryQCPenyerahanDTO,
    type RequestQCPenyerahanReverseDTO,
    type RequestQCPenyerahanSubmitDTO,
    type ResponseQCPenyerahanDTO,
    type ResponseQCPenyerahanPrintDTO,
    type ResponseQCPenyerahanRowDTO,
} from "./penyerahan.schema.js";

// `Penyerahan` (S4-2b, BR38–BR45): GOOD of decided item lots from the QC Warehouse Q to the current main Warehouse of the lot type, in
// one step by QC ("Ajukan"), reversed once ("Balik"). The system creates and syncs the DRAFT (`penyerahan-draft.shared.ts`); no create or
// line edit path exists (BR40). Lock order: the incoming row, the `Penyerahan` row, the lots, then Q and the holder `FOR SHARE`, then the
// items (the ledger helper takes the last two, N4). Every write holds the incoming lock first, so a DRAFT sync cannot meet a submit.

export type PenyerahanResult = { penyerahan: ResponseQCPenyerahanDTO; replayed: boolean };
export type SubmitPenyerahanInput = RequestQCPenyerahanSubmitDTO;
export type ReversePenyerahanInput = RequestQCPenyerahanReverseDTO;

const TX_OPTIONS = { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted, timeout: 30_000 } as const;

// ─── Errors ──────────────────────────────────────────────────────────────────
const stateInvalid = (message: string) => new ConflictError(message, "QC_PENYERAHAN_STATE_INVALID");
const mainNotSet = () => new ConflictError("Gudang utama belum diatur", "WAREHOUSE_MAIN_NOT_SET");
const fieldError = (path: Array<string | number>, message: string, code: string) => new ValidationError(message, [{ path, message }], 422, code);

const mainKindOf = (kind: QCDestinationKind): WarehouseType => (kind === "RM" ? "RAW_MATERIAL" : "FINISH_GOODS");

// ─── Projection ──────────────────────────────────────────────────────────────
const supplierSelect = { select: { name: true, is_fragrance: true, source: true } } as const;
const incomingSelect = {
    slug: true, incoming_number: true,
    qc_warehouse: { select: { slug: true, name: true } },
    po: { select: { slug: true, po_number: true, supplier: supplierSelect } },
} satisfies Prisma.QCIncomingSelect;

const penyerahanInclude = {
    incoming: { select: incomingSelect },
    destination_warehouse: { select: { slug: true, name: true } },
    lines: {
        orderBy: [{ created_at: "asc" }, { id: "asc" }],
        include: {
            lot: { select: { slug: true, lot_code: true, supplier_batch: true, good_qty: true, incoming_item: { select: { po_item: { select: qcItemLineSelect } } } } },
        },
    },
} satisfies Prisma.QCPenyerahanInclude;
type PenyerahanRow = Prisma.QCPenyerahanGetPayload<{ include: typeof penyerahanInclude }>;

const listSelect = {
    slug: true, penyerahan_number: true, status: true, destination_kind: true, created_at: true, submitted_at: true,
    incoming: { select: { slug: true, incoming_number: true, po: { select: { slug: true, po_number: true } } } },
    destination_warehouse: { select: { slug: true, name: true } },
    _count: { select: { lines: true } },
} satisfies Prisma.QCPenyerahanSelect;
type ListRow = Prisma.QCPenyerahanGetPayload<{ select: typeof listSelect }>;

type Holders = Partial<Record<QCDestinationKind, { slug: string; name: string }>>;

/** The current holders of the two main marks, read only when a DRAFT needs them (BR44: a DRAFT shows the holder of now). */
async function readHolders(client: Pick<QCClient, "$queryRaw" | "warehouse">, kinds: readonly QCDestinationKind[]): Promise<Holders> {
    const holders: Holders = {};
    for (const kind of new Set(kinds)) {
        const holder = await findMainWarehouse(client, mainKindOf(kind));
        if (holder) holders[kind] = { slug: holder.slug, name: holder.name };
    }
    return holders;
}

const storedOrCurrent = (row: { status: string; destination_kind: QCDestinationKind; destination_warehouse: { slug: string; name: string } | null }, holders: Holders) =>
    row.destination_warehouse ?? (row.status === "DRAFT" ? holders[row.destination_kind] ?? null : null);

function mapRow(row: ListRow, holders: Holders): ResponseQCPenyerahanRowDTO {
    return {
        slug: row.slug,
        penyerahan_number: row.penyerahan_number,
        status: row.status,
        incoming: { slug: row.incoming.slug, incoming_number: row.incoming.incoming_number },
        po: { slug: row.incoming.po.slug, po_number: row.incoming.po.po_number },
        destination_kind: row.destination_kind,
        destination_warehouse: storedOrCurrent(row, holders),
        line_count: row._count.lines,
        created_at: row.created_at,
        submitted_at: row.submitted_at,
    };
}

function lineLot(line: PenyerahanRow["lines"][number]) {
    const poLine = line.lot.incoming_item?.po_item;
    if (!poLine) throw new Error("QC_ITEM_LINE_EXPECTED: Penyerahan line without its PO line");
    return poLine;
}

function mapPenyerahan(row: PenyerahanRow, holders: Holders): ResponseQCPenyerahanDTO {
    return {
        ...mapRow({ ...row, _count: { lines: row.lines.length }, incoming: row.incoming }, holders),
        version: row.version,
        qc_warehouse: row.incoming.qc_warehouse,
        submitted_by: row.submitted_by,
        reversed_by: row.reversed_by,
        reversed_at: row.reversed_at,
        reverse_reason: row.reverse_reason,
        lines: row.lines.map((line) => {
            const fields = qcItemFields(lineLot(line), line.qty ?? 0);
            return {
                slug: line.slug,
                lot: { slug: line.lot.slug, lot_code: line.lot.lot_code, supplier_batch: line.lot.supplier_batch },
                item: fields.item, unit: fields.unit, item_unit_ratio: fields.item_unit_ratio, item_unit: fields.item_unit,
                // DRAFT: the lot GOOD now. POSTED and REVERSED: the same remaining GOOD of the lot, and the posted quantity.
                remaining_good_qty: toQty(line.lot.good_qty),
                qty: line.qty === null ? null : toQty(line.qty),
                item_unit_qty: line.qty === null ? null : fields.item_unit_qty,
            };
        }),
    };
}

async function loadRow(client: QCClient | typeof prisma, where: Prisma.QCPenyerahanWhereInput): Promise<PenyerahanRow | null> {
    return client.qCPenyerahan.findFirst({ where, include: penyerahanInclude });
}

async function loadPenyerahan(client: QCClient | typeof prisma, id: string): Promise<ResponseQCPenyerahanDTO> {
    const row = await loadRow(client, { id });
    if (!row) throw qcNotFound("Penyerahan tidak ditemukan");
    return mapPenyerahan(row, row.status === "DRAFT" ? await readHolders(client, [row.destination_kind]) : {});
}

// ─── Replay and settlement (the pattern of the QC incoming and issue services) ──
type Outcome = ResponseQCPenyerahanDTO | null;

async function assertIncomingCategory(client: QCClient | typeof prisma, incomingId: string, actor: QCActor, action: PurchaseCategoryAction): Promise<void> {
    const incoming = await client.qCIncoming.findUnique({ where: { id: incomingId }, select: { po: { select: { supplier: supplierSelect } } } });
    if (!incoming) throw qcNotFound("Incoming tidak ditemukan");
    assertPurchaseCategory(actor, incoming.po.supplier, action);
}

async function loadReplay(replay: QCReplay & { incoming_id: string }, actor: QCActor, action: PurchaseCategoryAction): Promise<PenyerahanResult> {
    await assertIncomingCategory(prisma, replay.incoming_id, actor, action);
    return { penyerahan: { ...ResponseQCPenyerahanSchema.parse(replay.result), replayed: true }, replayed: true };
}

async function storedReplay(idempotency: QCIdempotency, actor: QCActor, action: PurchaseCategoryAction): Promise<PenyerahanResult | null> {
    const replay = await findQcReplay(prisma, idempotency);
    return replay?.incoming_id ? loadReplay({ ...replay, incoming_id: replay.incoming_id }, actor, action) : null;
}

/** Settles one mutation; a concurrent identical request that committed first becomes a replay of its stored result. */
async function settleMutation(idempotency: QCIdempotency, actor: QCActor, action: PurchaseCategoryAction, run: () => Promise<Outcome>): Promise<PenyerahanResult> {
    let penyerahan: Outcome;
    try {
        penyerahan = await run();
    } catch (err) {
        if (!isConcurrentUniqueViolation(err)) throw err;
        penyerahan = null;
    }
    if (penyerahan) return { penyerahan, replayed: false };
    const replay = await storedReplay(idempotency, actor, action);
    if (!replay) throw postingConflict();
    return replay;
}

async function storeResult(tx: QCClient, idempotency: QCIdempotency, id: string): Promise<Outcome> {
    const result = await loadPenyerahan(tx, id);
    await storeQcResult(tx, idempotency, result);
    return result;
}

// ─── Locks ───────────────────────────────────────────────────────────────────
async function findIdentity(slug: string): Promise<{ id: string; incoming_id: string }> {
    const identity = await prisma.qCPenyerahan.findUnique({ where: { slug }, select: { id: true, incoming_id: true } });
    if (!identity) throw qcNotFound("Penyerahan tidak ditemukan");
    return identity;
}

type LockedDocument = {
    id: string; status: "DRAFT" | "POSTED" | "REVERSED"; version: number; destination_kind: QCDestinationKind;
    qc_warehouse_id: string; destination_warehouse_id: string | null; incoming_id: string;
};

/** The incoming row first (it guards the lots and the `Penyerahan` rows of the incoming), then the document row (status guard, D12). */
async function lockDocument(tx: QCClient, identity: { id: string; incoming_id: string }): Promise<LockedDocument> {
    await tx.$queryRaw`SELECT id FROM qc_incomings WHERE id = ${identity.incoming_id}::uuid FOR UPDATE`;
    const [document] = await tx.$queryRaw<LockedDocument[]>`
        SELECT id, status, version, destination_kind, qc_warehouse_id, destination_warehouse_id, incoming_id
        FROM qc_penyerahan WHERE id = ${identity.id}::uuid FOR UPDATE
    `;
    if (!document) throw qcNotFound("Penyerahan tidak ditemukan");
    return document;
}

const posted = (qty: Prisma.Decimal) => qty.toFixed(2);

// ─── Submit ("Ajukan", BR40) ─────────────────────────────────────────────────
export const submit = async (slug: string, data: SubmitPenyerahanInput, actor: QCActor): Promise<PenyerahanResult> => {
    const idempotency: QCIdempotency = {
        scope: qcScope("QC_PENYERAHAN_SUBMIT", actor.id),
        key: data.idempotency_key,
        hash: qcRequestHash({
            slug, expected_version: data.expected_version,
            lines: data.lines.map((line) => ({ line_slug: line.line_slug, qty: posted(new Prisma.Decimal(line.qty)) })).sort((a, b) => a.line_slug.localeCompare(b.line_slug)),
        }),
    };
    const replay = await storedReplay(idempotency, actor, "receive");
    if (replay) return replay;
    const identity = await findIdentity(slug);

    return settleMutation(idempotency, actor, "receive", () => prisma.$transaction(async (tx): Promise<Outcome> => {
        const document = await lockDocument(tx, identity);
        const concurrent = await findQcReplay(tx, idempotency);
        if (concurrent?.incoming_id) return null;
        await assertIncomingCategory(tx, document.incoming_id, actor, "receive");
        // D12: the status check comes first under the row lock, then the version (AC54: the second of two submits answers the state error).
        if (document.status !== "DRAFT") throw stateInvalid("Penyerahan sudah diajukan atau dibalik");
        if (document.version !== data.expected_version) throw staleVersion();

        const lines = await tx.qCPenyerahanLine.findMany({ where: { penyerahan_id: document.id }, orderBy: { id: "asc" } });
        const lineBySlug = new Map(lines.map((line) => [line.slug, line]));
        data.lines.forEach((row, index) => {
            if (!lineBySlug.has(row.line_slug)) throw fieldError(["lines", index, "line_slug"], "Baris bukan bagian dari draf ini", "QC_PENYERAHAN_LINE_INVALID");
        });
        const lots = new Map((await lockItemLots(tx, lines.map((line) => line.lot_id))).map((lot) => [lot.id, lot]));
        const poLines = await readItemLines(tx, [...lots.values()].map((lot) => lot.po_item_id));
        const rows = data.lines.map((row, index) => {
            const line = lineBySlug.get(row.line_slug)!;
            const lot = lots.get(line.lot_id);
            if (!lot) throw qcNotFound("Lot tidak ditemukan");
            const qty = new Prisma.Decimal(row.qty);
            // BR39: at most the remaining GOOD of the lot (a lot without a decision has none).
            if (qty.gt(lot.good_qty)) throw fieldError(["lines", index, "qty"], `Jumlah melebihi sisa GOOD lot ${lot.lot_code}`, "QC_PENYERAHAN_QTY_INVALID");
            // BR15: the item-unit quantity is whole for an FG item and has at most 2 decimals for an RM item, before the ledger.
            return { line, lot, qty, itemQty: itemQtyOfLine(poLines.get(lot.po_item_id)!, qty, ["lines", index, "qty"]) };
        });

        // BR34, BR44: the holder of the type now, read FOR SHARE so a mark move waits for this submit.
        const holder = await findMainWarehouse(tx, mainKindOf(document.destination_kind), { lock: "share" });
        if (!holder) throw mainNotSet();

        const [number] = await nextQcNumbers(tx, "QCP");
        // BR32, BR38: per line one posting group, GOOD − at Q and GOOD + at the holder.
        const postings = await postItemQcGroups(tx, rows.map(({ lot, itemQty }) => [
            { item_id: lot.item_id, item_type: lot.item_type, warehouse_id: document.qc_warehouse_id, stock_condition: "GOOD" as const, delta: itemQty.negated() },
            { item_id: lot.item_id, item_type: lot.item_type, warehouse_id: holder.id, stock_condition: "GOOD" as const, delta: itemQty },
        ]), { actor: actor.email, reason: () => `QC Penyerahan ${number}` });

        await tx.$executeRaw`
            UPDATE qc_lots AS lot
            SET good_qty = lot.good_qty - change.qty, handed_over_qty = lot.handed_over_qty + change.qty, version = lot.version + 1, updated_at = NOW() AT TIME ZONE 'UTC'
            FROM (VALUES ${Prisma.join(rows.map(({ lot, qty }) => Prisma.sql`(${lot.id}::uuid, ${posted(qty)}::numeric)`))}) AS change(id, qty)
            WHERE lot.id = change.id
        `;
        await tx.$executeRaw`
            UPDATE qc_penyerahan_lines AS line
            SET qty = change.qty, posting_group_id = change.group_id, updated_at = NOW() AT TIME ZONE 'UTC'
            FROM (VALUES ${Prisma.join(rows.map(({ line, qty }, index) => Prisma.sql`(${line.id}::uuid, ${posted(qty)}::numeric, ${postings[index]!.posting_group_id}::uuid)`))}) AS change(id, qty, group_id)
            WHERE line.id = change.id
        `;
        // A line left out is not posted; its lot goes to the next DRAFT through the sync below.
        await tx.qCPenyerahanLine.deleteMany({ where: { penyerahan_id: document.id, id: { notIn: rows.map(({ line }) => line.id) } } });
        await tx.qCPenyerahan.update({
            where: { id: document.id },
            data: {
                status: "POSTED", penyerahan_number: number!, destination_warehouse_id: holder.id,
                submitted_by: actor.email, submitted_by_id: actor.id, submitted_at: new Date(), version: { increment: 1 },
            },
        });
        await syncPenyerahanDrafts(tx, lines.map((line) => line.lot_id));
        await writeAuditEvents(tx, rows.map(({ lot, qty }, index) => ({
            event_type: "PENYERAHAN_POSTED" as const, owner: { incoming_id: document.incoming_id }, actor, lot_id: lot.id,
            source_type: "QC_PENYERAHAN", source_id: document.id, posting_group_id: postings[index]!.posting_group_id,
            ...(index === 0 && { idempotency }),
            payload: { penyerahan_number: number!, qty: posted(qty), destination_warehouse: holder.slug },
        })));
        return storeResult(tx, idempotency, document.id);
    }, TX_OPTIONS));
};

// ─── Reverse ("Balik", BR42) ─────────────────────────────────────────────────
export const reverse = async (slug: string, data: ReversePenyerahanInput, actor: QCActor): Promise<PenyerahanResult> => {
    const reason = data.reason.trim();
    const idempotency: QCIdempotency = {
        scope: qcScope("QC_PENYERAHAN_REVERSE", actor.id),
        key: data.idempotency_key,
        hash: qcRequestHash({ slug, expected_version: data.expected_version, reason }),
    };
    const replay = await storedReplay(idempotency, actor, "reverse");
    if (replay) return replay;
    const identity = await findIdentity(slug);

    return settleMutation(idempotency, actor, "reverse", () => prisma.$transaction(async (tx): Promise<Outcome> => {
        const document = await lockDocument(tx, identity);
        const concurrent = await findQcReplay(tx, idempotency);
        if (concurrent?.incoming_id) return null;
        await assertIncomingCategory(tx, document.incoming_id, actor, "reverse");
        if (document.status !== "POSTED") throw stateInvalid("Hanya Penyerahan yang sudah diajukan yang dapat dibalik");
        if (document.version !== data.expected_version) throw staleVersion();
        if (document.destination_warehouse_id === null) throw new Error("QC_PENYERAHAN_BROKEN: a POSTED document without its destination Warehouse");

        const lines = await tx.qCPenyerahanLine.findMany({ where: { penyerahan_id: document.id }, orderBy: { id: "asc" } });
        const lots = new Map((await lockItemLots(tx, lines.map((line) => line.lot_id))).map((lot) => [lot.id, lot]));
        const poLines = await readItemLines(tx, [...lots.values()].map((lot) => lot.po_item_id));
        const rows = lines.map((line) => {
            const lot = lots.get(line.lot_id);
            if (!lot || line.qty === null) throw new Error("QC_PENYERAHAN_BROKEN: a POSTED line without its lot or quantity");
            return { line, lot, qty: line.qty, itemQty: itemQtyOfLine(poLines.get(lot.po_item_id)!, line.qty, ["qty"]) };
        });

        // BR42, BR32: per line one posting group, GOOD − at the stored destination (the ledger refuses a shortage of Tersedia) and GOOD + at Q.
        const postings = await postItemQcGroups(tx, rows.map(({ lot, itemQty }) => [
            { item_id: lot.item_id, item_type: lot.item_type, warehouse_id: document.destination_warehouse_id!, stock_condition: "GOOD" as const, delta: itemQty.negated() },
            { item_id: lot.item_id, item_type: lot.item_type, warehouse_id: document.qc_warehouse_id, stock_condition: "GOOD" as const, delta: itemQty },
        ]), { actor: actor.email, reason: () => "QC Penyerahan reversal" });

        await tx.$executeRaw`
            UPDATE qc_lots AS lot
            SET good_qty = lot.good_qty + change.qty, handed_over_qty = lot.handed_over_qty - change.qty, version = lot.version + 1, updated_at = NOW() AT TIME ZONE 'UTC'
            FROM (VALUES ${Prisma.join(rows.map(({ lot, qty }) => Prisma.sql`(${lot.id}::uuid, ${posted(qty)}::numeric)`))}) AS change(id, qty)
            WHERE lot.id = change.id
        `;
        await tx.$executeRaw`
            UPDATE qc_penyerahan_lines AS line
            SET reverse_posting_group_id = change.group_id, updated_at = NOW() AT TIME ZONE 'UTC'
            FROM (VALUES ${Prisma.join(rows.map(({ line }, index) => Prisma.sql`(${line.id}::uuid, ${postings[index]!.posting_group_id}::uuid)`))}) AS change(id, group_id)
            WHERE line.id = change.id
        `;
        await tx.qCPenyerahan.update({
            where: { id: document.id },
            data: { status: "REVERSED", reversed_by: actor.email, reversed_by_id: actor.id, reversed_at: new Date(), reverse_reason: reason, version: { increment: 1 } },
        });
        await syncPenyerahanDrafts(tx, rows.map(({ lot }) => lot.id));
        const number = (await tx.qCPenyerahan.findUniqueOrThrow({ where: { id: document.id }, select: { penyerahan_number: true } })).penyerahan_number;
        await writeAuditEvents(tx, rows.map(({ lot, qty }, index) => ({
            event_type: "PENYERAHAN_REVERSED" as const, owner: { incoming_id: document.incoming_id }, actor, lot_id: lot.id,
            source_type: "QC_PENYERAHAN", source_id: document.id, posting_group_id: postings[index]!.posting_group_id,
            ...(index === 0 && { idempotency }),
            payload: { penyerahan_number: number, qty: posted(qty), reason },
        })));
        return storeResult(tx, idempotency, document.id);
    }, TX_OPTIONS));
};

// ─── Reads ───────────────────────────────────────────────────────────────────
export const detail = async (slug: string, actor: QCActor): Promise<ResponseQCPenyerahanDTO> => {
    const row = await loadRow(prisma, { slug });
    if (!row) throw qcNotFound("Penyerahan tidak ditemukan");
    assertPurchaseCategory(actor, row.incoming.po.supplier, "read");
    return mapPenyerahan(row, row.status === "DRAFT" ? await readHolders(prisma, [row.destination_kind]) : {});
};

export const list = async (query: QueryQCPenyerahanDTO, actor: QCActor): Promise<PaginatedResponse<ResponseQCPenyerahanRowDTO, QueryQCPenyerahanDTO>> => {
    const { skip, take } = GetPagination(query.page, query.take);
    const categories = readablePurchaseCategories(actor);
    if (categories.length === 0) return { items: [], total: 0, page: query.page, take, query };
    const and: Prisma.QCPenyerahanWhereInput[] = [];
    // ADR 0026 §3 (Q1): with every category readable the filter is a tautology, so skip it.
    if (!readsEveryPurchaseCategory(categories)) and.push({ incoming: { po: { supplier: supplierCategoryWhere(categories) } } });
    if (query.status) and.push({ status: query.status });
    if (query.destination_kind) and.push({ destination_kind: query.destination_kind });
    if (query.search) {
        and.push({ OR: [
            { penyerahan_number: { contains: query.search, mode: "insensitive" } },
            { incoming: { incoming_number: { contains: query.search, mode: "insensitive" } } },
            { incoming: { po: { po_number: { contains: query.search, mode: "insensitive" } } } },
        ] });
    }
    const where: Prisma.QCPenyerahanWhereInput = { AND: and };
    const [rows, total] = await Promise.all([
        prisma.qCPenyerahan.findMany({ where, select: listSelect, skip, take, orderBy: [{ created_at: "desc" }, { id: "asc" }] }),
        prisma.qCPenyerahan.count({ where }),
    ]);
    const holders = await readHolders(prisma, rows.filter((row) => row.status === "DRAFT").map((row) => row.destination_kind));
    return { items: rows.map((row) => mapRow(row, holders)), total, page: query.page, take, query };
};

/** "Cetak" of a POSTED or REVERSED document (AC67). The print reads the stored document only; a DRAFT answers 409. */
export const print = async (slug: string, actor: QCActor): Promise<ResponseQCPenyerahanPrintDTO> => {
    const row = await loadRow(prisma, { slug });
    if (!row) throw qcNotFound("Penyerahan tidak ditemukan");
    assertPurchaseCategory(actor, row.incoming.po.supplier, "read");
    if (row.status === "DRAFT") throw stateInvalid("Draf Penyerahan belum dapat dicetak");
    if (!row.penyerahan_number || !row.submitted_at || !row.submitted_by || !row.destination_warehouse) {
        throw new Error("QC_PENYERAHAN_BROKEN: a posted document without its number, submitter, or destination");
    }
    return ResponseQCPenyerahanPrintSchema.parse({
        penyerahan_number: row.penyerahan_number,
        status: row.status,
        submitted_at: row.submitted_at,
        submitted_by: row.submitted_by,
        qc_warehouse: row.incoming.qc_warehouse,
        destination_warehouse: row.destination_warehouse,
        incoming: { incoming_number: row.incoming.incoming_number },
        po: { po_number: row.incoming.po.po_number },
        supplier: { name: row.incoming.po.supplier.name },
        lines: row.lines.map((line) => {
            const fields = qcItemFields(lineLot(line), line.qty ?? 0);
            return {
                lot_code: line.lot.lot_code, item: fields.item, qty: toQty(line.qty ?? 0), unit: fields.unit,
                item_unit_qty: fields.item_unit_qty, item_unit: fields.item_unit,
            };
        }),
    });
};
