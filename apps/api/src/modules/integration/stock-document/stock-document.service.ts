import { createHash } from "node:crypto";
import type { Prisma } from "@prisma/client";
import prisma from "../../../config/prisma.js";
import { ConflictError, ValidationError, integrationBusyError } from "../../../lib/errors.js";
import { isPrismaTransactionStartTimeout, isPrismaUniqueErrorOn } from "../../../lib/prisma-errors.js";
import { postStockEntries, type StockPostingEntry } from "../../../lib/stock-ledger.js";
import type { IntegrationClientContext } from "../../../types/index.js";
import {
    StoredStockDocumentLinesSchema,
    type RequestIntegrationStockDocumentDTO, type ResponseIntegrationStockDocumentDTO,
} from "./stock-document.schema.js";

// Rules: docs/modules/integration/stock-document/README.md (BR*), order: flow.md → Document processing.

type StockDocumentClient = Pick<IntegrationClientContext, "id" | "code">;
type StockDocumentLine = RequestIntegrationStockDocumentDTO["lines"][number];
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

const requestHashOf = (body: RequestIntegrationStockDocumentDTO): string =>
    createHash("sha256").update(JSON.stringify(canonical(body))).digest("hex");

const JAKARTA_MONTH = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta", year: "numeric", month: "2-digit" });

// BR12: the first day of the month of occurred_at in Asia/Jakarta.
function periodMonthOf(occurredAt: Date): Date {
    const parts = JAKARTA_MONTH.formatToParts(occurredAt);
    const part = (type: "year" | "month") => Number(parts.find((p) => p.type === type)?.value);
    return new Date(Date.UTC(part("year"), part("month") - 1, 1));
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

// BR4: the outlet must exist and must not be in trash.
async function resolveOutletId(tx: Prisma.TransactionClient, slug: string): Promise<string> {
    const outlet = await tx.outlet.findFirst({ where: { slug, deleted_at: null }, select: { id: true } });
    if (!outlet) throw invalid([issue(["location", "slug"], "Outlet tidak dikenal atau sudah dihapus")]);
    return outlet.id;
}

// BR7: a known FG code; an FG in trash is accepted.
async function resolveFinishGoodIds(tx: Prisma.TransactionClient, lines: StockDocumentLine[]): Promise<Map<string, string>> {
    const codes = [...new Set(lines.map((line) => line.fg_code))];
    const rows = await tx.finishGood.findMany({ where: { code: { in: codes } }, select: { id: true, code: true } });
    const ids = new Map(rows.map((row) => [row.code, row.id]));
    const issues = lines.flatMap((line, index) =>
        ids.has(line.fg_code) ? [] : [issue(["lines", index, "fg_code"], `FG code tidak dikenal: ${line.fg_code}`)]);
    if (issues.length > 0) throw invalid(issues);
    return ids;
}

// BR8: a nonzero line id is unique per client. A race past this check fails the insert with P2002 (mapped below).
async function assertMovementIdsUnused(tx: Prisma.TransactionClient, scope: string, lines: StockDocumentLine[]): Promise<void> {
    const keys = lines.filter((line) => line.qty !== 0).map((line) => line.movement_id);
    if (keys.length === 0) return;
    const used = await tx.stockMovement.findMany({
        where: { idempotency_scope: scope, idempotency_key: { in: keys } },
        select: { idempotency_key: true },
    });
    // PostgreSQL returns a uuid in lowercase; the line may use another case.
    const usedKeys = new Set(used.map((row) => row.idempotency_key));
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
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`${client.id}:${body.document_id}`}::text, 0))`;
    const concurrent = await findReplay(tx, client.id, body, requestHash);
    if (concurrent) return concurrent;

    const outletId = await resolveOutletId(tx, body.location.slug);
    const fgIds = await resolveFinishGoodIds(tx, body.lines);
    const scope = idempotencyScopeOf(client.id);
    await assertMovementIdsUnused(tx, scope, body.lines);

    // BR15: the server sets the actor, the period, and the posting group; the rest is stored as information.
    const occurredAt = new Date(body.occurred_at);
    const periodMonth = periodMonthOf(occurredAt);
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

    // BR9: a zero line writes no movement; a document with only zero lines posts nothing.
    const entries: StockPostingEntry[] = body.lines.filter((line) => line.qty !== 0).map((line) => ({
        entity_type: "FG",
        entity_id: fgIds.get(line.fg_code)!,
        location_id: outletId,
        stock_condition: "GOOD",
        period_month: periodMonth,
        delta: line.qty,
        idempotency_key: line.movement_id,
    }));
    if (entries.length > 0) {
        await postStockEntries(tx, entries, {
            posting_group_id: postingGroupId,
            actor: `integration:${client.code}`,
            reason: body.kind,
            idempotency_scope: scope,
            negativeBalance: "allow",
        });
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
