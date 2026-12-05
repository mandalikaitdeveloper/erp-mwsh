import { QCInspectionLevel } from "@erp/shared/enums";
import { Client, DatabaseError, type QueryConfig } from "pg";
import { env } from "../../../config/env.js";
import prisma from "../../../config/prisma.js";
import { seedLegacyReceipt } from "../../purchase/receipt/receipt.fixtures.js";
import { seedTrackingPo } from "../../purchase/tracking/tracking.fixture.js";
import { seedCountCorrection, type CoverageReceiptTarget } from "../qc.fixture.js";

// Shared support of the sampling standard database suites (plan 2026-12-04-qc-sampling-standard, T9).
// The guard cases use a raw `pg` connection: adapter-pg drops the CONSTRAINT field of a raised error,
// and these tests assert the SQLSTATE and the constraint or guard rule name (data.md → Names of the CHECK
// rules, Guard functions). The fixture builds a small valid matrix by itself; T11 adds the template builder.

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
    // A statement in an aborted transaction says nothing about its own rule (L463).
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
 * test transaction and a passing control stores nothing (unit-conversion.migration.test.ts, L463).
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
    status?: "DRAFT" | "PUBLISHED";
    version_number?: number | null;
    document_code?: string;
    revision?: string;
    aql?: string;
    full_inspection_limit?: number;
    published_by?: string | null;
    published?: boolean;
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
              ("id", "slug", "status", "version_number", "document_code", "revision", "aql", "default_level",
               "full_inspection_limit", "effective_from", "created_by", "updated_at", "published_by", "published_at")
            VALUES (${row.id}, ${row.slug}, ${input.status ?? "DRAFT"}, ${input.version_number ?? null},
                    ${input.document_code ?? "IK.QC.01.01"}, ${input.revision ?? "00"}, ${input.aql ?? "1.000"}, 'II',
                    ${input.full_inspection_limit ?? 3}, '2026-07-13', ${SAMPLING_FIXTURE_ACTOR}, NOW() AT TIME ZONE 'UTC',
                    ${input.published_by ?? null}, ${publishedAt})`,
    };
};

export const insertStandard = async (client: Client, input: StandardInput = {}): Promise<StandardRow> => {
    const { row, query } = standardInsert(input);
    await client.query(query);
    return row;
};

export type LotBounds = readonly [lotMin: number, lotMax: number | null];
export type RangeRow = { id: string; lot_min: number; lot_max: number | null };

/** `count` contiguous ranges from lot 2, five lots wide; the last one is open. */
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

/** The publish transition of the service: status, number, actor, and time in one update. */
export const publishUpdate = (standardId: string, versionNumber: number, input: PublishInput = {}): SqlQuery => sql`
    UPDATE "qc_sampling_standards"
       SET "status" = 'PUBLISHED',
           "version_number" = ${input.version_number === undefined ? versionNumber : input.version_number},
           "published_by" = ${input.published_by === undefined ? SAMPLING_FIXTURE_ACTOR : input.published_by},
           "published_at" = ${input.published_at === false ? null : PUBLISHED_AT},
           "version" = "version" + 1
     WHERE "id" = ${standardId}`;

/** A draft with a contiguous matrix, published through the transition. */
export const insertPublishedStandard = async (
    client: Client,
    versionNumber: number,
    input: { slug?: string; bounds?: readonly LotBounds[] } = {},
): Promise<StandardRow & { ranges: RangeRow[] }> => {
    const standard = await insertStandard(client, { ...(input.slug && { slug: input.slug }) });
    const ranges = await insertMatrix(client, standard.id, input.bounds ?? contiguousBounds(2));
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
    event_type?: "CREATED" | "UPDATED" | "PUBLISHED" | "DELETED";
    standard?: StandardRow;
    idempotency_scope?: string;
    idempotency_key?: string;
    before_state?: object | null;
    after_state?: object | null;
};

/** One event row. By default a valid CREATED event: `after_state` only (data.md → Data rules). */
export const eventInsert = (input: EventInput = {}): SqlQuery => {
    const standard = input.standard ?? { id: crypto.randomUUID(), slug: "qcs-event-standard" };
    const before = input.before_state === undefined ? null : input.before_state;
    const after = input.after_state === undefined ? { status: "DRAFT" } : input.after_state;
    return sql`
        INSERT INTO "qc_sampling_standard_events"
          ("id", "event_type", "standard_id", "standard_slug", "actor_id", "actor_email", "idempotency_scope",
           "idempotency_key", "request_hash", "before_state", "after_state", "result")
        VALUES (${crypto.randomUUID()}, ${input.event_type ?? "CREATED"}, ${standard.id}, ${standard.slug},
                ${SAMPLING_FIXTURE_ACTOR_ID}, ${SAMPLING_FIXTURE_ACTOR}, ${input.idempotency_scope ?? `create:${SAMPLING_FIXTURE_ACTOR_ID}`},
                ${input.idempotency_key ?? crypto.randomUUID()}, ${"a".repeat(64)},
                ${before === null ? null : JSON.stringify(before)}, ${after === null ? null : JSON.stringify(after)},
                ${JSON.stringify({ slug: standard.slug })})`;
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
    rm_id: string;
};

/**
 * One quality decision without a plan row, on a PO of `seedTrackingPo` (tracking.read.test.ts:141-154):
 * a legacy receipt on the destination warehouse of the PO, a lot on its own QC warehouse with that receipt
 * item (`seedCountCorrection`), then one decision row of that lot. Its cleanup is `cleanupQcRows`, then
 * `cleanupTracking`, then `cleanupQcCoverageWarehouses` (plan N2, T9.16).
 */
export const seedDecisionFixture = async (): Promise<DecisionFixture> => {
    const tag = crypto.randomUUID().slice(0, 8);
    const po = await seedTrackingPo({ quantities: [100] });
    const receipt = await seedLegacyReceipt(po, [{ item_index: 0, qty: 100 }]);
    const target: CoverageReceiptTarget = {
        po_id: po.po_id,
        po_item_id: po.po_item_ids[0]!,
        rm_id: po.rm_ids[0]!,
        destination_warehouse_id: po.warehouse_id,
        receipt_id: receipt.receipt_id,
        receipt_item_id: receipt.items[0]!.id,
        received_qty: 100,
    };
    const seeded = await seedCountCorrection(target, 90, tag);
    const lot = await prisma.qCLot.findUniqueOrThrow({ where: { id: seeded.lot_id }, select: { qc_warehouse_id: true } });
    const order = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id: po.po_id }, select: { supplier_id: true } });
    const decision = await prisma.qCDecision.create({
        data: {
            slug: `qcs-decision-${tag}`,
            incoming_id: seeded.incoming_id,
            lot_id: seeded.lot_id,
            good_qty: 90,
            reject_qty: 0,
            posting_group_id: crypto.randomUUID(),
            occurred_on: new Date(),
            created_by: SAMPLING_FIXTURE_ACTOR,
            created_by_id: SAMPLING_FIXTURE_ACTOR_ID,
        },
    });
    return {
        po_id: po.po_id,
        receipt_id: receipt.receipt_id,
        correction_id: seeded.correction_id,
        incoming_id: seeded.incoming_id,
        lot_id: seeded.lot_id,
        decision_id: decision.id,
        qc_warehouse_id: lot.qc_warehouse_id,
        destination_warehouse_id: po.warehouse_id,
        supplier_id: order.supplier_id,
        rm_id: po.rm_ids[0]!,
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
