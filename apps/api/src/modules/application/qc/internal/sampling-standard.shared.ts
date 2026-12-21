import type { Prisma, QCFullInspectionReason, QCInspectionLevel, QCSamplingStandardEventType } from "@prisma/client";
import type { QCSamplingPlanStoredDTO } from "@erp/shared/qc/incoming/incoming.schema";
import {
    QC_SAMPLING_AQL_VALUES,
    QCSamplingAqlSchema,
    type QCSamplingAqlDTO,
    type ResponseQCSamplingStandardDTO,
    type ResponseQCSamplingStandardListItemDTO,
} from "@erp/shared/qc/sampling-standard/sampling-standard.schema";
import { ConflictError, NotFoundError } from "../../../../lib/errors.js";
import type { SamplingPlanStandard } from "./sampling-plan.calc.utils.js";
import { dateOnly, toQcResultJson, type QCActor, type QCClient, type QCIdempotency } from "./qc.shared.js";
import { samplingIsoMatrix, type SamplingIsoCell } from "./sampling-iso.shared.js";

// The default version and a chosen PUBLISHED version of the sampling standard (sampling-standard-simplify BR11, BR12).
// The sampling standard service and the Incoming service both read them, so they live in the shared folder of the qc
// feature (A02). No reader selects a version by date: the effective date is history only (BR11). The matrix insert
// and the business date value are here too: the service and the seed step both write a version (A02, AGENTS.md →
// Coding guidelines 3).

// A domain 404 code apart from the generic NOT_FOUND of a path without a route, so a resend can trust it (flow.md).
export const samplingStandardNotFound = () => new NotFoundError("Standar sampling tidak ditemukan", "SAMPLING_STANDARD_NOT_FOUND");
export const samplingStandardNotPublished = () => new ConflictError("Versi standar sampling tidak berstatus terbit", "SAMPLING_STANDARD_NOT_PUBLISHED");

/** The ranges in lot order and the cells in level order: one statement for each of the three tables (D09). */
export const samplingStandardInclude = {
    ranges: { orderBy: { lot_min: "asc" }, include: { cells: { orderBy: { level: "asc" } } } },
} satisfies Prisma.QCSamplingStandardInclude;
export type SamplingStandardRow = Prisma.QCSamplingStandardGetPayload<{ include: typeof samplingStandardInclude }>;

/** A business date (YYYY-MM-DD) as the value of a DATE column: midnight UTC of that date, so the column holds that date. */
export const businessDateValue = (value: string): Date => new Date(`${value}T00:00:00.000Z`);

/** The matrix of a version: the ranges, each with its cells (a request, a stored version, or the template). */
export type SamplingMatrixInput = ReadonlyArray<{
    lot_min: number;
    lot_max: number | null;
    cells: ReadonlyArray<{ level: QCInspectionLevel; sample_size: number; ac: number }>;
}>;

/**
 * Inserts the matrix of a version: the ranges, then their cells (data.md → Lock protocol), two statements for the
 * whole matrix (D09). The caller runs it in its write transaction, under the lock of the standard row or of the table.
 */
export async function insertSamplingMatrix(client: QCClient, standardId: string, ranges: SamplingMatrixInput): Promise<void> {
    const rows = ranges.map((range) => ({ id: crypto.randomUUID(), range }));
    await client.qCSamplingRange.createMany({
        data: rows.map(({ id, range }) => ({ id, standard_id: standardId, lot_min: range.lot_min, lot_max: range.lot_max })),
    });
    await client.qCSamplingCell.createMany({
        data: rows.flatMap(({ id, range }) => range.cells.map((cell) => ({ range_id: id, level: cell.level, sample_size: cell.sample_size, ac: cell.ac }))),
    });
}

/**
 * The default version with its matrix (BR9, BR11): one statement for each of the three tables (D09). Null when no
 * version is the default, which happens only while no version is PUBLISHED: the partial unique index
 * `qc_sampling_standards_one_default_key` allows one default, the CHECK `qc_sampling_standards_default_published_check`
 * keeps it PUBLISHED, and the deferred rule `qc_sampling_standards_default_exists` keeps one while a version is published.
 */
export async function readDefaultSamplingStandard(client: QCClient): Promise<SamplingStandardRow | null> {
    return client.qCSamplingStandard.findFirst({ where: { is_default: true }, include: samplingStandardInclude });
}

/**
 * The slug of the version with the mark "Default Uji Khusus", or null when no version holds it (special-test BR6, BR7).
 * The partial unique index `qc_sampling_standards_one_special_default_key` allows one mark, and the CHECK
 * `qc_sampling_standards_special_default_published_check` keeps it PUBLISHED. Unlike the visual default, no rule keeps
 * a mark while a version is published (ASSUMPTION A1).
 */
export async function readSpecialDefaultSlug(client: QCClient): Promise<string | null> {
    const row = await client.qCSamplingStandard.findFirst({ where: { is_special_default: true }, select: { slug: true } });
    return row?.slug ?? null;
}

/**
 * The PUBLISHED version of `slug` with its matrix, for a plan of a chosen version (BR12). Throws 404
 * SAMPLING_STANDARD_NOT_FOUND for an unknown slug and 409 SAMPLING_STANDARD_NOT_PUBLISHED for the draft or an
 * archived version (api.md → Error cases).
 */
export async function readPublishedSamplingStandard(client: QCClient, slug: string): Promise<SamplingStandardRow> {
    const row = await client.qCSamplingStandard.findUnique({ where: { slug }, include: samplingStandardInclude });
    if (!row) throw samplingStandardNotFound();
    if (row.status !== "PUBLISHED") throw samplingStandardNotPublished();
    return row;
}

/** A published version always has its number (CHECK of qc_sampling_standards); only a draft has none, and it never gives a plan. */
const publishedNumber = (slug: string, versionNumber: number | null): number => {
    if (versionNumber === null) throw new Error(`the sampling standard ${slug} has no version number: a draft holds no plan`);
    return versionNumber;
};

/** The calculation input of a version read with `samplingStandardInclude` (sampling-plan.calc.utils.ts). */
export const toSamplingPlanStandard = (row: SamplingStandardRow): SamplingPlanStandard => ({
    slug: row.slug,
    version_number: publishedNumber(row.slug, row.version_number),
    document_code: row.document_code,
    revision: row.revision,
    name: row.name,
    is_default: row.is_default,
    default_level: row.default_level,
    full_inspection_limit: row.full_inspection_limit,
    ranges: row.ranges.map((range) => ({
        lot_min: range.lot_min,
        lot_max: range.lot_max,
        cells: range.cells.map((cell) => ({ level: cell.level, sample_size: cell.sample_size, ac: cell.ac })),
    })),
});

type StoredPlanRow = {
    decision_id: string;
    level: QCInspectionLevel;
    lot_min: number;
    lot_max: number | null;
    lot_qty: Prisma.Decimal;
    cell_sample_size: number;
    cell_ac: number;
    sample_size: number;
    ac: number;
    full_inspection_reason: QCFullInspectionReason | null;
    was_default: boolean | null;
    chosen_reason: string | null;
    standard_slug: string;
    version_number: number | null;
    document_code: string;
    revision: string;
    standard_name: string;
};

/**
 * The wire form of a stored plan (api.md → state table row 1): never provisional, and without `plan_key` (BR12). It
 * names its version, and keeps whether that version was the default at the decision and the reason of a chosen version
 * (sampling-standard-simplify BR13). Both read empty on a plan stored before that change, so it shows no default mark.
 */
const toStoredPlan = (row: StoredPlanRow): QCSamplingPlanStoredDTO => ({
    state: "APPLICABLE",
    standard: {
        slug: row.standard_slug,
        version_number: publishedNumber(row.standard_slug, row.version_number),
        document_code: row.document_code,
        revision: row.revision,
        name: row.standard_name,
    },
    level: row.level,
    lot_min: row.lot_min,
    lot_max: row.lot_max,
    // The CHECK keeps lot_qty whole and at most 999,999,999,999, below 2^53 (data.md → Models).
    lot_qty: row.lot_qty.toNumber(),
    is_provisional: false,
    cell_sample_size: row.cell_sample_size,
    cell_ac: row.cell_ac,
    sample_size: row.sample_size,
    ac: row.ac,
    re: row.ac + 1,
    full_inspection: row.full_inspection_reason,
    was_default: row.was_default,
    chosen_reason: row.chosen_reason,
});

/**
 * The stored plans of the given decisions, by decision id. One statement for all decisions, with the labels of their
 * versions joined (flow.md → Main flow — plan of a lot, D09): the read of the default version stays the one read of
 * `qc_sampling_standards` in a request (plan T14.11, T15.17). A decision without a plan has no entry (BR13).
 */
export async function readStoredSamplingPlans(client: QCClient, decisionIds: readonly string[]): Promise<Map<string, QCSamplingPlanStoredDTO>> {
    if (decisionIds.length === 0) return new Map();
    const rows = await client.$queryRaw<StoredPlanRow[]>`
        SELECT p.decision_id::text AS decision_id, p.level::text AS level, p.lot_min, p.lot_max, p.lot_qty,
               p.cell_sample_size, p.cell_ac, p.sample_size, p.ac, p.full_inspection_reason::text AS full_inspection_reason,
               p.was_default, p.chosen_reason,
               s.slug AS standard_slug, s.version_number, s.document_code, s.revision, s.name AS standard_name
        FROM qc_decision_sampling_plans p
        JOIN qc_sampling_standards s ON s.id = p.standard_id
        WHERE p.decision_id = ANY(${[...decisionIds]}::uuid[])
    `;
    return new Map(rows.map((row) => [row.decision_id, toStoredPlan(row)]));
}

// ─── Version response and event row (api.md → Version response, S11, S14) ────
// The service and the seed step both answer a version and write its event row (A02, AGENTS.md → Coding guidelines 3).

type StandardHeader = Omit<SamplingStandardRow, "ranges">;

/**
 * The version fields of a list row and of the detail (api.md → Version response). The default mark is the stored
 * `is_default` of the row (BR9); no read selects a version by its effective date (BR11). The mark "Default Uji Khusus"
 * is the stored `is_special_default` (special-test BR6).
 */
export const toListItem = (row: StandardHeader): ResponseQCSamplingStandardListItemDTO => ({
    slug: row.slug,
    name: row.name,
    status: row.status,
    is_default: row.is_default,
    is_special_default: row.is_special_default,
    iso_based: row.iso_based,
    version_number: row.version_number,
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

// ─── ISO comparison (BR4, BR5, BR19) ─────────────────────────────────────────

/** The 15 lot ranges of ISO 2859-1 Table I. Table I does not depend on the AQL value, so any of the six gives them. */
export const SAMPLING_ISO_BOUNDS: ReadonlyArray<Readonly<{ lot_min: number; lot_max: number | null }>> = samplingIsoMatrix(QC_SAMPLING_AQL_VALUES[0])
    .map((range) => ({ lot_min: range.lot_min, lot_max: range.lot_max }));

/** True when `ranges`, in any order, are the 15 ISO ranges bound for bound: the matrix of every new version (BR4). */
export const isSamplingIsoRanges = (ranges: ReadonlyArray<{ lot_min: number; lot_max: number | null }>): boolean => {
    if (ranges.length !== SAMPLING_ISO_BOUNDS.length) return false;
    const sorted = [...ranges].sort((left, right) => left.lot_min - right.lot_min);
    return sorted.every((range, index) => range.lot_min === SAMPLING_ISO_BOUNDS[index]?.lot_min && range.lot_max === SAMPLING_ISO_BOUNDS[index]?.lot_max);
};

const isoCellKey = (lotMin: number, lotMax: number | null, level: string): string => `${lotMin}:${lotMax ?? ""}:${level}`;

/** The ISO cells of one AQL value by range and level. */
const isoCellMap = (aql: QCSamplingAqlDTO): Map<string, SamplingIsoCell> =>
    new Map(samplingIsoMatrix(aql).flatMap((range) => range.cells.map((cell) => [isoCellKey(range.lot_min, range.lot_max, cell.level), cell] as const)));

/**
 * The ISO cells of a version by range and level, or null for a legacy version (iso_based false, BR19). The check
 * qc_sampling_standards_iso_check keeps the AQL value of an ISO version one of the six (BR3).
 */
const isoCellsOf = (row: Pick<SamplingStandardRow, "iso_based" | "aql">): Map<string, SamplingIsoCell> | null => {
    if (!row.iso_based) return null;
    const aql = QCSamplingAqlSchema.safeParse(row.aql.toNumber());
    if (!aql.success) return null;
    return isoCellMap(aql.data);
};

/**
 * True when `ranges`, in any order, hold exactly the ISO cells of `aql`: one cell for each ISO range and level, with
 * the ISO n unit and Ac. A legacy draft has no "Dikoreksi" mark, so its save takes only these cells (BR19, AC30).
 */
export const isSamplingIsoCells = (ranges: SamplingMatrixInput, aql: QCSamplingAqlDTO): boolean => {
    const iso = isoCellMap(aql);
    const sent = ranges.flatMap((range) => range.cells.map((cell) => ({ key: isoCellKey(range.lot_min, range.lot_max, cell.level), cell })));
    if (sent.length !== iso.size || new Set(sent.map(({ key }) => key)).size !== iso.size) return false;
    return sent.every(({ key, cell }) => {
        const target = iso.get(key);
        return target !== undefined && target.sample_size === cell.sample_size && target.ac === cell.ac;
    });
};

/**
 * The detail adds the matrix; each cell carries Re = Ac + 1 (BR1) and its ISO comparison (BR5, api.md → Version
 * response): n unit and Ac of the ISO cell of the version's AQL value, and "Dikoreksi" when either differs. A legacy
 * version (BR19) and a cell outside the ISO ranges have the three fields empty.
 */
export const toDetail = (row: SamplingStandardRow): ResponseQCSamplingStandardDTO => {
    const isoCells = isoCellsOf(row);
    return {
        ...toListItem(row),
        ranges: row.ranges.map((range) => ({
            lot_min: range.lot_min,
            lot_max: range.lot_max,
            cells: range.cells.map((cell) => {
                const iso = isoCells?.get(isoCellKey(range.lot_min, range.lot_max, cell.level));
                return {
                    level: cell.level,
                    sample_size: cell.sample_size,
                    ac: cell.ac,
                    re: cell.ac + 1,
                    iso_sample_size: iso?.sample_size ?? null,
                    iso_ac: iso?.ac ?? null,
                    is_corrected: iso ? iso.sample_size !== cell.sample_size || iso.ac !== cell.ac : null,
                };
            }),
        })),
    };
};

/** One read of the standard, its ranges, and its cells: a statement per table, never one per range (D09). */
export const loadStandard = (client: QCClient, id: string): Promise<SamplingStandardRow> =>
    client.qCSamplingStandard.findUniqueOrThrow({ where: { id }, include: samplingStandardInclude });

/**
 * The answer of the detail and of every write: the detail plus the slug of the version with the mark "Default Uji
 * Khusus", read by `client` in its snapshot or under its table lock (special-test api.md). One more statement (D09).
 */
export const toAnswer = async (client: QCClient, row: SamplingStandardRow): Promise<ResponseQCSamplingStandardDTO> =>
    ({ ...toDetail(row), special_default_slug: await readSpecialDefaultSlug(client) });

/** The answer of the version `id`, as `toAnswer`. */
export const loadAnswer = async (client: QCClient, id: string): Promise<ResponseQCSamplingStandardDTO> =>
    toAnswer(client, await loadStandard(client, id));

/** The state of a version in an event row: the version with its matrix. `replayed` is a mark of the answer, not state. */
const stateOf = (version: ResponseQCSamplingStandardDTO): Prisma.InputJsonObject => {
    const { replayed: _replayMark, ...state } = version;
    return toQcResultJson(state);
};

type EventInput = {
    event_type: QCSamplingStandardEventType;
    standard: { id: string; slug: string };
    /** The account of the write; the seed step passes its seed actor. */
    actor: Pick<QCActor, "id" | "email">;
    idempotency: QCIdempotency;
    before?: ResponseQCSamplingStandardDTO;
    after?: ResponseQCSamplingStandardDTO;
    /** The first answer; a replay returns it (S11). */
    result: ResponseQCSamplingStandardDTO;
    /** A default move only: the slug of the default before the move, kept in before_state (flow.md → Status lifecycle). */
    previous_default_slug?: string | null;
    /** A move of the mark "Default Uji Khusus" only: the slug of the marked version before the move (special-test data.md). */
    previous_special_default_slug?: string | null;
};

const beforeStateOf = (input: EventInput): Prisma.InputJsonObject | undefined => {
    if (!input.before) return undefined;
    return {
        ...stateOf(input.before),
        ...(input.previous_default_slug !== undefined && { previous_default_slug: input.previous_default_slug }),
        ...(input.previous_special_default_slug !== undefined && { previous_special_default_slug: input.previous_special_default_slug }),
    };
};

/** The one event row of an accepted write, in its transaction: the audit record (S14) and the replay record (S11). */
export async function writeEvent(tx: QCClient, input: EventInput): Promise<void> {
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
            ...(input.before && { before_state: beforeStateOf(input) }),
            ...(input.after && { after_state: stateOf(input.after) }),
            result: toQcResultJson(input.result),
        },
    });
}
