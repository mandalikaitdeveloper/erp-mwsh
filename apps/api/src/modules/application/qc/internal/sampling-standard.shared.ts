import type { Prisma, QCFullInspectionReason, QCInspectionLevel, QCSamplingStandardEventType } from "@prisma/client";
import type { QCSamplingPlanStoredDTO } from "@erp/shared/qc/incoming/incoming.schema";
import {
    QC_SAMPLING_AQL_VALUES,
    QCSamplingAqlSchema,
    type ResponseQCSamplingStandardDTO,
    type ResponseQCSamplingStandardListItemDTO,
} from "@erp/shared/qc/sampling-standard/sampling-standard.schema";
import type { SamplingPlanStandard } from "./sampling-plan.calc.utils.js";
import { dateOnly, toQcResultJson, type QCActor, type QCClient, type QCIdempotency } from "./qc.shared.js";
import { samplingIsoMatrix, type SamplingIsoCell } from "./sampling-iso.shared.js";

// The active version of the sampling standard (BR6, flow.md → Status lifecycle). The sampling standard service and
// the Incoming service both read it, so it lives in the shared folder of the qc feature (A02). Each reader takes the
// business date as an argument; the caller passes today in Asia/Jakarta. The matrix insert and the business date
// value are here too: the service and the seed step both write a version (A02, AGENTS.md → Coding guidelines 3).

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

/** A published version that starts on or before the date; a draft is never active (BR6). */
const activeWhere = (businessDate: string): Prisma.QCSamplingStandardWhereInput => ({
    status: "PUBLISHED",
    effective_from: { lte: businessDateValue(businessDate) },
});

/** The latest effective date wins; on equal dates the highest version number (BR6). Index: qc_sampling_standards_active_idx. */
const ACTIVE_ORDER = [{ effective_from: "desc" }, { version_number: "desc" }] satisfies Prisma.QCSamplingStandardOrderByWithRelationInput[];

/** The version that is active on `businessDate` (YYYY-MM-DD), with its matrix; null when none is active. */
export async function readActiveSamplingStandard(client: QCClient, businessDate: string): Promise<SamplingStandardRow | null> {
    return client.qCSamplingStandard.findFirst({ where: activeWhere(businessDate), orderBy: ACTIVE_ORDER, include: samplingStandardInclude });
}

/** A published version always has its number (CHECK of qc_sampling_standards); only a draft has none, and it is never active (BR6). */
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
    standard_slug: string;
    version_number: number | null;
    document_code: string;
    revision: string;
};

/** The wire form of a stored plan (api.md → state table row 1): never provisional, and without `plan_key` (BR12). */
const toStoredPlan = (row: StoredPlanRow): QCSamplingPlanStoredDTO => ({
    state: "APPLICABLE",
    standard: {
        slug: row.standard_slug,
        version_number: publishedNumber(row.standard_slug, row.version_number),
        document_code: row.document_code,
        revision: row.revision,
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
});

/**
 * The stored plans of the given decisions, by decision id. One statement for all decisions, with the labels of their
 * versions joined (flow.md → Main flow — plan of a lot, D09): the read of the active version stays the one read of
 * `qc_sampling_standards` in a request (plan T14.11, T15.17). A decision without a plan has no entry (BR13).
 */
export async function readStoredSamplingPlans(client: QCClient, decisionIds: readonly string[]): Promise<Map<string, QCSamplingPlanStoredDTO>> {
    if (decisionIds.length === 0) return new Map();
    const rows = await client.$queryRaw<StoredPlanRow[]>`
        SELECT p.decision_id::text AS decision_id, p.level::text AS level, p.lot_min, p.lot_max, p.lot_qty,
               p.cell_sample_size, p.cell_ac, p.sample_size, p.ac, p.full_inspection_reason::text AS full_inspection_reason,
               s.slug AS standard_slug, s.version_number, s.document_code, s.revision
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
 * `is_default` of the row (BR9); no read selects a version by its effective date (BR11).
 */
export const toListItem = (row: StandardHeader): ResponseQCSamplingStandardListItemDTO => ({
    slug: row.slug,
    name: row.name,
    status: row.status,
    is_default: row.is_default,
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

/**
 * The ISO cells of a version by range and level, or null for a legacy version (iso_based false, BR19). The check
 * qc_sampling_standards_iso_check keeps the AQL value of an ISO version one of the six (BR3).
 */
const isoCellsOf = (row: Pick<SamplingStandardRow, "iso_based" | "aql">): Map<string, SamplingIsoCell> | null => {
    if (!row.iso_based) return null;
    const aql = QCSamplingAqlSchema.safeParse(row.aql.toNumber());
    if (!aql.success) return null;
    return new Map(samplingIsoMatrix(aql.data).flatMap((range) => range.cells.map((cell) => [isoCellKey(range.lot_min, range.lot_max, cell.level), cell] as const)));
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
};

const beforeStateOf = (input: EventInput): Prisma.InputJsonObject | undefined => {
    if (!input.before) return undefined;
    const state = stateOf(input.before);
    return input.previous_default_slug === undefined ? state : { ...state, previous_default_slug: input.previous_default_slug };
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
