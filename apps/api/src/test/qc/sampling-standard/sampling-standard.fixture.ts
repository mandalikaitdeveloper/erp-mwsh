import { spyOn } from "bun:test";
import { QCInspectionLevel } from "@erp/shared/enums";
import pg, { Client, DatabaseError, type QueryConfig } from "pg";
import { env } from "../../../config/env.js";
import prisma from "../../../config/prisma.js";
import { samplingIsoMatrix } from "../../../modules/application/qc/internal/sampling-iso.shared.js";
import { SAMPLING_TEMPLATE } from "../../../modules/application/qc/internal/sampling-template.shared.js";
import {
    QCSamplingAqlSchema,
    type RequestQCSamplingStandardCreateDTO,
    type RequestQCSamplingStandardSaveDTO,
    type ResponseQCSamplingCellDTO,
    type ResponseQCSamplingRangeDTO,
    type ResponseQCSamplingStandardDTO,
} from "../../../modules/application/qc/sampling-standard/sampling-standard.schema.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import { countBody, countedAs, countItem, NO_WEIGHT } from "../incoming/incoming.count-body.fixture.js";
import { SYSTEM_ACTOR } from "../incoming/incoming.fixture.js";
import { receiveAtQc, seedItemQcContext, shipToQc } from "../qc-item.fixture.js";

// Shared support of the sampling standard database suites (plan 2026-12-04-qc-sampling-standard, T9).
// The guard cases use a raw `pg` connection: adapter-pg drops the CONSTRAINT field of a raised error,
// and these tests assert the SQLSTATE and the constraint or guard rule name (data.md → Names of the CHECK
// rules, Guard functions). The fixture builds a small valid matrix by itself; T11 adds the template builder,
// the series of published versions, the save input of a loaded version, and the lock wait helpers.

export const SAMPLING_FIXTURE_ACTOR = "qc-sampling-fixture@test.local";
const SAMPLING_FIXTURE_ACTOR_ID = "qc-sampling-fixture";
/** A fixed publish time: a JS Date would carry the local offset into a column without a time zone. */
const PUBLISHED_AT = "2026-12-05 03:00:00";

export const ALL_LEVELS = QCInspectionLevel;
export type InspectionLevel = (typeof QCInspectionLevel)[number];

type SqlQuery = QueryConfig<unknown[]>;

/** A raw SQL statement as a tagged template. Each value becomes a bind parameter ($1, $2, ...), never SQL text. */
export const sql = (strings: TemplateStringsArray, ...values: unknown[]): SqlQuery => ({
    text: strings.reduce((text, part, index) => `${text}$${index}${part}`),
    values,
});

/** A connection to the test database. Refuses any database whose name has no `_test`. */
export const connectTestClient = async (): Promise<Client> => {
    if (!new URL(env.DATABASE_URL).pathname.includes("_test")) throw new Error("the sampling standard database tests need a _test database");
    const client = new Client({ connectionString: env.DATABASE_URL });
    await client.connect();
    return client;
};

export type SqlViolation = { code: string; constraint: string | null; message: string };

export const checkViolation = (constraint: string) => ({ code: "23514", constraint });
export const uniqueViolation = (constraint: string) => ({ code: "23505", constraint });
export const foreignKeyViolation = (constraint: string) => ({ code: "23503", constraint });

/** The SQLSTATE, the constraint or guard rule name, and the message of a refused statement. */
export const asViolation = (error: unknown): SqlViolation => {
    if (!(error instanceof DatabaseError)) throw error;
    // A statement in an aborted transaction says nothing about its own rule (L480).
    if (error.code === "25P02") throw new Error(`the transaction was aborted before this statement: ${error.message}`);
    return { code: error.code ?? "", constraint: error.constraint ?? null, message: error.message };
};

/** Runs one statement. Returns its refusal, or null when it passes. */
export const outcome = async (client: Client, query: SqlQuery): Promise<SqlViolation | null> => {
    try {
        await client.query(query);
        return null;
    } catch (error) {
        return asViolation(error);
    }
};

/**
 * Runs one statement in a savepoint and always returns to the savepoint, so a refusal never aborts the
 * test transaction and a passing control stores nothing (unit-conversion.migration.test.ts, L480).
 */
export const probe = async (client: Client, query: SqlQuery): Promise<SqlViolation | null> => {
    await client.query(sql`SAVEPOINT sampling_probe`);
    try {
        return await outcome(client, query);
    } finally {
        await client.query(sql`ROLLBACK TO SAVEPOINT sampling_probe`);
        await client.query(sql`RELEASE SAVEPOINT sampling_probe`);
    }
};

/** Every row of the five sampling tables and the decision count, as one text: "nothing stored" compares two reads. */
export const samplingState = async (client: Client): Promise<string> => {
    const { rows } = await client.query<{ state: string }>(sql`
        SELECT json_build_object(
          'standards', (SELECT coalesce(json_agg(row_to_json(t) ORDER BY t."id"), '[]') FROM "qc_sampling_standards" t),
          'ranges', (SELECT coalesce(json_agg(row_to_json(t) ORDER BY t."id"), '[]') FROM "qc_sampling_ranges" t),
          'cells', (SELECT coalesce(json_agg(row_to_json(t) ORDER BY t."range_id", t."level"), '[]') FROM "qc_sampling_cells" t),
          'plans', (SELECT coalesce(json_agg(row_to_json(t) ORDER BY t."decision_id"), '[]') FROM "qc_decision_sampling_plans" t),
          'events', (SELECT coalesce(json_agg(row_to_json(t) ORDER BY t."id"), '[]') FROM "qc_sampling_standard_events" t),
          'decisions', (SELECT count(*) FROM "qc_decisions")
        )::text AS state`);
    return rows[0]!.state;
};

export type StandardInput = {
    slug?: string;
    /** Required on every row (BR1); by default the slug, so each row has its own name (BR2). */
    name?: string;
    status?: "DRAFT" | "PUBLISHED";
    version_number?: number | null;
    document_code?: string;
    revision?: string;
    basis?: string;
    aql?: string;
    default_level?: InspectionLevel;
    full_inspection_limit?: number;
    effective_from?: string;
    notes?: string;
    published_by?: string | null;
    published?: boolean;
    /**
     * False only on a version from before plan 2026-12-09 (BR19). The insert guard refuses false, so
     * `insertLegacyStandard` lifts the guard for its one insert, as the data migration left those rows.
     */
    iso_based?: boolean;
};

export type StandardRow = { id: string; slug: string };

/** The insert of one standard row. By default a valid draft with a document code and a revision. */
export const standardInsert = (input: StandardInput = {}): { row: StandardRow; query: SqlQuery } => {
    const row = { id: crypto.randomUUID(), slug: input.slug ?? `qcs-${crypto.randomUUID()}` };
    const publishedAt = input.published ? PUBLISHED_AT : null;
    return {
        row,
        query: sql`
            INSERT INTO "qc_sampling_standards"
              ("id", "slug", "name", "status", "version_number", "document_code", "revision", "basis", "aql", "default_level",
               "full_inspection_limit", "effective_from", "notes", "created_by", "updated_at", "published_by", "published_at",
               "iso_based")
            VALUES (${row.id}, ${row.slug}, ${input.name ?? row.slug}, ${input.status ?? "DRAFT"}, ${input.version_number ?? null},
                    ${input.document_code ?? "IK.QC.01.01"}, ${input.revision ?? "00"}, ${input.basis ?? ""}, ${input.aql ?? "1.000"},
                    ${input.default_level ?? "II"}, ${input.full_inspection_limit ?? 3}, ${input.effective_from ?? "2026-07-13"},
                    ${input.notes ?? ""}, ${SAMPLING_FIXTURE_ACTOR}, NOW() AT TIME ZONE 'UTC', ${input.published_by ?? null}, ${publishedAt},
                    ${input.iso_based ?? true})`,
    };
};

export const insertStandard = async (client: Client, input: StandardInput = {}): Promise<StandardRow> => {
    const { row, query } = standardInsert(input);
    await client.query(query);
    return row;
};

/**
 * A draft from before plan 2026-12-09 (BR19): `iso_based` false. Only the data migration leaves such a row, so the
 * insert lifts the insert guard for this one statement, inside its own savepoint (L214). PostgreSQL refuses a
 * savepoint outside a transaction block (25P01), so a caller without an open transaction gets that error before any
 * trigger change. A refused statement rolls back to the savepoint: the guard is on again, and the caller's
 * transaction stays usable.
 */
export const insertLegacyStandard = async (client: Client, input: Omit<StandardInput, "iso_based"> = {}): Promise<StandardRow> => {
    await client.query(sql`SAVEPOINT legacy_insert`);
    try {
        await client.query(sql`ALTER TABLE "qc_sampling_standards" DISABLE TRIGGER "qc_sampling_standards_insert_guard"`);
        const row = await insertStandard(client, { ...input, iso_based: false });
        await client.query(sql`ALTER TABLE "qc_sampling_standards" ENABLE TRIGGER "qc_sampling_standards_insert_guard"`);
        await client.query(sql`RELEASE SAVEPOINT legacy_insert`);
        return row;
    } catch (error) {
        await client.query(sql`ROLLBACK TO SAVEPOINT legacy_insert`);
        await client.query(sql`RELEASE SAVEPOINT legacy_insert`);
        throw error;
    }
};

export type LotBounds = readonly [lotMin: number, lotMax: number | null];
export type RangeRow = { id: string; lot_min: number; lot_max: number | null };

/** The 15 lot ranges of ISO 2859-1 Table I (BR4): the only ranges that a version built from the ISO table publishes. */
export const ISO_BOUNDS: readonly LotBounds[] = samplingIsoMatrix(4).map((range) => [range.lot_min, range.lot_max] as const);

/** True when `bounds` are the 15 ISO ranges, bound for bound (the publish part of the state guard). */
export const isIsoBounds = (bounds: readonly LotBounds[]): boolean =>
    bounds.length === ISO_BOUNDS.length && bounds.every(([lotMin, lotMax], index) => ISO_BOUNDS[index]![0] === lotMin && ISO_BOUNDS[index]![1] === lotMax);

/** `count` contiguous ranges from lot 2, five lots wide; the last one is open. A legacy version may hold them (BR19). */
export const contiguousBounds = (count: number): LotBounds[] =>
    Array.from({ length: count }, (_, index) => [2 + index * 5, index === count - 1 ? null : 6 + index * 5] as const);

/** Inserts the ranges in one statement, in lot order. */
export const insertRanges = async (client: Client, standardId: string, bounds: readonly LotBounds[]): Promise<RangeRow[]> => {
    const { rows } = await client.query<RangeRow>(sql`
        INSERT INTO "qc_sampling_ranges" ("id", "standard_id", "lot_min", "lot_max")
        SELECT gen_random_uuid(), ${standardId}::uuid, b."lot_min", b."lot_max"
          FROM unnest(${bounds.map(([lotMin]) => lotMin)}::int[], ${bounds.map(([, lotMax]) => lotMax)}::int[]) AS b("lot_min", "lot_max")
        RETURNING "id", "lot_min", "lot_max"`);
    return [...rows].sort((left, right) => left.lot_min - right.lot_min);
};

/** Inserts one cell per range and level: n unit 2, Ac 0 (a valid cell, BR5). */
export const insertCells = async (client: Client, rangeIds: readonly string[], levels: readonly InspectionLevel[] = ALL_LEVELS): Promise<void> => {
    await client.query(sql`
        INSERT INTO "qc_sampling_cells" ("range_id", "level", "sample_size", "ac")
        SELECT r."id", l."level"::"QCInspectionLevel", 2, 0
          FROM unnest(${[...rangeIds]}::uuid[]) AS r("id") CROSS JOIN unnest(${[...levels]}::text[]) AS l("level")`);
};

/** Ranges with all seven cells each. */
export const insertMatrix = async (client: Client, standardId: string, bounds: readonly LotBounds[]): Promise<RangeRow[]> => {
    const ranges = await insertRanges(client, standardId, bounds);
    await insertCells(client, ranges.map((range) => range.id));
    return ranges;
};

export type PublishInput = { version_number?: number | null; published_by?: string | null; published_at?: boolean };

/**
 * The publish transition of the service: status, number, actor, and time in one update. The first published version
 * also takes the default mark (BR9), as the deferred rule `qc_sampling_standards_default_exists` needs at the commit.
 */
export const publishUpdate = (standardId: string, versionNumber: number, input: PublishInput = {}): SqlQuery => sql`
    UPDATE "qc_sampling_standards"
       SET "status" = 'PUBLISHED',
           "is_default" = NOT EXISTS (SELECT 1 FROM "qc_sampling_standards" d WHERE d."is_default"),
           "version_number" = ${input.version_number === undefined ? versionNumber : input.version_number},
           "published_by" = ${input.published_by === undefined ? SAMPLING_FIXTURE_ACTOR : input.published_by},
           "published_at" = ${input.published_at === false ? null : PUBLISHED_AT},
           "version" = "version" + 1
     WHERE "id" = ${standardId}`;

/**
 * A draft with the 15 ISO ranges (n unit 2, Ac 0 in each cell), published through the transition. Other `bounds`
 * give a legacy version (`iso_based` false, BR19): the publish guard allows other ranges only on such a row.
 */
export const insertPublishedStandard = async (
    client: Client,
    versionNumber: number,
    input: { slug?: string; bounds?: readonly LotBounds[] } = {},
): Promise<StandardRow & { ranges: RangeRow[] }> => {
    const bounds = input.bounds ?? ISO_BOUNDS;
    const header = { ...(input.slug && { slug: input.slug }) };
    const standard = isIsoBounds(bounds) ? await insertStandard(client, header) : await insertLegacyStandard(client, header);
    const ranges = await insertMatrix(client, standard.id, bounds);
    await client.query(publishUpdate(standard.id, versionNumber));
    return { ...standard, ranges };
};

/** A draft with a contiguous matrix (two ranges by default). */
export const insertDraftWithMatrix = async (
    client: Client,
    input: { slug?: string; bounds?: readonly LotBounds[] } = {},
): Promise<StandardRow & { ranges: RangeRow[] }> => {
    const standard = await insertStandard(client, { ...(input.slug && { slug: input.slug }) });
    const ranges = await insertMatrix(client, standard.id, input.bounds ?? contiguousBounds(2));
    return { ...standard, ranges };
};

export const standardStatus = async (client: Client, standardId: string): Promise<string | null> => {
    const { rows } = await client.query<{ status: string }>(sql`SELECT "status"::text AS "status" FROM "qc_sampling_standards" WHERE "id" = ${standardId}`);
    return rows[0]?.status ?? null;
};

export type EventInput = {
    event_type?: "CREATED" | "UPDATED" | "PUBLISHED" | "DELETED" | "DEFAULT_SET" | "ARCHIVED" | "RESTORED";
    standard?: StandardRow;
    idempotency_scope?: string;
    idempotency_key?: string;
    before_state?: object | null;
    after_state?: object | null;
    request_hash?: string;
    /** 1 on an event from before plan 2026-12-09 (BR20); the column default 2 otherwise. */
    result_version?: 1 | 2;
};

/** One event row. By default a valid CREATED event: `after_state` only (data.md → Data rules). */
export const eventInsert = (input: EventInput = {}): SqlQuery => {
    const standard = input.standard ?? { id: crypto.randomUUID(), slug: "qcs-event-standard" };
    const before = input.before_state === undefined ? null : input.before_state;
    const after = input.after_state === undefined ? { status: "DRAFT" } : input.after_state;
    return sql`
        INSERT INTO "qc_sampling_standard_events"
          ("id", "event_type", "standard_id", "standard_slug", "actor_id", "actor_email", "idempotency_scope",
           "idempotency_key", "request_hash", "before_state", "after_state", "result", "result_version")
        VALUES (${crypto.randomUUID()}, ${input.event_type ?? "CREATED"}, ${standard.id}, ${standard.slug},
                ${SAMPLING_FIXTURE_ACTOR_ID}, ${SAMPLING_FIXTURE_ACTOR}, ${input.idempotency_scope ?? `create:${SAMPLING_FIXTURE_ACTOR_ID}`},
                ${input.idempotency_key ?? crypto.randomUUID()}, ${input.request_hash ?? "a".repeat(64)},
                ${before === null ? null : JSON.stringify(before)}, ${after === null ? null : JSON.stringify(after)},
                ${JSON.stringify({ slug: standard.slug })}, ${input.result_version ?? 2})`;
};

export type PlanValues = {
    standard_id: string;
    level: InspectionLevel;
    lot_min: number;
    lot_max: number | null;
    lot_qty: string;
    cell_sample_size: number;
    cell_ac: number;
    sample_size: number;
    ac: number;
    full_inspection_reason: "LIMIT" | "LOT_NOT_ABOVE_SAMPLE" | null;
};

/** A valid stored plan: lot 5 in the range 2–8, level II, n unit 2, Ac 0, no full inspection. */
export const validPlan = (standardId: string): PlanValues => ({
    standard_id: standardId,
    level: "II",
    lot_min: 2,
    lot_max: 8,
    lot_qty: "5",
    cell_sample_size: 2,
    cell_ac: 0,
    sample_size: 2,
    ac: 0,
    full_inspection_reason: null,
});

export const planInsert = (decisionId: string, plan: PlanValues): SqlQuery => sql`
    INSERT INTO "qc_decision_sampling_plans"
      ("decision_id", "standard_id", "level", "lot_min", "lot_max", "lot_qty", "cell_sample_size", "cell_ac",
       "sample_size", "ac", "full_inspection_reason")
    VALUES (${decisionId}, ${plan.standard_id}, ${plan.level}, ${plan.lot_min}, ${plan.lot_max}, ${plan.lot_qty},
            ${plan.cell_sample_size}, ${plan.cell_ac}, ${plan.sample_size}, ${plan.ac}, ${plan.full_inspection_reason})`;

export type DecisionFixture = {
    po_id: string;
    receipt_id: string;
    correction_id: string;
    incoming_id: string;
    lot_id: string;
    decision_id: string;
    qc_warehouse_id: string;
    destination_warehouse_id: string;
    supplier_id: number;
    item_id: string;
};

/**
 * One quality decision without a plan row, on an item PO (S4-2b T15): the shipment save, `Terima Fisik` of 100, and a count of
 * 90 run through the real services (item incoming and lot at the QC Warehouse Q, receipt, count correction), then one decision row
 * of that lot is inserted directly (no plan row). The cleanup is `cleanupQcRows`, then `cleanupTracking`, then
 * `cleanupQcItemFixture`, then `cleanupQcCoverageWarehouses` (plan N2, T9.16). `destination_warehouse_id` is the warehouse of
 * the PO itself, which `cleanupTracking` removes.
 */
export const seedDecisionFixture = async (): Promise<DecisionFixture> => {
    const tag = crypto.randomUUID().slice(0, 8);
    const ctx = await seedItemQcContext({ ordered: [100] });
    const created = await shipToQc(ctx, 100);
    const received = await receiveAtQc(ctx, created.slug, [{ qty: 100 }]);
    const lotSlug = received.items![0]!.lots[0]!.slug;
    const counted = await incomingService.detail(created.slug, SYSTEM_ACTOR);
    const countLot = counted.items![0]!.lots[0]!;
    // The count counts boxes (final-decision BR2): 90 of the 100 received, released. The lot of this PO line is not weighed.
    await incomingService.recordCounts(created.slug, countBody(counted, [countItem(countLot, { ...countedAs(90), ...NO_WEIGHT })]), SYSTEM_ACTOR);
    // The count service wrote baris isi, and a box row refuses a delete (count and lot guards), so `cleanupTracking()` alone could not remove
    // this graph. The cases of the reset suite need a graph without box rows (they add their own with `seedCountBoxes`): the guarded tables are
    // truncated, as `cleanupQcRows` does.
    await prisma.$executeRaw`TRUNCATE TABLE "qc_count_box_findings", "qc_count_box_lines", "qc_lot_box_lines"`;
    const lot = await prisma.qCLot.findUniqueOrThrow({ where: { slug: lotSlug }, select: { id: true, incoming_id: true, qc_warehouse_id: true } });
    const order = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: ctx.po.po_id }, select: { supplier_id: true } });
    const receipt = await prisma.purchaseReceipt.findFirstOrThrow({ where: { po_id: ctx.po.po_id }, select: { id: true } });
    const correction = await prisma.purchaseReceiptQuantityCorrection.findFirstOrThrow({ where: { po_id: ctx.po.po_id }, select: { id: true } });
    const decision = await prisma.qCDecision.create({
        data: {
            slug: `qcs-decision-${tag}`,
            incoming_id: lot.incoming_id,
            lot_id: lot.id,
            good_qty: 90,
            reject_qty: 0,
            posting_group_id: crypto.randomUUID(),
            occurred_on: new Date(),
            created_by: SAMPLING_FIXTURE_ACTOR,
            created_by_id: SAMPLING_FIXTURE_ACTOR_ID,
        },
    });
    return {
        po_id: ctx.po.po_id,
        receipt_id: receipt.id,
        correction_id: correction.id,
        incoming_id: lot.incoming_id,
        lot_id: lot.id,
        decision_id: decision.id,
        qc_warehouse_id: lot.qc_warehouse_id,
        destination_warehouse_id: ctx.po.warehouse_id,
        supplier_id: order.supplier_id,
        item_id: ctx.po.item_ids[0]!,
    };
};

/**
 * Commits the graph of a reset case on `client`: one published standard with its matrix, one event row,
 * and a plan row for the decision of `seedDecisionFixture` (T9.15, T9.16).
 */
export const commitSamplingGraph = async (client: Client, decisionId: string, versionNumber = 1): Promise<StandardRow> => {
    await client.query(sql`BEGIN`);
    try {
        const standard = await insertPublishedStandard(client, versionNumber);
        await client.query(eventInsert({ standard, event_type: "PUBLISHED", before_state: { status: "DRAFT" }, after_state: { status: "PUBLISHED" } }));
        await client.query(planInsert(decisionId, validPlan(standard.id)));
        await client.query(sql`COMMIT`);
        return standard;
    } catch (error) {
        await client.query(sql`ROLLBACK`);
        throw error;
    }
};

// ─── T11: versions from the built-in template ────────────────────────────────

export type MatrixCell = { level: InspectionLevel; sample_size: number; ac: number };
export type MatrixRange = { lot_min: number; lot_max: number | null; cells: MatrixCell[] };

/** The 15 ranges and 105 cells of the built-in template (T10), as a fresh copy. */
export const templateRanges = (): MatrixRange[] =>
    SAMPLING_TEMPLATE.ranges.map((range) => ({ lot_min: range.lot_min, lot_max: range.lot_max, cells: range.cells.map((cell) => ({ ...cell })) }));

/** A copy of `ranges` where the cell of the range from `lotMin` and of `level` has new values. */
export const withCell = (ranges: readonly MatrixRange[], lotMin: number, level: InspectionLevel, values: { sample_size: number; ac: number }): MatrixRange[] =>
    ranges.map((range) => ({
        ...range,
        cells: range.cells.map((cell) => (range.lot_min === lotMin && cell.level === level ? { level, ...values } : { ...cell })),
    }));

/** Ranges with the given bounds, each with seven valid cells (n unit 2, Ac 0): the matrix of a publish case (T12). */
export const matrixOf = (bounds: readonly LotBounds[]): MatrixRange[] =>
    bounds.map(([lotMin, lotMax]) => ({ lot_min: lotMin, lot_max: lotMax, cells: ALL_LEVELS.map((level) => ({ level, sample_size: 2, ac: 0 })) }));

/** Inserts the ranges, then their cells: two set-based statements, in the lock order of the service. */
export const insertMatrixRanges = async (client: Client, standardId: string, ranges: readonly MatrixRange[]): Promise<void> => {
    const ids = ranges.map(() => crypto.randomUUID());
    await client.query(sql`
        INSERT INTO "qc_sampling_ranges" ("id", "standard_id", "lot_min", "lot_max")
        SELECT b."id", ${standardId}::uuid, b."lot_min", b."lot_max"
          FROM unnest(${ids}::uuid[], ${ranges.map((range) => range.lot_min)}::int[], ${ranges.map((range) => range.lot_max)}::int[])
            AS b("id", "lot_min", "lot_max")`);
    const cells = ranges.flatMap((range, index) => range.cells.map((cell) => ({ range_id: ids[index]!, ...cell })));
    await client.query(sql`
        INSERT INTO "qc_sampling_cells" ("range_id", "level", "sample_size", "ac")
        SELECT c."range_id", c."level"::"QCInspectionLevel", c."sample_size", c."ac"
          FROM unnest(${cells.map((cell) => cell.range_id)}::uuid[], ${cells.map((cell) => cell.level)}::text[],
                      ${cells.map((cell) => cell.sample_size)}::int[], ${cells.map((cell) => cell.ac)}::int[])
            AS c("range_id", "level", "sample_size", "ac")`);
};

/** Runs `work` in one committed transaction on `client`; a failure rolls it back. */
export const committed = async <T>(client: Client, work: () => Promise<T>): Promise<T> => {
    await client.query(sql`BEGIN`);
    try {
        const result = await work();
        await client.query(sql`COMMIT`);
        return result;
    } catch (error) {
        await client.query(sql`ROLLBACK`);
        throw error;
    }
};

export type VersionInput = Omit<StandardInput, "status" | "version_number" | "published" | "published_by"> & { ranges?: readonly MatrixRange[] };

/**
 * The draft row of a version input. `iso_based` defaults to "the ranges are the 15 ISO ranges": only a version from
 * before plan 2026-12-09 holds other ranges (BR19), and only the migration left `iso_based` false.
 */
const insertVersionRow = async (client: Client, input: VersionInput, ranges: readonly MatrixRange[]): Promise<StandardRow> => {
    const { ranges: _ranges, iso_based: isoBased, ...header } = input;
    const legacy = !(isoBased ?? isIsoBounds(ranges.map((range) => [range.lot_min, range.lot_max] as const)));
    return legacy ? insertLegacyStandard(client, header) : insertStandard(client, header);
};

/** Commits a draft with the template matrix, or with `input.ranges`. */
export const commitTemplateDraft = async (client: Client, input: VersionInput = {}): Promise<StandardRow> =>
    committed(client, async () => {
        const ranges = input.ranges ?? templateRanges();
        const standard = await insertVersionRow(client, input, ranges);
        await insertMatrixRanges(client, standard.id, ranges);
        return standard;
    });

/** Commits a published version: a draft with the template matrix (or `input.ranges`), then the publish transition. */
export const commitTemplateVersion = async (client: Client, versionNumber: number, input: VersionInput = {}): Promise<StandardRow> =>
    committed(client, async () => {
        const ranges = input.ranges ?? templateRanges();
        const standard = await insertVersionRow(client, input, ranges);
        await insertMatrixRanges(client, standard.id, ranges);
        await client.query(publishUpdate(standard.id, versionNumber));
        return standard;
    });

/**
 * Commits `count` published versions, numbered after the highest number, each named by its slug, with the 15 ISO
 * ranges of seven cells and the effective date 2026-07-13. The first one takes the default mark when no default
 * exists (BR9). One client statement: the one-draft index allows a single draft at a time, and the insert guard
 * allows no published insert, so each version passes draft → matrix → publish in a database loop (no `await` in a
 * loop over the rows, D09).
 */
export const commitPublishedSeries = async (client: Client, count: number): Promise<void> => {
    await committed(client, async () => {
        await client.query(sql`SELECT set_config('qc_sampling_fixture.series_count', ${String(count)}, true)`);
        await client.query(sql`SELECT set_config('qc_sampling_fixture.iso_bounds', ${JSON.stringify(ISO_BOUNDS)}, true)`);
        await client.query(sql`
            DO $series$
            DECLARE
              series_total int := current_setting('qc_sampling_fixture.series_count')::int;
              iso_bounds jsonb := current_setting('qc_sampling_fixture.iso_bounds')::jsonb;
              first_number int;
              new_standard uuid;
            BEGIN
              SELECT coalesce(max("version_number"), 0) + 1 INTO first_number FROM "qc_sampling_standards";
              FOR series_number IN first_number .. first_number + series_total - 1 LOOP
                new_standard := gen_random_uuid();
                INSERT INTO "qc_sampling_standards"
                  ("id", "slug", "name", "status", "document_code", "revision", "aql", "default_level", "full_inspection_limit",
                   "effective_from", "created_by", "updated_at")
                VALUES (new_standard, 'qcs-series-' || new_standard::text, 'qcs-series-' || new_standard::text, 'DRAFT',
                        'IK.QC.01.01', '00', 1.000, 'II', 3, DATE '2026-07-13', 'qc-sampling-fixture@test.local', NOW() AT TIME ZONE 'UTC');
                INSERT INTO "qc_sampling_ranges" ("id", "standard_id", "lot_min", "lot_max")
                SELECT gen_random_uuid(), new_standard, (bound ->> 0)::int, (bound ->> 1)::int FROM jsonb_array_elements(iso_bounds) AS bound;
                INSERT INTO "qc_sampling_cells" ("range_id", "level", "sample_size", "ac")
                SELECT r."id", series_level, 2, 0
                  FROM "qc_sampling_ranges" r CROSS JOIN unnest(enum_range(NULL::"QCInspectionLevel")) AS series_level
                 WHERE r."standard_id" = new_standard;
                UPDATE "qc_sampling_standards"
                   SET "status" = 'PUBLISHED', "version_number" = series_number, "published_by" = 'qc-sampling-fixture@test.local',
                       "is_default" = NOT EXISTS (SELECT 1 FROM "qc_sampling_standards" d WHERE d."is_default"),
                       "published_at" = TIMESTAMP '2026-12-05 03:00:00', "version" = "version" + 1
                 WHERE "id" = new_standard;
              END LOOP;
            END
            $series$`);
    });
};

/** The largest page of T11.20 (AC27, ADR 0026 §3): 499 published versions and one draft. T16 loads it for its EXPLAIN. */
export const commitLargestPageFixture = async (client: Client): Promise<StandardRow> => {
    await commitPublishedSeries(client, 499);
    return commitTemplateDraft(client);
};

/**
 * The create body of api.md: a name for each key, AQL 4,0 (the template), and level II. The name comes from the key,
 * so a resend of one key sends one body, and two keys never share a name (BR2).
 */
export const createInputFor = (key: string = crypto.randomUUID()): RequestQCSamplingStandardCreateDTO => ({
    // The key is one key in any case (L469), so its upper-case and lower-case sends carry one body and one hash.
    name: `Versi ${key.toLowerCase()}`,
    aql: 4,
    default_level: "II",
    idempotency_key: key,
});

/**
 * The save body of a loaded version: every key, the matrix without Re, its row version, and a new key. The body has
 * no effective date: the draft keeps its creation date. Its AQL value must be one of the six (BR3); the parse
 * refuses a legacy value, which a save must replace (BR19).
 */
export const saveInputFrom = (
    version: ResponseQCSamplingStandardDTO,
    overrides: Partial<RequestQCSamplingStandardSaveDTO> = {},
): RequestQCSamplingStandardSaveDTO => ({
    name: version.name,
    document_code: version.document_code,
    revision: version.revision,
    basis: version.basis,
    aql: QCSamplingAqlSchema.parse(version.aql),
    default_level: version.default_level,
    full_inspection_limit: version.full_inspection_limit,
    notes: version.notes,
    ranges: version.ranges.map((range) => ({
        lot_min: range.lot_min,
        lot_max: range.lot_max,
        cells: range.cells.map((cell) => ({ level: cell.level, sample_size: cell.sample_size, ac: cell.ac })),
    })),
    expected_version: version.version,
    idempotency_key: crypto.randomUUID(),
    ...overrides,
});

/** A cell of an answer without its ISO fields: the level, n unit, Ac, and Re (BR1). */
export const answerCell = ({ level, sample_size, ac, re }: ResponseQCSamplingCellDTO) => ({ level, sample_size, ac, re });

/** The matrix of an answer without the ISO fields of its cells. */
export const answerMatrix = (ranges: readonly ResponseQCSamplingRangeDTO[]) =>
    ranges.map((range) => ({ lot_min: range.lot_min, lot_max: range.lot_max, cells: range.cells.map(answerCell) }));

// ─── Statement trace (N11, L473) ─────────────────────────────────────────────

/** The SQL text of a driver call: a text, or a query config with `text`. */
export const statementText = (query: unknown): string => {
    if (typeof query === "string") return query;
    return typeof query === "object" && query !== null && "text" in query && typeof query.text === "string" ? query.text : "";
};

/** A Prisma read of the table: Prisma writes `FROM "public"."<table>"`. */
export const readsFrom = (text: string, table: string): boolean => new RegExp(`FROM\\s+"public"\\."${table}"`).test(text);

/** Counts the statements that reach the driver while `run` works, and keeps their SQL text (N11, L473). */
export const traceStatements = async <T>(run: () => Promise<T>): Promise<{ result: T; statements: string[] }> => {
    const spy = spyOn(pg.Client.prototype, "query");
    spy.mockClear();
    try {
        const result = await run();
        const statements = spy.mock.calls.map(([query]) => statementText(query));
        return { result, statements };
    } finally {
        spy.mockRestore();
    }
};

// ─── T11: lock waits (plan N3) ───────────────────────────────────────────────

export const backendPidOf = async (client: Client): Promise<number> => {
    const { rows } = await client.query<{ pid: number }>(sql`SELECT pg_backend_pid() AS "pid"`);
    return rows[0]!.pid;
};

/** One ungranted lock of a session of this database, with the sessions that block it. */
export type LockWait = { pid: number; locktype: string; relation: string | null; blockers: number[] };

const ungrantedLocks = async (observer: Client): Promise<LockWait[]> => {
    const { rows } = await observer.query<LockWait>(sql`
        SELECT l."pid", l."locktype", l."relation"::regclass::text AS "relation", pg_blocking_pids(l."pid") AS "blockers"
          FROM pg_locks l
          JOIN pg_stat_activity a ON a."pid" = l."pid"
         WHERE NOT l."granted" AND a."datname" = current_database()`);
    return rows;
};

/** Polls pg_locks until a session waits on a lock that `matches`; never a fixed sleep in place of the check (N3, L153). */
export const waitForLockWait = async (observer: Client, matches: (wait: LockWait) => boolean, what: string): Promise<LockWait> => {
    for (let attempt = 0; attempt < 500; attempt += 1) {
        const found = (await ungrantedLocks(observer)).find(matches);
        if (found) return found;
        await Bun.sleep(10);
    }
    throw new Error(`no session waited: ${what}`);
};

/** A wait on a row lock: the row lock itself (`tuple`) or the transaction that holds it (`transactionid`). */
export const isRowLockWait = (wait: LockWait): boolean => wait.locktype === "tuple" || wait.locktype === "transactionid";
