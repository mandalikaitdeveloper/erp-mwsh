import { Prisma, type QCInspectionLevel, type QCSamplingStandardEventType, type QCSamplingStandardStatus } from "@prisma/client";
import prisma from "../../../../config/prisma.js";
import { ConflictError, NotFoundError } from "../../../../lib/errors.js";
import { isPrismaUniqueErrorOn } from "../../../../lib/prisma-errors.js";
import { GetPagination } from "../../../../lib/utils/pagination.js";
import type { PaginatedResponse } from "../../../../types/index.js";
import {
    dateOnly,
    idempotencyConflict,
    jakartaToday,
    qcRequestHash,
    qcScope,
    staleVersion,
    toQcResultJson,
    type QCActor,
    type QCClient,
    type QCIdempotency,
} from "../internal/qc.shared.js";
import {
    findActiveSamplingStandardId,
    readActiveSamplingStandard,
    samplingStandardInclude,
    type SamplingStandardRow,
} from "../internal/sampling-standard.shared.js";
import { SAMPLING_TEMPLATE } from "../internal/sampling-template.shared.js";
import {
    ResponseQCSamplingStandardSchema,
    type QueryQCSamplingStandardDeleteDTO,
    type QueryQCSamplingStandardDTO,
    type RequestQCSamplingStandardCreateDTO,
    type RequestQCSamplingStandardSaveDTO,
    type ResponseQCSamplingStandardDTO,
    type ResponseQCSamplingStandardListItemDTO,
} from "./sampling-standard.schema.js";

// QC sampling standard: versions of the AQL matrix (docs/modules/qc/sampling-standard/). A draft is created, saved
// whole, and deleted here; publish is its own transition. Lock order of each write (flow.md → Status lifecycle, D14):
// the advisory lock of the idempotency key, then the replay read, then the table lock (create) or the standard row
// lock (save, delete), then the standard row, the ranges, and the cells. Each write is one READ COMMITTED
// transaction: the database guards refuse another isolation level (data.md → Data rules).

export type SamplingStandardResult = ResponseQCSamplingStandardDTO & { replayed: boolean };

const TX_OPTIONS = { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted, timeout: 30_000 } as const;

// ─── Errors (api.md → Error cases) ───────────────────────────────────────────
// A domain 404 code apart from the generic NOT_FOUND of a path without a route, so a resend can trust it (flow.md).
const samplingStandardNotFound = () => new NotFoundError("Standar sampling tidak ditemukan", "SAMPLING_STANDARD_NOT_FOUND");
const draftExists = () => new ConflictError("Draft standar sampling sudah ada", "SAMPLING_STANDARD_DRAFT_EXISTS");
const publishedVersion = () => new ConflictError("Versi standar sampling sudah terbit dan tidak dapat diubah", "SAMPLING_STANDARD_PUBLISHED");

// ─── Response projection (api.md → Version response) ─────────────────────────
type StandardHeader = Omit<SamplingStandardRow, "ranges">;

/** The version fields of a list row and of the detail. `is_active` is computed by the server (BR6); a draft is never active. */
const toListItem = (row: StandardHeader, activeId: string | null): ResponseQCSamplingStandardListItemDTO => ({
    slug: row.slug,
    status: row.status,
    version_number: row.version_number,
    is_active: row.status === "PUBLISHED" && row.id === activeId,
    document_code: row.document_code,
    revision: row.revision,
    basis: row.basis,
    // The CHECK keeps aql at most 1,000 with three decimals, far below the safe-integer bound (D07).
    aql: row.aql.toNumber(),
    default_level: row.default_level,
    full_inspection_limit: row.full_inspection_limit,
    effective_from: dateOnly(row.effective_from),
    notes: row.notes,
    version: row.version,
    created_by: row.created_by,
    created_at: row.created_at,
    published_by: row.published_by,
    published_at: row.published_at,
});

/** The detail adds the matrix; each cell carries Re = Ac + 1 (BR1). */
const toDetail = (row: SamplingStandardRow, activeId: string | null): ResponseQCSamplingStandardDTO => ({
    ...toListItem(row, activeId),
    ranges: row.ranges.map((range) => ({
        lot_min: range.lot_min,
        lot_max: range.lot_max,
        cells: range.cells.map((cell) => ({ level: cell.level, sample_size: cell.sample_size, ac: cell.ac, re: cell.ac + 1 })),
    })),
});

/** One read of the standard, its ranges, and its cells: a statement per table, never one per range (D09). */
const loadStandard = (client: QCClient, id: string): Promise<SamplingStandardRow> =>
    client.qCSamplingStandard.findUniqueOrThrow({ where: { id }, include: samplingStandardInclude });

// ─── Idempotency and events (flow.md → Idempotency, S11, S14) ────────────────
type SamplingStandardOperation = "QC_SAMPLING_STANDARD_CREATE" | "QC_SAMPLING_STANDARD_SAVE" | "QC_SAMPLING_STANDARD_DELETE";

/**
 * Scope per operation and actor. The key is turned into lower case once: the lock, the read, the stored row, and
 * the hash use that one form (L452). The hash holds the slug of the path, the body without the key, and the delete query.
 */
const idempotencyOf = (operation: SamplingStandardOperation, actor: QCActor, key: string, request: Parameters<typeof qcRequestHash>[0]): QCIdempotency => ({
    scope: qcScope(operation, actor.id),
    key: key.toLowerCase(),
    hash: qcRequestHash(request),
});

/**
 * Steps 1 to 3 of flow.md → Idempotency: the advisory lock on scope and key, then the replay read. A parallel send of
 * the same key waits on the lock, so its read sees the committed event. The replay runs before every state guard (L232).
 */
async function lockKeyAndReplay(tx: QCClient, idempotency: QCIdempotency): Promise<SamplingStandardResult | null> {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`${idempotency.scope}:${idempotency.key}`}::text, 0))`;
    const event = await tx.qCSamplingStandardEvent.findUnique({
        where: { idempotency_scope_idempotency_key: { idempotency_scope: idempotency.scope, idempotency_key: idempotency.key } },
        select: { request_hash: true, result: true },
    });
    if (!event) return null;
    if (event.request_hash !== idempotency.hash) throw idempotencyConflict();
    return { ...ResponseQCSamplingStandardSchema.parse(event.result), replayed: true };
}

/** The state of a version in an event row: the version with its matrix. `is_active` is a read-time mark, not state. */
const stateOf = (version: ResponseQCSamplingStandardDTO): Prisma.InputJsonObject => {
    const { is_active: _readTimeMark, replayed: _replayMark, ...state } = version;
    return toQcResultJson(state);
};

type EventInput = {
    event_type: QCSamplingStandardEventType;
    standard: { id: string; slug: string };
    actor: QCActor;
    idempotency: QCIdempotency;
    before?: ResponseQCSamplingStandardDTO;
    after?: ResponseQCSamplingStandardDTO;
    /** The first answer; a replay returns it (S11). */
    result: ResponseQCSamplingStandardDTO;
};

/** The one event row of an accepted write, in its transaction: the audit record (S14) and the replay record (S11). */
async function writeEvent(tx: QCClient, input: EventInput): Promise<void> {
    await tx.qCSamplingStandardEvent.create({
        data: {
            event_type: input.event_type,
            standard_id: input.standard.id,
            standard_slug: input.standard.slug,
            actor_id: input.actor.id,
            actor_email: input.actor.email,
            idempotency_scope: input.idempotency.scope,
            idempotency_key: input.idempotency.key,
            request_hash: input.idempotency.hash,
            ...(input.before && { before_state: stateOf(input.before) }),
            ...(input.after && { after_state: stateOf(input.after) }),
            result: toQcResultJson(input.result),
        },
    });
}

// ─── Locks and matrix ────────────────────────────────────────────────────────
type LockedStandard = { id: string; slug: string; status: QCSamplingStandardStatus; version: number };

/**
 * Locks the standard row (FOR UPDATE, D14), then checks its state under that lock (D12): no row → 404, a published
 * version → 409 SAMPLING_STANDARD_PUBLISHED, another row version → 409 STALE_VERSION.
 */
async function lockDraft(tx: QCClient, slug: string, expectedVersion: number): Promise<LockedStandard> {
    const [row] = await tx.$queryRaw<LockedStandard[]>`
        SELECT id, slug, status::text AS status, version FROM qc_sampling_standards WHERE slug = ${slug} FOR UPDATE
    `;
    if (!row) throw samplingStandardNotFound();
    if (row.status === "PUBLISHED") throw publishedVersion();
    if (row.version !== expectedVersion) throw staleVersion();
    return row;
}

type MatrixInput = ReadonlyArray<{
    lot_min: number;
    lot_max: number | null;
    cells: ReadonlyArray<{ level: QCInspectionLevel; sample_size: number; ac: number }>;
}>;

/** The ranges, then their cells (data.md → Lock protocol): two statements for the whole matrix (D09). */
async function insertMatrix(tx: QCClient, standardId: string, ranges: MatrixInput): Promise<void> {
    const rows = ranges.map((range) => ({ id: crypto.randomUUID(), range }));
    await tx.qCSamplingRange.createMany({
        data: rows.map(({ id, range }) => ({ id, standard_id: standardId, lot_min: range.lot_min, lot_max: range.lot_max })),
    });
    await tx.qCSamplingCell.createMany({
        data: rows.flatMap(({ id, range }) => range.cells.map((cell) => ({ range_id: id, level: cell.level, sample_size: cell.sample_size, ac: cell.ac }))),
    });
}

/** BR3, BR15: the active version, else the latest published version (the highest number), else none: the template. */
async function readCopySource(tx: QCClient, today: string): Promise<SamplingStandardRow | null> {
    const active = await readActiveSamplingStandard(tx, today);
    if (active) return active;
    return tx.qCSamplingStandard.findFirst({ where: { status: "PUBLISHED" }, orderBy: { version_number: "desc" }, include: samplingStandardInclude });
}

/** The header of a new draft: the settings of the source, or the defaults of the template (BR15, T10.5). */
const draftHeaderOf = (source: SamplingStandardRow | null) => {
    const header = source ?? SAMPLING_TEMPLATE;
    return {
        document_code: header.document_code,
        revision: header.revision,
        basis: header.basis,
        aql: header.aql,
        default_level: header.default_level,
        full_inspection_limit: header.full_inspection_limit,
        notes: header.notes,
    };
};

const businessDateValue = (value: string): Date => new Date(`${value}T00:00:00.000Z`);

// ─── Read ────────────────────────────────────────────────────────────────────
// The draft first, then the versions by number, newest first; id is the last tie-break (api.md → List query, D10).
const LIST_ORDER = [{ version_number: { sort: "desc", nulls: "first" } }, { id: "asc" }] satisfies Prisma.QCSamplingStandardOrderByWithRelationInput[];

export const list = async (query: QueryQCSamplingStandardDTO): Promise<PaginatedResponse<ResponseQCSamplingStandardListItemDTO, QueryQCSamplingStandardDTO>> => {
    const { skip, take } = GetPagination(query.page, query.take);
    const where: Prisma.QCSamplingStandardWhereInput = query.status ? { status: query.status } : {};
    // Three statements for any page size: the page, the count, and the id of the active version (D09).
    const [rows, total, activeId] = await Promise.all([
        prisma.qCSamplingStandard.findMany({ where, orderBy: LIST_ORDER, skip, take }),
        prisma.qCSamplingStandard.count({ where }),
        findActiveSamplingStandardId(prisma, jakartaToday()),
    ]);
    return { items: rows.map((row) => toListItem(row, activeId)), total, page: query.page, take, query };
};

/** One version with its matrix; a draft is readable too (BR14). Throws 404 SAMPLING_STANDARD_NOT_FOUND. */
export const detail = async (slug: string): Promise<ResponseQCSamplingStandardDTO> => {
    const [row, activeId] = await Promise.all([
        prisma.qCSamplingStandard.findUnique({ where: { slug }, include: samplingStandardInclude }),
        findActiveSamplingStandardId(prisma, jakartaToday()),
    ]);
    if (!row) throw samplingStandardNotFound();
    return toDetail(row, activeId);
};

// ─── Writes ──────────────────────────────────────────────────────────────────
/**
 * "Buat Versi Baru" (BR3, BR15): a draft that copies the active version, else the latest published version, else
 * the template, with today in Asia/Jakarta as its effective date. Throws 409 SAMPLING_STANDARD_DRAFT_EXISTS and
 * 409 IDEMPOTENCY_CONFLICT.
 */
export const create = async (data: RequestQCSamplingStandardCreateDTO, actor: QCActor): Promise<SamplingStandardResult> => {
    const idempotency = idempotencyOf("QC_SAMPLING_STANDARD_CREATE", actor, data.idempotency_key, { slug: "" });
    try {
        return await prisma.$transaction(async (tx): Promise<SamplingStandardResult> => {
            const replay = await lockKeyAndReplay(tx, idempotency);
            if (replay) return replay;
            // data.md → Seed: the table lock comes before the read of the source, so the source is chosen apart
            // from the seed and from every change of a standard row.
            await tx.$executeRaw`LOCK TABLE qc_sampling_standards IN SHARE ROW EXCLUSIVE MODE`;
            const today = jakartaToday();
            const source = await readCopySource(tx, today);
            const created = await tx.qCSamplingStandard.create({
                data: { slug: `qcs-${crypto.randomUUID()}`, ...draftHeaderOf(source), effective_from: businessDateValue(today), created_by: actor.email },
                select: { id: true, slug: true },
            });
            await insertMatrix(tx, created.id, source?.ranges ?? SAMPLING_TEMPLATE.ranges);
            const draft = toDetail(await loadStandard(tx, created.id), null);
            await writeEvent(tx, { event_type: "CREATED", standard: created, actor, idempotency, after: draft, result: draft });
            return { ...draft, replayed: false };
        }, TX_OPTIONS);
    } catch (err) {
        // BR3, E03: the one-draft index decides; no read checks it first.
        if (isPrismaUniqueErrorOn(err, "status")) throw draftExists();
        throw err;
    }
};

/**
 * "Simpan" (BR4): replaces the whole draft, its ranges and cells included, and raises `version` by 1. Throws 404
 * SAMPLING_STANDARD_NOT_FOUND, 409 SAMPLING_STANDARD_PUBLISHED, 409 STALE_VERSION, and 409 IDEMPOTENCY_CONFLICT.
 */
export const save = async (slug: string, data: RequestQCSamplingStandardSaveDTO, actor: QCActor): Promise<SamplingStandardResult> => {
    const { idempotency_key: key, ...body } = data;
    const idempotency = idempotencyOf("QC_SAMPLING_STANDARD_SAVE", actor, key, { slug, ...body });
    return prisma.$transaction(async (tx): Promise<SamplingStandardResult> => {
        const replay = await lockKeyAndReplay(tx, idempotency);
        if (replay) return replay;
        const locked = await lockDraft(tx, slug, data.expected_version);
        // before_state is read under the row lock, before any row changes (data.md → Data rules).
        const before = toDetail(await loadStandard(tx, locked.id), null);
        await tx.qCSamplingStandard.update({
            where: { id: locked.id },
            data: {
                document_code: data.document_code,
                revision: data.revision,
                basis: data.basis,
                aql: data.aql,
                default_level: data.default_level,
                full_inspection_limit: data.full_inspection_limit,
                effective_from: businessDateValue(data.effective_from),
                notes: data.notes,
                version: { increment: 1 },
            },
        });
        // The cells go with the cascade of their ranges.
        await tx.qCSamplingRange.deleteMany({ where: { standard_id: locked.id } });
        await insertMatrix(tx, locked.id, data.ranges);
        const after = toDetail(await loadStandard(tx, locked.id), null);
        await writeEvent(tx, { event_type: "UPDATED", standard: locked, actor, idempotency, before, after, result: after });
        return { ...after, replayed: false };
    }, TX_OPTIONS);
};

/**
 * "Hapus Draft" (BR4, D11): a hard delete of the draft; its ranges and cells go with the cascade. The answer is the
 * deleted draft. Throws 404 SAMPLING_STANDARD_NOT_FOUND, 409 SAMPLING_STANDARD_PUBLISHED, 409 STALE_VERSION, and
 * 409 IDEMPOTENCY_CONFLICT.
 */
export const remove = async (slug: string, query: QueryQCSamplingStandardDeleteDTO, actor: QCActor): Promise<SamplingStandardResult> => {
    const idempotency = idempotencyOf("QC_SAMPLING_STANDARD_DELETE", actor, query.idempotency_key, { slug, expected_version: query.expected_version });
    return prisma.$transaction(async (tx): Promise<SamplingStandardResult> => {
        const replay = await lockKeyAndReplay(tx, idempotency);
        if (replay) return replay;
        const locked = await lockDraft(tx, slug, query.expected_version);
        const before = toDetail(await loadStandard(tx, locked.id), null);
        await tx.qCSamplingStandard.delete({ where: { id: locked.id } });
        await writeEvent(tx, { event_type: "DELETED", standard: locked, actor, idempotency, before, result: before });
        return { ...before, replayed: false };
    }, TX_OPTIONS);
};
