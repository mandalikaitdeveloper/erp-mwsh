import { QCInspectionLevel as INSPECTION_LEVELS } from "@erp/shared/enums";
import { Prisma, type QCSamplingStandardStatus } from "@prisma/client";
import prisma from "../../../../config/prisma.js";
import { ConflictError, ValidationError } from "../../../../lib/errors.js";
import { isPrismaCheckViolationOn, isPrismaUniqueError, isPrismaUniqueErrorOn } from "../../../../lib/prisma-errors.js";
import { escapeLike } from "../../../../lib/sql-like.js";
import { GetPagination } from "../../../../lib/utils/pagination.js";
import type { PaginatedResponse } from "../../../../types/index.js";
import {
    idempotencyConflict,
    jakartaToday,
    qcRequestHash,
    qcScope,
    staleVersion,
    type QCActor,
    type QCClient,
    type QCIdempotency,
} from "../internal/qc.shared.js";
import { samplingIsoMatrix } from "../internal/sampling-iso.shared.js";
import {
    businessDateValue,
    insertSamplingMatrix,
    isSamplingIsoCells,
    isSamplingIsoRanges,
    loadAnswer,
    loadStandard,
    samplingStandardInclude,
    samplingStandardNotFound,
    samplingStandardNotPublished,
    toAnswer,
    toDetail,
    toListItem,
    writeEvent,
    type SamplingStandardRow,
} from "../internal/sampling-standard.shared.js";
import { SAMPLING_TEMPLATE } from "../internal/sampling-template.shared.js";
import {
    QC_SAMPLING_MAX_RANGES,
    ResponseQCSamplingStandardSchema,
    type QueryQCSamplingStandardDeleteDTO,
    type QueryQCSamplingStandardDTO,
    type QueryQCSamplingStandardIsoMatrixDTO,
    type RequestQCSamplingStandardArchiveDTO,
    type RequestQCSamplingStandardCreateDTO,
    type RequestQCSamplingStandardCreateLegacyDTO,
    type RequestQCSamplingStandardPublishDTO,
    type RequestQCSamplingStandardRestoreDTO,
    type RequestQCSamplingStandardSaveDTO,
    type RequestQCSamplingStandardSaveLegacyDTO,
    type RequestQCSamplingStandardSetDefaultDTO,
    type RequestQCSamplingStandardSetSpecialDefaultDTO,
    type ResponseQCSamplingIsoMatrixDTO,
    type ResponseQCSamplingStandardDTO,
    type ResponseQCSamplingStandardListItemDTO,
} from "./sampling-standard.schema.js";

// QC sampling standard: versions of the AQL matrix (docs/modules/qc/sampling-standard/ and its change
// docs/modules/qc/sampling-standard-simplify/). A draft is created from the ISO matrix, saved whole, deleted, and
// published; a published version takes the default mark or the mark "Default Uji Khusus" (special-test BR6), is
// archived, and is restored. Lock order of each write
// (sampling-standard-simplify/flow.md → Locks, D14): the advisory lock of the idempotency key, the replay read, the
// table lock in SHARE ROW EXCLUSIVE mode, then the standard rows FOR UPDATE in id order, then the ranges and the cells.
// Each write is one READ COMMITTED transaction: the database guards refuse another isolation level (data.md → Data
// rules). Each read is one read-only REPEATABLE READ transaction with its statements in sequence: a save or a delete
// replaces or removes the rows of a draft, so a read of several statements needs one snapshot (D12, L389). The guards
// check writes only, so they allow this read.

export type SamplingStandardResult = ResponseQCSamplingStandardDTO & { replayed: boolean };

const TX_OPTIONS = { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted, timeout: 30_000 } as const;
const READ_TX_OPTIONS = { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead } as const;

// ─── Errors (api.md → Error cases) ───────────────────────────────────────────
// SAMPLING_STANDARD_NOT_FOUND and SAMPLING_STANDARD_NOT_PUBLISHED live in ../internal/sampling-standard.shared.ts: the
// plans of a chosen version in the Incoming service answer them too.
const draftExists = () => new ConflictError("Draft standar sampling sudah ada", "SAMPLING_STANDARD_DRAFT_EXISTS");
const publishedVersion = () => new ConflictError("Versi standar sampling sudah terbit dan tidak dapat diubah", "SAMPLING_STANDARD_PUBLISHED");
const nameTaken = () => new ConflictError("Nama standar sampling sudah dipakai versi lain. Pakai nama lain.", "SAMPLING_STANDARD_NAME_TAKEN");
const notArchived = () => new ConflictError("Versi standar sampling tidak berstatus arsip", "SAMPLING_STANDARD_NOT_ARCHIVED");
const isDefaultVersion = () =>
    new ConflictError("Versi default tidak dapat diarsipkan. Jadikan versi lain default lebih dulu.", "SAMPLING_STANDARD_IS_DEFAULT");
// special-test BR6, AC13: the archive guard of the database names this rule `qc_sampling_standards_special_default_archive`.
const isSpecialDefaultVersion = () =>
    new ConflictError(
        "Versi Default Uji Khusus tidak dapat diarsipkan. Jadikan versi lain Default Uji Khusus lebih dulu.",
        "SAMPLING_STANDARD_IS_SPECIAL_DEFAULT",
    );
// BR20: the first send may have had an effect, so this code is not a post-replay code (flow.md → Post-replay codes).
const replayUnavailable = () =>
    new ConflictError("Hasil kiriman sebelumnya tidak tersedia. Muat ulang halaman untuk melihat data terbaru.", "IDEMPOTENCY_REPLAY_UNAVAILABLE");
const legacyShape = () => new ValidationError("Format permintaan lama tidak didukung. Muat ulang halaman.");
const notIsoRanges = () =>
    new ValidationError("Rentang lot harus 15 rentang ISO 2859-1. Isi ulang matriks dari tabel ISO.", [
        { path: ["ranges"], message: "Rentang lot harus 15 rentang ISO 2859-1. Isi ulang matriks dari tabel ISO." },
    ]);
const LEGACY_CELLS_MESSAGE = "Draf lama hanya memakai sel ISO dari Nilai AQL tanpa koreksi. Isi ulang matriks dari tabel ISO. Untuk mengoreksi sel, buat versi baru.";
const notIsoCells = () => new ValidationError(LEGACY_CELLS_MESSAGE, [{ path: ["ranges"], message: LEGACY_CELLS_MESSAGE }]);

// The unique expression index on lower(btrim(name)) (data.md → Column decisions, BR2).
const NAME_INDEX = "qc_sampling_standards_name_key";

/**
 * A refusal of the name index. adapter-pg reports an expression index without a column name, so the quoted index
 * name in the driver message is the carrier, as the CHECK names are for `violatesCheckConstraint`.
 */
const violatesNameIndex = (err: unknown): boolean => {
    if (!isPrismaUniqueError(err)) return false;
    const meta = (err as { meta?: { driverAdapterError?: { cause?: { originalMessage?: unknown } } } }).meta;
    const message = meta?.driverAdapterError?.cause?.originalMessage;
    return typeof message === "string" && message.includes(`"${NAME_INDEX}"`);
};

// ─── Idempotency and events (flow.md → Idempotency, S11, S14) ────────────────
type SamplingStandardOperation =
    | "QC_SAMPLING_STANDARD_CREATE"
    | "QC_SAMPLING_STANDARD_SAVE"
    | "QC_SAMPLING_STANDARD_PUBLISH"
    | "QC_SAMPLING_STANDARD_DELETE"
    | "QC_SAMPLING_STANDARD_SET_DEFAULT"
    | "QC_SAMPLING_STANDARD_SET_SPECIAL_DEFAULT"
    | "QC_SAMPLING_STANDARD_ARCHIVE"
    | "QC_SAMPLING_STANDARD_RESTORE";

/**
 * Scope per operation and actor. The key is turned into lower case once: the lock, the read, the stored row, and
 * the hash use that one form (L469). The hash holds the slug of the path, the body without the key, and the delete query.
 */
const idempotencyOf = (operation: SamplingStandardOperation, actor: QCActor, key: string, request: Parameters<typeof qcRequestHash>[0]): QCIdempotency => ({
    scope: qcScope(operation, actor.id),
    key: key.toLowerCase(),
    hash: qcRequestHash(request),
});

/**
 * Steps 1 to 3 of flow.md → Idempotency: the advisory lock on scope and key, then the replay read. A parallel send of
 * the same key waits on the lock, so its read sees the committed event. The replay runs before every state guard (L232).
 * An event stored before plan 2026-12-09 (`result_version` 1) holds an answer of the old shape: it answers 409
 * IDEMPOTENCY_REPLAY_UNAVAILABLE before the hash check, and nothing is written (BR20).
 */
async function lockKeyAndReplay(tx: QCClient, idempotency: QCIdempotency): Promise<SamplingStandardResult | null> {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`${idempotency.scope}:${idempotency.key}`}::text, 0))`;
    const event = await tx.qCSamplingStandardEvent.findUnique({
        where: { idempotency_scope_idempotency_key: { idempotency_scope: idempotency.scope, idempotency_key: idempotency.key } },
        select: { request_hash: true, result: true, result_version: true },
    });
    if (!event) return null;
    if (event.result_version === 1) throw replayUnavailable();
    if (event.request_hash !== idempotency.hash) throw idempotencyConflict();
    return { ...ResponseQCSamplingStandardSchema.parse(event.result), replayed: true };
}

/**
 * Steps 1 and 2 of flow.md → Locks for every standard write, inside the write transaction `tx` of the caller: the key
 * lock and the replay read, then the table lock in SHARE ROW EXCLUSIVE mode. Two standard writes never interleave; a
 * decision (SHARE) waits for a standard write in progress, and a standard write waits for open decisions. `work` then
 * takes its row locks on `tx` and checks the state. Each caller opens `prisma.$transaction` itself, so every write of
 * `work` runs in a transaction that the caller shows (R003).
 */
async function standardWrite(tx: QCClient, idempotency: QCIdempotency, work: () => Promise<ResponseQCSamplingStandardDTO>): Promise<SamplingStandardResult> {
    const replay = await lockKeyAndReplay(tx, idempotency);
    if (replay) return replay;
    await tx.$executeRaw`LOCK TABLE qc_sampling_standards IN SHARE ROW EXCLUSIVE MODE`;
    return { ...(await work()), replayed: false };
}

/**
 * api.md → Old request shape (BR20): a create or save body from before this change only reads the event of its key.
 * A `result_version` 1 event answers 409 IDEMPOTENCY_REPLAY_UNAVAILABLE; any other case answers 422 VALIDATION_ERROR.
 * An old shape never writes, so it takes no lock.
 */
async function refuseLegacyShape(operation: SamplingStandardOperation, actor: QCActor, key: string): Promise<never> {
    const event = await prisma.qCSamplingStandardEvent.findUnique({
        where: { idempotency_scope_idempotency_key: { idempotency_scope: qcScope(operation, actor.id), idempotency_key: key.toLowerCase() } },
        select: { result_version: true },
    });
    if (event?.result_version === 1) throw replayUnavailable();
    throw legacyShape();
}

// ─── Locks ───────────────────────────────────────────────────────────────────
type LockedStandard = { id: string; slug: string; status: QCSamplingStandardStatus; version: number };
type LockedDraft = LockedStandard & { iso_based: boolean };
type LockedVersion = LockedStandard & { is_default: boolean; is_special_default: boolean };
/** The mark that a move locks with its target: the visual default (BR9) or "Default Uji Khusus" (special-test BR6). */
type VersionMark = "default" | "special_default";

/**
 * Locks the standard row (FOR UPDATE, D14), then checks its state under that lock (D12): no row → 404, a published
 * or archived version → 409 SAMPLING_STANDARD_PUBLISHED (AC12), another row version → 409 STALE_VERSION.
 */
async function lockDraft(tx: QCClient, slug: string, expectedVersion: number): Promise<LockedDraft> {
    const [row] = await tx.$queryRaw<LockedDraft[]>`
        SELECT id, slug, status::text AS status, version, iso_based FROM qc_sampling_standards WHERE slug = ${slug} FOR UPDATE
    `;
    if (!row) throw samplingStandardNotFound();
    if (row.status !== "DRAFT") throw publishedVersion();
    if (row.version !== expectedVersion) throw staleVersion();
    return row;
}

/** The row that holds `mark` now, among the locked rows. */
const holderOf = (rows: readonly LockedVersion[], mark: VersionMark | null): LockedVersion | undefined => {
    if (mark === "default") return rows.find((row) => row.is_default);
    if (mark === "special_default") return rows.find((row) => row.is_special_default);
    return undefined;
};

/** The extra rows that a move locks with its target: the current holder of the mark, or none. Fixed SQL, no input. */
const markCondition = (mark: VersionMark | null): Prisma.Sql => {
    if (mark === "default") return Prisma.sql`OR is_default`;
    if (mark === "special_default") return Prisma.sql`OR is_special_default`;
    return Prisma.empty;
};

/**
 * Step 3 of flow.md → Locks: the target row, and with `mark` the current holder of that mark too, FOR UPDATE in id
 * order. ORDER BY runs before the row locks, so two writers lock the two rows in one order (special-test flow.md →
 * Mark "Default Uji Khusus": both rows locked).
 */
async function lockVersions(tx: QCClient, slug: string, mark: VersionMark | null): Promise<{ target?: LockedVersion; current?: LockedVersion }> {
    const rows = await tx.$queryRaw<LockedVersion[]>`
        SELECT id, slug, status::text AS status, version, is_default, is_special_default FROM qc_sampling_standards
         WHERE slug = ${slug} ${markCondition(mark)} ORDER BY id FOR UPDATE`;
    return { target: rows.find((row) => row.slug === slug), current: holderOf(rows, mark) };
}

/** The checks of a transition under its row lock (D12): no row → 404, another status → `refusal`, another row version → STALE_VERSION. */
function checkTransition(target: LockedVersion | undefined, status: QCSamplingStandardStatus, refusal: () => ConflictError, expectedVersion: number): LockedVersion {
    if (!target) throw samplingStandardNotFound();
    if (target.status !== status) throw refusal();
    if (target.version !== expectedVersion) throw staleVersion();
    return target;
}

// ─── Publish rules (BR5, BR8, api.md → Error cases) ──────────────────────────
// The service checks the stored draft under its row lock and names the first cause. The database guards repeat the
// rules (data.md → Data rules): they are the second line, for a writer that skips the service.

/** The field or the range of a refused publish, and the text that names the cause. */
type PublishCause = { path: Array<string | number>; message: string };
type StoredRange = SamplingStandardRow["ranges"][number];

/** 422 with the cause in the message and in `details`; the page shows it above "Info Umum" (ui.md → States). */
const publishRefused = (cause: PublishCause): ValidationError =>
    new ValidationError(`Standar tidak dapat diterbitkan. ${cause.message}`, [cause], 422, "SAMPLING_STANDARD_INCOMPLETE");

const LOT_NUMBER = new Intl.NumberFormat("id-ID");
const lotsLabel = (from: number, to: number): string =>
    (from === to ? LOT_NUMBER.format(from) : `${LOT_NUMBER.format(from)}–${LOT_NUMBER.format(to)}`);
const rangeLabel = (range: { lot_min: number; lot_max: number | null }): string =>
    (range.lot_max === null ? `${LOT_NUMBER.format(range.lot_min)} dan seterusnya` : lotsLabel(range.lot_min, range.lot_max));

/** Every level has a cell in the range (BR5). The cell CHECK rules already keep 1 ≤ n unit and 0 ≤ Ac < n unit. */
function cellsCause(range: StoredRange, index: number): PublishCause | null {
    const missing = INSPECTION_LEVELS.filter((level) => !range.cells.some((cell) => cell.level === level));
    if (missing.length === 0) return null;
    return { path: ["ranges", index, "cells"], message: `Rentang ${rangeLabel(range)} belum punya sel Level ${missing.join(", ")}. Isi satu sel untuk setiap level.` };
}

/** The range against the next one in lot order: no gap, no overlap, and only the last range has no upper bound (BR5). */
function boundsCause(range: StoredRange, next: StoredRange | undefined, index: number): PublishCause | null {
    if (!next) {
        if (range.lot_max === null) return null;
        return { path: ["ranges", index, "lot_max"], message: `Rentang terakhir ${rangeLabel(range)} harus terbuka. Kosongkan Sampai agar rentang berlaku dan seterusnya.` };
    }
    if (range.lot_max === null) {
        return { path: ["ranges", index, "lot_max"], message: `Hanya rentang terakhir yang boleh tanpa batas atas. Isi Sampai pada rentang ${rangeLabel(range)}.` };
    }
    if (next.lot_min > range.lot_max + 1) {
        const missing = lotsLabel(range.lot_max + 1, next.lot_min - 1);
        return { path: ["ranges", index + 1, "lot_min"], message: `Ada celah antara rentang ${rangeLabel(range)} dan ${rangeLabel(next)}: lot ${missing} tidak masuk rentang mana pun. Sambungkan rentang.` };
    }
    if (next.lot_min <= range.lot_max) {
        return { path: ["ranges", index + 1, "lot_min"], message: `Rentang ${rangeLabel(range)} dan ${rangeLabel(next)} tumpang tindih. Mulai rentang berikutnya dari lot ${LOT_NUMBER.format(range.lot_max + 1)}.` };
    }
    return null;
}

/**
 * BR5 and BR8 on the stored draft, in the order of the page: the name, then the ranges in lot order. The document
 * code and the revision are no longer causes (AC6). An ISO draft needs the 15 ISO ranges (BR4); a legacy draft
 * (iso_based false, BR19) keeps the old range policy.
 */
function incompleteCause(standard: SamplingStandardRow): PublishCause | null {
    // A value of white space only is blank, as for the CHECK rule `~ '[^[:space:]]'` (data.md → Column decisions).
    if (standard.name.trim() === "") return { path: ["name"], message: "Nama masih kosong. Isi Nama." };
    const { ranges } = standard;
    if (ranges.length === 0) return { path: ["ranges"], message: "Belum ada rentang lot. Tambah minimal 1 rentang." };
    if (ranges.length > QC_SAMPLING_MAX_RANGES) {
        return { path: ["ranges"], message: `Rentang lot ada ${ranges.length}, paling banyak ${QC_SAMPLING_MAX_RANGES}. Gabungkan rentang.` };
    }
    if (standard.iso_based && !isSamplingIsoRanges(ranges)) {
        return { path: ["ranges"], message: "Rentang lot harus 15 rentang ISO 2859-1. Isi ulang matriks dari tabel ISO." };
    }
    for (const [index, range] of ranges.entries()) {
        const cause = cellsCause(range, index) ?? boundsCause(range, ranges[index + 1], index);
        if (cause) return cause;
    }
    return null;
}

// The two database rules of a publish (data.md → Names of the CHECK rules, Guard functions).
const PUBLISH_RANGES_RULE = "qc_sampling_standards_publish_ranges";
const PUBLISHED_FIELDS_RULE = "qc_sampling_standards_published_fields_check";

/**
 * A refusal of a named CHECK constraint. adapter-pg drops the constraint field, and a CHECK message does not start
 * with the rule name as a guard message does (`isPrismaCheckViolationOn`): the quoted name in the message is the carrier.
 */
const violatesCheckConstraint = (err: unknown, constraint: string): boolean =>
    err instanceof Error && err.message.includes(`violates check constraint "${constraint}"`);

/** A refusal of a publish guard as the 422 of the service rule that it repeats; null for any other error. */
function publishGuardRefusal(err: unknown): ValidationError | null {
    if (isPrismaCheckViolationOn(err, PUBLISH_RANGES_RULE)) {
        return publishRefused({
            path: ["ranges"],
            message: "Rentang lot harus 15 rentang ISO 2859-1 (versi lama: bersambung, hanya rentang terakhir terbuka), dan setiap rentang punya 7 sel.",
        });
    }
    if (violatesCheckConstraint(err, PUBLISHED_FIELDS_RULE)) {
        return publishRefused({ path: [], message: "Nomor versi atau data terbit masih kosong." });
    }
    return null;
}

// ─── Read ────────────────────────────────────────────────────────────────────
/** Marks the read transaction read-only; the snapshot starts at the first read after it (backend-database, L389). */
const beginRead = async (tx: QCClient): Promise<void> => {
    await tx.$executeRaw`SET TRANSACTION READ ONLY`;
};

/**
 * The filter of the list: the status, and a part of the name with case ignored (N5). `escapeLike` makes `%` and `_`
 * of the search term literal.
 */
const listWhere = (status: QCSamplingStandardStatus | undefined, search: string | null): Prisma.Sql => {
    const conditions: Prisma.Sql[] = [];
    if (status) conditions.push(Prisma.sql`status = ${status}::"QCSamplingStandardStatus"`);
    if (search !== null) conditions.push(Prisma.sql`name ILIKE ${`%${escapeLike(search)}%`} ESCAPE '\\'`);
    return conditions.length === 0 ? Prisma.empty : Prisma.sql`WHERE ${Prisma.join(conditions, " AND ")}`;
};

/**
 * Fixed order (api.md → List query, D10): with a search, the exact name first (case and outer spaces ignored, as the
 * name index), so every version is reachable inside the list window; then the draft, the default, the published
 * versions by number newest first, and the archived ones. The enum order is DRAFT, PUBLISHED, ARCHIVED; id is the last tie-break.
 */
const listOrder = (search: string | null): Prisma.Sql => Prisma.sql`ORDER BY ${
    search === null ? Prisma.empty : Prisma.sql`(lower(btrim(name)) = lower(${search})) DESC,`
} status, is_default DESC, version_number DESC NULLS FIRST, id`;

export const list = async (query: QueryQCSamplingStandardDTO): Promise<PaginatedResponse<ResponseQCSamplingStandardListItemDTO, QueryQCSamplingStandardDTO>> => {
    const { skip, take } = GetPagination(query.page, query.take);
    const search = query.search?.trim() || null;
    const where = listWhere(query.status, search);
    // Three reads for any page size, in sequence on one snapshot: the ids of the page, its rows, and the count (D09).
    // The default mark is a column of the row (BR9), so no read selects a version by date.
    return prisma.$transaction(async (tx) => {
        await beginRead(tx);
        const page = await tx.$queryRaw<Array<{ id: string }>>`
            SELECT id FROM qc_sampling_standards ${where} ${listOrder(search)} OFFSET ${skip} LIMIT ${take}`;
        const rows = await tx.qCSamplingStandard.findMany({ where: { id: { in: page.map((row) => row.id) } } });
        const [{ total }] = await tx.$queryRaw<[{ total: number }]>`SELECT count(*)::int AS total FROM qc_sampling_standards ${where}`;
        const byId = new Map(rows.map((row) => [row.id, row]));
        const items = page.flatMap(({ id }) => {
            const row = byId.get(id);
            return row ? [toListItem(row)] : [];
        });
        return { items, total, page: query.page, take, query };
    }, READ_TX_OPTIONS);
};

/** One version with its matrix; a draft is readable too (BR14). Throws 404 SAMPLING_STANDARD_NOT_FOUND. */
export const detail = async (slug: string): Promise<ResponseQCSamplingStandardDTO> =>
    // The version with its matrix on one snapshot; the default mark is a column of the row (BR9, BR11).
    // special_default_slug comes from the same statement (special-test api.md): it reads this version and the marked one,
    // so the read stays one statement per table (D09) and still selects no version by date (BR11). The cost is the
    // matrix of at most one more version.
    prisma.$transaction(async (tx) => {
        await beginRead(tx);
        const rows = await tx.qCSamplingStandard.findMany({ where: { OR: [{ slug }, { is_special_default: true }] }, include: samplingStandardInclude });
        const row = rows.find((candidate) => candidate.slug === slug);
        if (!row) throw samplingStandardNotFound();
        return { ...toDetail(row), special_default_slug: rows.find((candidate) => candidate.is_special_default)?.slug ?? null };
    }, READ_TX_OPTIONS);

/** The ISO matrix of one AQL value for the edit form (BR4, BR6). Pure: no version is read. */
export const isoMatrix = (query: QueryQCSamplingStandardIsoMatrixDTO): ResponseQCSamplingIsoMatrixDTO => ({
    aql: query.aql,
    ranges: samplingIsoMatrix(query.aql).map((range) => ({
        lot_min: range.lot_min,
        lot_max: range.lot_max,
        cells: range.cells.map((cell) => ({ level: cell.level, sample_size: cell.sample_size, ac: cell.ac, re: cell.ac + 1 })),
    })),
});

// ─── Draft writes ────────────────────────────────────────────────────────────
/**
 * "Buat Versi Baru" (BR1, BR4, AC1): a draft with the name, the AQL value, and the level of the request, the ISO matrix
 * of that AQL value, empty document fields, and today in Asia/Jakarta as its effective date. No version is copied.
 * Throws 409 SAMPLING_STANDARD_DRAFT_EXISTS, 409 SAMPLING_STANDARD_NAME_TAKEN, and 409 IDEMPOTENCY_CONFLICT.
 */
export const create = async (data: RequestQCSamplingStandardCreateDTO, actor: QCActor): Promise<SamplingStandardResult> => {
    const { idempotency_key: key, ...body } = data;
    const idempotency = idempotencyOf("QC_SAMPLING_STANDARD_CREATE", actor, key, body);
    try {
        return await prisma.$transaction((tx) => standardWrite(tx, idempotency, async () => {
            const created = await tx.qCSamplingStandard.create({
                data: {
                    slug: `qcs-${crypto.randomUUID()}`,
                    name: data.name,
                    aql: data.aql,
                    default_level: data.default_level,
                    // The document code, the revision, the basis, and the notes take their empty column defaults (AC6).
                    full_inspection_limit: SAMPLING_TEMPLATE.full_inspection_limit,
                    effective_from: businessDateValue(jakartaToday()),
                    created_by: actor.email,
                },
                select: { id: true, slug: true },
            });
            await insertSamplingMatrix(tx, created.id, samplingIsoMatrix(data.aql));
            const draft = await loadAnswer(tx, created.id);
            await writeEvent(tx, { event_type: "CREATED", standard: created, actor, idempotency, after: draft, result: draft });
            return draft;
        }), TX_OPTIONS);
    } catch (err) {
        // BR3, E03: the one-draft index decides; BR2: the name index decides. No read checks either first.
        if (isPrismaUniqueErrorOn(err, "status")) throw draftExists();
        if (violatesNameIndex(err)) throw nameTaken();
        throw err;
    }
};

/** The old "Buat Versi Baru" body (only the key): never writes (BR20). Throws 409 IDEMPOTENCY_REPLAY_UNAVAILABLE or 422. */
export const createLegacy = (data: RequestQCSamplingStandardCreateLegacyDTO, actor: QCActor): Promise<never> =>
    refuseLegacyShape("QC_SAMPLING_STANDARD_CREATE", actor, data.idempotency_key);

/**
 * "Simpan" (BR4, BR19): replaces the whole draft, its name, ranges, and cells included, and raises `version` by 1.
 * The ranges are the 15 ISO ranges, also for a legacy draft, which keeps iso_based false and takes only the exact ISO
 * cells of the saved AQL value (AC30). Throws 404
 * SAMPLING_STANDARD_NOT_FOUND, 409 SAMPLING_STANDARD_PUBLISHED, 409 STALE_VERSION, 409 SAMPLING_STANDARD_NAME_TAKEN,
 * 409 IDEMPOTENCY_CONFLICT, and 422 VALIDATION_ERROR.
 */
export const save = async (slug: string, data: RequestQCSamplingStandardSaveDTO, actor: QCActor): Promise<SamplingStandardResult> => {
    const { idempotency_key: key, ...body } = data;
    const idempotency = idempotencyOf("QC_SAMPLING_STANDARD_SAVE", actor, key, { slug, ...body });
    try {
        return await prisma.$transaction((tx) => standardWrite(tx, idempotency, async () => {
            const locked = await lockDraft(tx, slug, data.expected_version);
            // A draft rule (flow.md → Status lifecycle): a published or archived version answers its 409 first (AC12).
            if (!isSamplingIsoRanges(data.ranges)) throw notIsoRanges();
            // BR19, AC30: a legacy draft has no "Dikoreksi" mark, so it takes only the ISO cells of the saved AQL value.
            // The 15 ISO ranges are no proof of a refill. An ISO draft keeps its corrections: the detail marks them.
            if (!locked.iso_based && !isSamplingIsoCells(data.ranges, data.aql)) throw notIsoCells();
            // before_state is read under the row lock, before any row changes (data.md → Data rules).
            const before = await loadAnswer(tx, locked.id);
            await tx.qCSamplingStandard.update({
                where: { id: locked.id },
                data: {
                    name: data.name,
                    document_code: data.document_code,
                    revision: data.revision,
                    basis: data.basis,
                    aql: data.aql,
                    default_level: data.default_level,
                    full_inspection_limit: data.full_inspection_limit,
                    // The save body has no effective date: the draft keeps its creation date (api.md → Contract changes).
                    notes: data.notes,
                    version: { increment: 1 },
                },
            });
            // The cells go with the cascade of their ranges.
            await tx.qCSamplingRange.deleteMany({ where: { standard_id: locked.id } });
            await insertSamplingMatrix(tx, locked.id, data.ranges);
            const after = await loadAnswer(tx, locked.id);
            await writeEvent(tx, { event_type: "UPDATED", standard: locked, actor, idempotency, before, after, result: after });
            return after;
        }), TX_OPTIONS);
    } catch (err) {
        if (violatesNameIndex(err)) throw nameTaken();
        throw err;
    }
};

/**
 * The old "Simpan" body (with effective_from, without name): never writes (BR20). The slug is not part of the key
 * scope. Throws 409 IDEMPOTENCY_REPLAY_UNAVAILABLE or 422 VALIDATION_ERROR.
 */
export const saveLegacy = (_slug: string, data: RequestQCSamplingStandardSaveLegacyDTO, actor: QCActor): Promise<never> =>
    refuseLegacyShape("QC_SAMPLING_STANDARD_SAVE", actor, data.idempotency_key);

/**
 * "Terbitkan" (BR2, BR5, BR6, BR8, BR9): the stored draft becomes the next version, with `version_number` = highest + 1,
 * and takes the default mark when no default exists (AC8). No date rule: the draft keeps its creation date. Order
 * (flow.md → Locks): the key lock and the replay read, the table lock, the row lock and its state checks, then under
 * that lock before_state and BR5; then the update, which the publish guard checks again, and the event. Throws 404
 * SAMPLING_STANDARD_NOT_FOUND, 409 SAMPLING_STANDARD_PUBLISHED, 409 STALE_VERSION, 409 IDEMPOTENCY_CONFLICT, and 422
 * SAMPLING_STANDARD_INCOMPLETE.
 */
export const publish = async (slug: string, data: RequestQCSamplingStandardPublishDTO, actor: QCActor): Promise<SamplingStandardResult> => {
    const { idempotency_key: key, ...body } = data;
    const idempotency = idempotencyOf("QC_SAMPLING_STANDARD_PUBLISH", actor, key, { slug, ...body });
    try {
        return await prisma.$transaction((tx) => standardWrite(tx, idempotency, async () => {
            const locked = await lockDraft(tx, slug, data.expected_version);
            // A matrix write needs this row lock (data.md → Lock protocol), so before_state and the rules read the
            // matrix that the update publishes.
            const draft = await loadStandard(tx, locked.id);
            const before = await toAnswer(tx, draft);
            const cause = incompleteCause(draft);
            if (cause) throw publishRefused(cause);
            // The table lock keeps every other standard write out, so the highest number and the default are stable.
            const { _max } = await tx.qCSamplingStandard.aggregate({ _max: { version_number: true } });
            const defaults = await tx.qCSamplingStandard.count({ where: { is_default: true } });
            await tx.qCSamplingStandard.update({
                where: { id: locked.id },
                data: {
                    status: "PUBLISHED",
                    is_default: defaults === 0,
                    version_number: (_max.version_number ?? 0) + 1,
                    published_by: actor.email,
                    published_at: new Date(),
                    version: { increment: 1 },
                },
            });
            const after = await loadAnswer(tx, locked.id);
            await writeEvent(tx, { event_type: "PUBLISHED", standard: locked, actor, idempotency, before, after, result: after });
            return after;
        }), TX_OPTIONS);
    } catch (err) {
        throw publishGuardRefusal(err) ?? err;
    }
};

/**
 * "Hapus Draft" (BR4, D11): a hard delete of the draft; its ranges and cells go with the cascade. The answer is the
 * deleted draft. Throws 404 SAMPLING_STANDARD_NOT_FOUND, 409 SAMPLING_STANDARD_PUBLISHED, 409 STALE_VERSION, and
 * 409 IDEMPOTENCY_CONFLICT.
 */
export const remove = async (slug: string, query: QueryQCSamplingStandardDeleteDTO, actor: QCActor): Promise<SamplingStandardResult> => {
    const idempotency = idempotencyOf("QC_SAMPLING_STANDARD_DELETE", actor, query.idempotency_key, { slug, expected_version: query.expected_version });
    return prisma.$transaction((tx) => standardWrite(tx, idempotency, async () => {
        const locked = await lockDraft(tx, slug, query.expected_version);
        const before = await loadAnswer(tx, locked.id);
        await tx.qCSamplingStandard.delete({ where: { id: locked.id } });
        await writeEvent(tx, { event_type: "DELETED", standard: locked, actor, idempotency, before, result: before });
        return before;
    }), TX_OPTIONS);
};

// ─── Status and default transitions (flow.md → Status lifecycle) ─────────────
type TransitionInput =
    | RequestQCSamplingStandardSetDefaultDTO
    | RequestQCSamplingStandardSetSpecialDefaultDTO
    | RequestQCSamplingStandardArchiveDTO
    | RequestQCSamplingStandardRestoreDTO;

/** The hash of a transition holds the slug of the path and the row version (S11). */
const transitionIdempotency = (operation: SamplingStandardOperation, actor: QCActor, slug: string, data: TransitionInput): QCIdempotency =>
    idempotencyOf(operation, actor, data.idempotency_key, { slug, expected_version: data.expected_version });

/**
 * "Jadikan Default" (BR9, AC9): the mark moves from the current default to this PUBLISHED version in one transaction;
 * each changed row raises `version` by 1. The default itself keeps its row and stores the event. The event names the
 * old default in before_state. Throws 404 SAMPLING_STANDARD_NOT_FOUND, 409 SAMPLING_STANDARD_NOT_PUBLISHED, 409
 * STALE_VERSION, and 409 IDEMPOTENCY_CONFLICT.
 */
export const setDefault = async (slug: string, data: RequestQCSamplingStandardSetDefaultDTO, actor: QCActor): Promise<SamplingStandardResult> => {
    const idempotency = transitionIdempotency("QC_SAMPLING_STANDARD_SET_DEFAULT", actor, slug, data);
    return prisma.$transaction((tx) => standardWrite(tx, idempotency, async () => {
        const { target, current } = await lockVersions(tx, slug, "default");
        const locked = checkTransition(target, "PUBLISHED", samplingStandardNotPublished, data.expected_version);
        const before = await loadAnswer(tx, locked.id);
        if (current?.id !== locked.id) {
            // The partial unique index allows one default at a time, so the old mark goes first (D13).
            if (current) await tx.qCSamplingStandard.update({ where: { id: current.id }, data: { is_default: false, version: { increment: 1 } } });
            await tx.qCSamplingStandard.update({ where: { id: locked.id }, data: { is_default: true, version: { increment: 1 } } });
        }
        const after = await loadAnswer(tx, locked.id);
        await writeEvent(tx, {
            event_type: "DEFAULT_SET",
            standard: locked,
            actor,
            idempotency,
            before,
            after,
            result: after,
            previous_default_slug: current?.slug ?? null,
        });
        return after;
    }), TX_OPTIONS);
};

/**
 * "Jadikan Default Uji Khusus" (special-test BR6, AC11, AC14): the mark moves from the marked version, when one holds it,
 * to this PUBLISHED version in one transaction; each changed row raises `version` by 1. The mark has no clear action.
 * The marked version itself keeps its row and stores the event. The event names the old marked version in before_state.
 * Throws 404 SAMPLING_STANDARD_NOT_FOUND, 409 SAMPLING_STANDARD_NOT_PUBLISHED, 409 STALE_VERSION, and 409
 * IDEMPOTENCY_CONFLICT.
 */
export const setSpecialDefault = async (slug: string, data: RequestQCSamplingStandardSetSpecialDefaultDTO, actor: QCActor): Promise<SamplingStandardResult> => {
    const idempotency = transitionIdempotency("QC_SAMPLING_STANDARD_SET_SPECIAL_DEFAULT", actor, slug, data);
    return prisma.$transaction((tx) => standardWrite(tx, idempotency, async () => {
        const { target, current } = await lockVersions(tx, slug, "special_default");
        const locked = checkTransition(target, "PUBLISHED", samplingStandardNotPublished, data.expected_version);
        const before = await loadAnswer(tx, locked.id);
        if (current?.id !== locked.id) {
            // The partial unique index allows one mark at a time, so the old mark goes first (D13, flow.md: clears A first).
            if (current) await tx.qCSamplingStandard.update({ where: { id: current.id }, data: { is_special_default: false, version: { increment: 1 } } });
            await tx.qCSamplingStandard.update({ where: { id: locked.id }, data: { is_special_default: true, version: { increment: 1 } } });
        }
        const after = await loadAnswer(tx, locked.id);
        await writeEvent(tx, {
            event_type: "SPECIAL_DEFAULT_SET",
            standard: locked,
            actor,
            idempotency,
            before,
            after,
            result: after,
            previous_special_default_slug: current?.slug ?? null,
        });
        return after;
    }), TX_OPTIONS);
};

/**
 * "Arsipkan" (BR10, AC10): PUBLISHED → ARCHIVED; never the default (AB7) and never the version with the mark "Default Uji
 * Khusus" (special-test BR6, AC13). Throws 404 SAMPLING_STANDARD_NOT_FOUND, 409 SAMPLING_STANDARD_NOT_PUBLISHED, 409
 * STALE_VERSION, 409 SAMPLING_STANDARD_IS_DEFAULT, 409 SAMPLING_STANDARD_IS_SPECIAL_DEFAULT, and 409 IDEMPOTENCY_CONFLICT.
 * A version with both marks answers SAMPLING_STANDARD_IS_DEFAULT, the older code of the visual mark (review be r1 B4).
 */
export const archive = async (slug: string, data: RequestQCSamplingStandardArchiveDTO, actor: QCActor): Promise<SamplingStandardResult> => {
    const idempotency = transitionIdempotency("QC_SAMPLING_STANDARD_ARCHIVE", actor, slug, data);
    return prisma.$transaction((tx) => standardWrite(tx, idempotency, async () => {
        const { target } = await lockVersions(tx, slug, null);
        const locked = checkTransition(target, "PUBLISHED", samplingStandardNotPublished, data.expected_version);
        if (locked.is_default) throw isDefaultVersion();
        if (locked.is_special_default) throw isSpecialDefaultVersion();
        const before = await loadAnswer(tx, locked.id);
        await tx.qCSamplingStandard.update({ where: { id: locked.id }, data: { status: "ARCHIVED", version: { increment: 1 } } });
        const after = await loadAnswer(tx, locked.id);
        await writeEvent(tx, { event_type: "ARCHIVED", standard: locked, actor, idempotency, before, after, result: after });
        return after;
    }), TX_OPTIONS);
};

/**
 * "Pulihkan" (BR10, AC11): ARCHIVED → PUBLISHED, without the default mark. Throws 404 SAMPLING_STANDARD_NOT_FOUND, 409
 * SAMPLING_STANDARD_NOT_ARCHIVED, 409 STALE_VERSION, and 409 IDEMPOTENCY_CONFLICT.
 */
export const restore = async (slug: string, data: RequestQCSamplingStandardRestoreDTO, actor: QCActor): Promise<SamplingStandardResult> => {
    const idempotency = transitionIdempotency("QC_SAMPLING_STANDARD_RESTORE", actor, slug, data);
    return prisma.$transaction((tx) => standardWrite(tx, idempotency, async () => {
        const { target } = await lockVersions(tx, slug, null);
        const locked = checkTransition(target, "ARCHIVED", notArchived, data.expected_version);
        const before = await loadAnswer(tx, locked.id);
        await tx.qCSamplingStandard.update({ where: { id: locked.id }, data: { status: "PUBLISHED", version: { increment: 1 } } });
        const after = await loadAnswer(tx, locked.id);
        await writeEvent(tx, { event_type: "RESTORED", standard: locked, actor, idempotency, before, after, result: after });
        return after;
    }), TX_OPTIONS);
};
