import { createHash } from "node:crypto";
import type { Prisma } from "@prisma/client";
import prisma from "../../../config/prisma.js";
import { AppError, ConflictError, ValidationError, integrationBusyError } from "../../../lib/errors.js";
import { lockItemStockItems, lockItemStockOutlets, postItemStockEntries, type ItemStockEntry, type ItemStockInsufficientDetail } from "../../../lib/item-stock-ledger.js";
import { isPrismaTransactionStartTimeout, isPrismaUniqueErrorOn } from "../../../lib/prisma-errors.js";
import type { IntegrationClientContext } from "../../../types/index.js";
import {
    StoredStockDocumentLinesSchema,
    type RequestIntegrationStockDocumentDTO, type ResponseIntegrationStockDocumentDTO,
} from "./stock-document.schema.js";

// Rules: docs/modules/integration/stock-document/README.md (BR*), order: flow.md → Document processing.

type StockDocumentClient = Pick<IntegrationClientContext, "id" | "code">;
type StockDocumentLine = RequestIntegrationStockDocumentDTO["lines"][number];
type StockDocumentKind = RequestIntegrationStockDocumentDTO["kind"];
type ReplayClient = Pick<Prisma.TransactionClient, "integrationStockDocument">;
type Issue = { code: "custom"; path: Array<string | number>; message: string };

const issue = (path: Array<string | number>, message: string): Issue => ({ code: "custom", path, message });
const invalid = (issues: Issue[]) => new ValidationError("Validasi gagal", issues);
const idempotencyConflict = () => new ConflictError("document_id sudah dipakai untuk isi dokumen lain", "IDEMPOTENCY_CONFLICT");
const movementIdReused = (path: Array<string | number>) => issue(path, "movement_id sudah dipakai dokumen lain");

// S11: the API key decides the scope, not source.brand.
const idempotencyScopeOf = (clientId: string) => `integration:${clientId}`;

// BR3: keys sorted at every depth, so the hash does not depend on the key order of the body.
const canonical = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(canonical);
    if (typeof value !== "object" || value === null) return value;
    const record = value as Record<string, unknown>;
    return Object.fromEntries(Object.keys(record).sort().map((key) => [key, canonical(record[key])]));
};

// A UUID is case-insensitive (the columns are uuid): hash the ids in lowercase, so a retry in another case replays.
const hashInputOf = (body: RequestIntegrationStockDocumentDTO): RequestIntegrationStockDocumentDTO => ({
    ...body,
    document_id: body.document_id.toLowerCase(),
    lines: body.lines.map((line) => ({
        ...line,
        movement_id: line.movement_id.toLowerCase(),
        ...(line.refund_of_movement_id ? { refund_of_movement_id: line.refund_of_movement_id.toLowerCase() } : {}),
    })),
});

const requestHashOf = (body: RequestIntegrationStockDocumentDTO): string =>
    createHash("sha256").update(JSON.stringify(canonical(hashInputOf(body)))).digest("hex");

const JAKARTA_MONTH = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta", year: "numeric", month: "2-digit" });

// BR12: the first day of the month of a time in Asia/Jakarta.
function periodMonthOf(time: Date): Date {
    const parts = JAKARTA_MONTH.formatToParts(time);
    const part = (type: "year" | "month") => Number(parts.find((p) => p.type === type)?.value);
    return new Date(Date.UTC(part("year"), part("month") - 1, 1));
}

const MAX_MONTHS_BACK = 6;
const MAX_AHEAD_MS = 24 * 60 * 60 * 1000;

// BR12 plan 2: at most 6 months back; more than 24 hours ahead → 422; up to 24 hours ahead → the server month.
function resolvePeriodMonth(occurredAt: Date, now: Date): Date {
    if (occurredAt.getTime() > now.getTime() + MAX_AHEAD_MS) {
        throw invalid([issue(["occurred_at"], "occurred_at lebih dari 24 jam ke depan")]);
    }
    const period = periodMonthOf(occurredAt > now ? now : occurredAt);
    const current = periodMonthOf(now);
    const earliest = new Date(Date.UTC(current.getUTCFullYear(), current.getUTCMonth() - MAX_MONTHS_BACK, 1));
    if (period < earliest) throw invalid([issue(["occurred_at"], `occurred_at lebih lama dari ${MAX_MONTHS_BACK} bulan`)]);
    return period;
}

// BR9 plan 2 (flow.md → Kinds): the sign each kind allows; zero is always allowed.
const SIGN_BY_KIND: Record<StockDocumentKind, "out" | "in" | "any"> = {
    sale: "out", refund: "in", transfer_out: "out", transfer_in: "in", transfer_cancel: "in",
    receipt: "in", adjust: "any", count: "any", opening: "any", write_off: "out",
};

function assertLineSigns(kind: StockDocumentKind, lines: StockDocumentLine[]): void {
    const sign = SIGN_BY_KIND[kind];
    const wrong = (qty: number) => (sign === "out" && qty > 0) || (sign === "in" && qty < 0);
    const issues = lines.flatMap((line, index) =>
        wrong(line.qty) ? [issue(["lines", index, "qty"], `qty ${kind} harus ${sign === "out" ? "≤ 0" : "≥ 0"}`)] : []);
    if (issues.length > 0) throw invalid(issues);
}

async function findReplay(
    db: ReplayClient,
    clientId: string,
    body: RequestIntegrationStockDocumentDTO,
    requestHash: string,
): Promise<ResponseIntegrationStockDocumentDTO | null> {
    const header = await db.integrationStockDocument.findUnique({
        where: { client_id_document_id: { client_id: clientId, document_id: body.document_id } },
        select: { request_hash: true, lines: true },
    });
    if (!header) return null;
    if (header.request_hash !== requestHash) throw idempotencyConflict();
    const movement_ids = StoredStockDocumentLinesSchema.parse(header.lines).map((line) => line.movement_id);
    return { document_id: body.document_id, status: "replayed", movement_ids };
}

// BR4: the outlet code exists, is not in trash, and is set on this client (plan 2: 422, not 404, S05 exception).
// One message for every refusal, so a client cannot tell an outlet of another client from an unknown one (S05).
// The outlet share lock comes before the item locks (item ledger lock order, flow.md → Lock order). The owner is read after the lock (L381).
const outletRefused = () => invalid([issue(["location", "code"], "Outlet tidak dikenal atau tidak diatur untuk client ini")]);

async function resolveClientOutletId(tx: Prisma.TransactionClient, clientId: string, code: string): Promise<string> {
    const outlet = await tx.outlet.findFirst({ where: { code, deleted_at: null }, select: { id: true } });
    if (!outlet) throw outletRefused();
    const [locked] = await lockItemStockOutlets(tx, [outlet.id]);
    if (!locked || locked.deleted_at !== null || locked.integration_client_id !== clientId) throw outletRefused();
    return outlet.id;
}

// BR12 (S05, API3): the ledger details hold internal ids and reservation data. The client gets one object per refused line with the
// line path, the SKU it sent, the free qty, and the qty it asked for. Status 400 and code STOCK_INSUFFICIENT stay.
function clientShortage(error: AppError, lines: StockDocumentLine[]): ValidationError {
    const raw = (error as { details?: unknown }).details;
    const ledgerDetails = Array.isArray(raw) ? (raw as ItemStockInsufficientDetail[]) : [];
    const details = ledgerDetails.flatMap((detail) => {
        const index = detail.path?.[1];
        const line = typeof index === "number" ? lines[index] : undefined;
        if (!line) return [];
        return [{ path: ["lines", index as number, "qty"], fg_code: line.fg_code, available_qty: detail.available_qty, requested_qty: Math.abs(line.qty) }];
    });
    return new ValidationError(error.message, details, 400, "STOCK_INSUFFICIENT");
}

// BR10: a line fg_code is the SKU of a live FG item. An unknown, RM, or trashed SKU answers 422 on its line.
const fgCodeRefused = (index: number, code: string) => issue(["lines", index, "fg_code"], `FG code tidak dikenal: ${code}`);

async function resolveFgItemIds(tx: Prisma.TransactionClient, lines: StockDocumentLine[]): Promise<Map<string, string>> {
    const codes = [...new Set(lines.map((line) => line.fg_code))];
    const rows = await tx.item.findMany({ where: { sku: { in: codes }, type: "FG", deleted_at: null }, select: { id: true, sku: true } });
    const ids = new Map(rows.map((row) => [row.sku, row.id]));
    const issues = lines.flatMap((line, index) => (ids.has(line.fg_code) ? [] : [fgCodeRefused(index, line.fg_code)]));
    if (issues.length > 0) throw invalid(issues);
    return ids;
}

// The items FOR UPDATE, then the committed state: an item that went to Trash while the lock waited is refused as in BR10 (L354).
async function lockFgItems(tx: Prisma.TransactionClient, lines: StockDocumentLine[], ids: Map<string, string>): Promise<void> {
    const locked = new Map((await lockItemStockItems(tx, [...ids.values()])).map((row) => [row.id, row]));
    const issues = lines.flatMap((line, index) => {
        const row = locked.get(ids.get(line.fg_code)!);
        return row && row.type === "FG" && row.deleted_at === null ? [] : [fgCodeRefused(index, line.fg_code)];
    });
    if (issues.length > 0) throw invalid(issues);
}

// BR14: a nonzero line id is unique per client across the pre-cutover history rows and the item ledger (S12f BR34: the frozen
// `stock_movements` table is not read). A race past this check ends in the ledger key lock (IDEMPOTENCY_CONFLICT, mapped in
// applyStockDocument) or in P2002 (mapped in postStockDocument). The history table gets no new row.
async function assertMovementIdsUnused(tx: Prisma.TransactionClient, scope: string, lines: StockDocumentLine[]): Promise<void> {
    const keys = lines.filter((line) => line.qty !== 0).map((line) => line.movement_id.toLowerCase());
    if (keys.length === 0) return;
    const [historyRows, itemRows] = await Promise.all([
        tx.itemStockHistoryMovement.findMany({ where: { idempotency_scope: scope, idempotency_key: { in: keys } }, select: { idempotency_key: true } }),
        tx.itemStockMovement.findMany({ where: { idempotency_scope: scope, idempotency_key: { in: keys } }, select: { idempotency_key: true } }),
    ]);
    // PostgreSQL returns a uuid in lowercase; the line may use another case.
    const usedKeys = new Set([...historyRows, ...itemRows].map((row) => row.idempotency_key));
    const issues = lines.flatMap((line, index) =>
        line.qty !== 0 && usedKeys.has(line.movement_id.toLowerCase()) ? [movementIdReused(["lines", index, "movement_id"])] : []);
    if (issues.length > 0) throw invalid(issues);
}

async function applyStockDocument(
    tx: Prisma.TransactionClient,
    client: StockDocumentClient,
    body: RequestIntegrationStockDocumentDTO,
    requestHash: string,
): Promise<ResponseIntegrationStockDocumentDTO> {
    // The advisory lock serializes requests with the same key; the second check sees a header committed meanwhile (BR2).
    // The key uses the lowercase document_id: a UUID is case-insensitive, like the column and the request hash.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`${client.id}:${body.document_id.toLowerCase()}`}::text, 0))`;
    const concurrent = await findReplay(tx, client.id, body, requestHash);
    if (concurrent) return concurrent;

    const outletId = await resolveClientOutletId(tx, client.id, body.location.code);
    assertLineSigns(body.kind, body.lines);
    const occurredAt = new Date(body.occurred_at);
    const periodMonth = resolvePeriodMonth(occurredAt, new Date());
    const fgIds = await resolveFgItemIds(tx, body.lines);
    await lockFgItems(tx, body.lines, fgIds);
    const scope = idempotencyScopeOf(client.id);
    await assertMovementIdsUnused(tx, scope, body.lines);

    // BR15: the server sets the actor, the period, and the posting group; the rest is stored as information.
    const postingGroupId = crypto.randomUUID();
    await tx.integrationStockDocument.create({
        data: {
            client_id: client.id,
            document_id: body.document_id,
            kind: body.kind,
            outlet_id: outletId,
            occurred_at: occurredAt,
            recorded_at: body.recorded_at ? new Date(body.recorded_at) : null,
            period_month: periodMonth,
            ref_type: body.ref?.type ?? null,
            ref_id: body.ref?.id ?? null,
            ref_number: body.ref?.number ?? null,
            part_index: body.part?.index ?? null,
            part_count: body.part?.count ?? null,
            source: body.source,
            lines: body.lines,
            tenders: body.tenders,
            customer_ref: body.customer_ref ?? null,
            request_hash: requestHash,
            posting_group_id: postingGroupId,
        },
    });

    // BR9, BR11: a zero line writes no movement; a document with only zero lines posts nothing. Each nonzero line is one entry with its own
    // posting group (user Q11): two lines of one SKU would break the unique (posting group, item, outlet, condition). A refund goes to RETURN.
    const entries: ItemStockEntry[] = body.lines.flatMap((line, index) => line.qty === 0 ? [] : [{
        item_id: fgIds.get(line.fg_code)!,
        item_type: "FG" as const,
        outlet_id: outletId,
        stock_condition: body.kind === "refund" ? ("RETURN" as const) : ("GOOD" as const),
        delta: line.qty,
        idempotency_key: line.movement_id,
        posting_group_id: crypto.randomUUID(),
        path: ["lines", index, "qty"],
    }]);
    if (entries.length > 0) {
        try {
            await postItemStockEntries(tx, entries, {
                posting_group_id: postingGroupId,
                actor: `integration:${client.code}`,
                reason: body.kind,
                idempotency: { scope, request_hash: requestHash },
            });
        } catch (err) {
            // A parallel document that took a line id first: the ledger key lock waits for the winner, then answers a conflict (other hash).
            // The header replay conflict is raised by findReplay before this call, so this code is the movement id (BR14).
            if (err instanceof AppError && err.code === "IDEMPOTENCY_CONFLICT") throw invalid([movementIdReused(["lines"])]);
            if (err instanceof AppError && err.code === "STOCK_INSUFFICIENT") throw clientShortage(err, body.lines);
            throw err;
        }
    }
    return { document_id: body.document_id, status: "applied", movement_ids: body.lines.map((line) => line.movement_id) };
}

/** Applies one stock document of an integration client in one transaction (BR14), or answers its replay. */
export const postStockDocument = async (
    client: StockDocumentClient,
    body: RequestIntegrationStockDocumentDTO,
): Promise<ResponseIntegrationStockDocumentDTO> => {
    const requestHash = requestHashOf(body);
    const replay = await findReplay(prisma, client.id, body, requestHash);
    if (replay) return replay;

    try {
        return await prisma.$transaction((tx) => applyStockDocument(tx, client, body, requestHash), { maxWait: 5_000, timeout: 30_000 });
    } catch (err) {
        if (isPrismaTransactionStartTimeout(err)) throw integrationBusyError();
        // A header unique hit means the same key committed first: answer as a replay (N2).
        if (isPrismaUniqueErrorOn(err, "document_id")) {
            const committed = await findReplay(prisma, client.id, body, requestHash);
            if (committed) return committed;
        }
        // A line id taken by a parallel document: the whole document rolls back (BR8, N5).
        if (isPrismaUniqueErrorOn(err, "idempotency_key")) throw invalid([movementIdReused(["lines"])]);
        throw err;
    }
};
