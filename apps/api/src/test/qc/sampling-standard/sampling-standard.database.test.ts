import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import type { Client } from "pg";
import { cleanupTracking } from "../../purchase/tracking/tracking.fixture.js";
import { cleanupQcCoverageWarehouses, cleanupQcRows } from "../qc.fixture.js";
import {
    checkViolation,
    connectTestClient,
    contiguousBounds,
    eventInsert,
    foreignKeyViolation,
    insertCells,
    insertDraftWithMatrix,
    insertMatrix,
    insertPublishedStandard,
    insertRanges,
    insertStandard,
    planInsert,
    probe,
    publishUpdate,
    samplingState,
    seedDecisionFixture,
    sql,
    standardInsert,
    standardStatus,
    uniqueViolation,
    validPlan,
    type DecisionFixture,
    type EventInput,
    type InspectionLevel,
    type LotBounds,
    type PlanValues,
    type StandardInput,
} from "./sampling-standard.fixture.js";

// bun run --cwd apps/api test src/test/qc/sampling-standard/sampling-standard.database.test.ts
// Cases T9.1 to T9.14 of docs/plans/2026-12-04-qc-sampling-standard.md (AB1, AB10, AB12, AB14).
// Each test runs in one transaction that rolls back; each refused statement runs in a savepoint (L480).
// Each case asserts the SQLSTATE and the constraint or guard rule name of data.md. The only committed rows
// are the decision of seedDecisionFixture, which a plan row needs.

const RULE = {
    readCommitted: "qc_sampling_read_committed",
    insertAsDraft: "qc_sampling_standards_insert_as_draft",
    publishedFrozen: "qc_sampling_standards_published_frozen",
    publishRanges: "qc_sampling_standards_publish_ranges",
    parentMove: "qc_sampling_matrix_parent_move",
    draftParent: "qc_sampling_matrix_draft_parent",
    planFrozen: "qc_decision_sampling_plans_frozen",
    appendOnly: "qc_sampling_standard_events_append_only",
    planPublishedStandard: "qc_decision_sampling_plans_published_standard",
} as const;

let db: Client;
let decision: DecisionFixture;

beforeAll(async () => {
    db = await connectTestClient();
    decision = await seedDecisionFixture();
});

afterAll(async () => {
    await db.end();
    await cleanupQcRows();
    await cleanupTracking();
    await cleanupQcCoverageWarehouses();
});

beforeEach(async () => {
    await db.query(sql`BEGIN`);
});

afterEach(async () => {
    await db.query(sql`ROLLBACK`);
});

const rowJson = async (table: "qc_sampling_standards" | "qc_decision_sampling_plans" | "qc_sampling_standard_events", id: string): Promise<string | null> => {
    const query = {
        qc_sampling_standards: sql`SELECT row_to_json(t)::text AS "row" FROM "qc_sampling_standards" t WHERE t."id" = ${id}`,
        qc_decision_sampling_plans: sql`SELECT row_to_json(t)::text AS "row" FROM "qc_decision_sampling_plans" t WHERE t."decision_id" = ${id}`,
        qc_sampling_standard_events: sql`SELECT row_to_json(t)::text AS "row" FROM "qc_sampling_standard_events" t WHERE t."id" = ${id}`,
    }[table];
    const { rows } = await db.query<{ row: string }>(query);
    return rows[0]?.row ?? null;
};

const cellUpdate = (rangeId: string, level: InspectionLevel, ac: number) =>
    sql`UPDATE "qc_sampling_cells" SET "ac" = ${ac} WHERE "range_id" = ${rangeId} AND "level" = ${level}`;

describe("T9.1 insert guard", () => {
    test("T9.1 an insert as PUBLISHED is refused by the insert guard", async () => {
        const { query } = standardInsert({ status: "PUBLISHED", version_number: 1, published_by: "kepala-qc@test.local", published: true });
        const before = await samplingState(db);

        expect(await probe(db, query)).toMatchObject(checkViolation(RULE.insertAsDraft));
        expect(await samplingState(db)).toBe(before);
    });
});

describe("T9.2 one draft", () => {
    test("T9.2 a second draft is refused with 23505 on the partial unique index", async () => {
        await insertStandard(db);

        expect(await probe(db, standardInsert().query)).toMatchObject(uniqueViolation("qc_sampling_standards_one_draft_key"));
    });

    test("T9.2 a draft beside two published versions passes", async () => {
        await insertPublishedStandard(db, 1);
        await insertPublishedStandard(db, 2);

        expect(await probe(db, standardInsert().query)).toBeNull();
    });
});

describe("T9.3 published guard (AB1)", () => {
    const cases = [
        { name: "an update of a header field", query: (id: string) => sql`UPDATE "qc_sampling_standards" SET "notes" = 'diubah' WHERE "id" = ${id}` },
        {
            name: "an update of status back to DRAFT",
            query: (id: string) => sql`
                UPDATE "qc_sampling_standards"
                   SET "status" = 'DRAFT', "version_number" = NULL, "published_by" = NULL, "published_at" = NULL
                 WHERE "id" = ${id}`,
        },
        { name: "a delete", query: (id: string) => sql`DELETE FROM "qc_sampling_standards" WHERE "id" = ${id}` },
    ];

    for (const row of cases) {
        test(`T9.3 ${row.name} of a published version is refused; the row does not change`, async () => {
            const published = await insertPublishedStandard(db, 1);
            const before = await rowJson("qc_sampling_standards", published.id);

            expect(await probe(db, row.query(published.id))).toMatchObject(checkViolation(RULE.publishedFrozen));
            expect(await rowJson("qc_sampling_standards", published.id)).toBe(before);
            expect(before).not.toBeNull();
        });
    }
});

describe("T9.4 matrix guard under a published standard (AB1)", () => {
    type Published = Awaited<ReturnType<typeof insertPublishedStandard>>;
    const cases: Array<{ name: string; query: (published: Published) => ReturnType<typeof sql> }> = [
        {
            name: "an insert of a range",
            query: (p) => sql`INSERT INTO "qc_sampling_ranges" ("id", "standard_id", "lot_min", "lot_max") VALUES (${crypto.randomUUID()}, ${p.id}, 500, 600)`,
        },
        { name: "an update of a range", query: (p) => sql`UPDATE "qc_sampling_ranges" SET "lot_max" = 5 WHERE "id" = ${p.ranges[0]!.id}` },
        { name: "a delete of a range", query: (p) => sql`DELETE FROM "qc_sampling_ranges" WHERE "id" = ${p.ranges[0]!.id}` },
        // A published range holds all seven levels, so a new cell repeats a level. The BEFORE ROW guard runs
        // before the primary key check, so the refusal names the guard.
        {
            name: "an insert of a cell",
            query: (p) => sql`INSERT INTO "qc_sampling_cells" ("range_id", "level", "sample_size", "ac") VALUES (${p.ranges[1]!.id}, 'III', 5, 0)`,
        },
        { name: "an update of a cell", query: (p) => cellUpdate(p.ranges[0]!.id, "S1", 1) },
        { name: "a delete of a cell", query: (p) => sql`DELETE FROM "qc_sampling_cells" WHERE "range_id" = ${p.ranges[0]!.id} AND "level" = 'S1'` },
    ];

    for (const row of cases) {
        test(`T9.4 ${row.name} under a published standard is refused by the matrix guard; nothing changes`, async () => {
            const published = await insertPublishedStandard(db, 1);
            const before = await samplingState(db);

            expect(await probe(db, row.query(published))).toMatchObject(checkViolation(RULE.draftParent));
            expect(await samplingState(db)).toBe(before);
        });
    }
});

describe("T9.5 parent move (N1)", () => {
    test("T9.5 a cell update of range_id to another range of the same draft is refused by the move rule", async () => {
        const draft = await insertDraftWithMatrix(db);
        const [first, second] = [draft.ranges[0]!, draft.ranges[1]!];
        // The target range has no S1 cell, so the moved row breaks no other rule.
        await db.query(sql`DELETE FROM "qc_sampling_cells" WHERE "range_id" = ${second.id} AND "level" = 'S1'`);

        const moved = sql`UPDATE "qc_sampling_cells" SET "range_id" = ${second.id} WHERE "range_id" = ${first.id} AND "level" = 'S1'`;

        expect(await probe(db, moved)).toMatchObject(checkViolation(RULE.parentMove));
    });

    test("T9.5 a range update of standard_id to a published standard is refused by the move rule, not the status rule", async () => {
        const published = await insertPublishedStandard(db, 1);
        const draft = await insertDraftWithMatrix(db);

        const moved = sql`UPDATE "qc_sampling_ranges" SET "standard_id" = ${published.id} WHERE "id" = ${draft.ranges[0]!.id}`;

        expect(await probe(db, moved)).toMatchObject(checkViolation(RULE.parentMove));
    });

    test("T9.5 control: an update of lot_max of the same range passes", async () => {
        const draft = await insertDraftWithMatrix(db);

        expect(await probe(db, sql`UPDATE "qc_sampling_ranges" SET "lot_max" = 5 WHERE "id" = ${draft.ranges[0]!.id}`)).toBeNull();
    });

    test("T9.5 control: an update of ac of the same cell passes", async () => {
        const draft = await insertDraftWithMatrix(db);

        expect(await probe(db, cellUpdate(draft.ranges[0]!.id, "S1", 1))).toBeNull();
    });
});

describe("T9.6 publish guard (AB10)", () => {
    const refused: Array<{ name: string; bounds: readonly LotBounds[]; sixCells?: boolean; message: string }> = [
        { name: "no range", bounds: [], message: "has 0 ranges" },
        { name: "a gap (2–8, 10–15)", bounds: [[2, 8], [10, 15], [16, null]], message: "must be contiguous" },
        { name: "an overlap (2–8, 8–15)", bounds: [[2, 8], [8, 15], [16, null]], message: "must be contiguous" },
        { name: "a closed last range", bounds: [[2, 8], [9, 15]], message: "must be contiguous" },
        { name: "an open range that is not the last", bounds: [[2, 8], [9, null], [20, null]], message: "must be contiguous" },
        { name: "a range with six cells", bounds: [[2, 8], [9, null]], sixCells: true, message: "do not have seven cells" },
        { name: "51 ranges", bounds: contiguousBounds(51), message: "has 51 ranges" },
    ];

    for (const row of refused) {
        test(`T9.6 a publish with ${row.name} is refused by the publish guard; the standard stays a draft`, async () => {
            const draft = await insertStandard(db);
            const ranges = await insertRanges(db, draft.id, row.bounds);
            await insertCells(db, ranges.map((range) => range.id));
            if (row.sixCells) await db.query(sql`DELETE FROM "qc_sampling_cells" WHERE "range_id" = ${ranges[0]!.id} AND "level" = 'III'`);

            const result = await probe(db, publishUpdate(draft.id, 1));

            expect(result).toMatchObject(checkViolation(RULE.publishRanges));
            expect(result?.message).toContain(row.message);
            expect(await standardStatus(db, draft.id)).toBe("DRAFT");
        });
    }

    for (const count of [1, 50]) {
        test(`T9.6 a publish with ${count} contiguous range${count === 1 ? "" : "s"} passes`, async () => {
            const draft = await insertStandard(db);
            await insertMatrix(db, draft.id, contiguousBounds(count));

            expect(await probe(db, publishUpdate(draft.id, 1))).toBeNull();
        });
    }
});

describe("T9.7 standard CHECK rules", () => {
    const refusedInserts: Array<{ name: string; input: StandardInput; constraint: string }> = [
        { name: "a draft with a version_number", input: { version_number: 1 }, constraint: "qc_sampling_standards_draft_fields_check" },
        { name: "a draft with published_by", input: { published_by: "kepala-qc@test.local" }, constraint: "qc_sampling_standards_draft_fields_check" },
        { name: "a draft with published_at", input: { published: true }, constraint: "qc_sampling_standards_draft_fields_check" },
        { name: "aql 0", input: { aql: "0" }, constraint: "qc_sampling_standards_aql_check" },
        { name: "aql above 1.000", input: { aql: "1000.001" }, constraint: "qc_sampling_standards_aql_check" },
        { name: "full_inspection_limit −1", input: { full_inspection_limit: -1 }, constraint: "qc_sampling_standards_full_inspection_limit_check" },
        { name: "full_inspection_limit 1.000.001", input: { full_inspection_limit: 1_000_001 }, constraint: "qc_sampling_standards_full_inspection_limit_check" },
    ];

    for (const row of refusedInserts) {
        test(`T9.7 ${row.name} is refused with 23514 ${row.constraint}`, async () => {
            expect(await probe(db, standardInsert(row.input).query)).toMatchObject(checkViolation(row.constraint));
        });
    }

    const refusedPublishes: Array<{ name: string; draft: StandardInput; publish: Parameters<typeof publishUpdate>[2] }> = [
        { name: "an empty document_code", draft: { document_code: "" }, publish: {} },
        { name: "a document_code of one tab", draft: { document_code: "\t" }, publish: {} },
        { name: "an empty revision", draft: { revision: "" }, publish: {} },
        { name: "a revision of one line break", draft: { revision: "\n" }, publish: {} },
        { name: "no version_number", draft: {}, publish: { version_number: null } },
        { name: "no published_by", draft: {}, publish: { published_by: null } },
        { name: "no published_at", draft: {}, publish: { published_at: false } },
    ];

    for (const row of refusedPublishes) {
        test(`T9.7 a publish with ${row.name} on a matrix that passes the publish guard is refused with 23514 qc_sampling_standards_published_fields_check`, async () => {
            const draft = await insertStandard(db, row.draft);
            await insertMatrix(db, draft.id, contiguousBounds(2));

            expect(await probe(db, publishUpdate(draft.id, 1, row.publish))).toMatchObject(
                checkViolation("qc_sampling_standards_published_fields_check"),
            );
            expect(await standardStatus(db, draft.id)).toBe("DRAFT");
        });
    }

    test("T9.7 control: the complete publish passes", async () => {
        const draft = await insertStandard(db);
        await insertMatrix(db, draft.id, contiguousBounds(2));

        expect(await probe(db, publishUpdate(draft.id, 1))).toBeNull();
    });

    const passingInserts: Array<{ name: string; input: StandardInput }> = [
        { name: "aql 1.000", input: { aql: "1000" } },
        { name: "full_inspection_limit 0", input: { full_inspection_limit: 0 } },
        { name: "full_inspection_limit 1.000.000", input: { full_inspection_limit: 1_000_000 } },
    ];

    for (const row of passingInserts) {
        test(`T9.7 control: a draft with ${row.name} passes`, async () => {
            expect(await probe(db, standardInsert(row.input).query)).toBeNull();
        });
    }
});

describe("T9.8 range and cell CHECK rules", () => {
    const rangeInsert = (standardId: string, lotMin: number, lotMax: number | null) =>
        sql`INSERT INTO "qc_sampling_ranges" ("id", "standard_id", "lot_min", "lot_max") VALUES (${crypto.randomUUID()}, ${standardId}, ${lotMin}, ${lotMax})`;
    const cellInsert = (rangeId: string, sampleSize: number, ac: number) =>
        sql`INSERT INTO "qc_sampling_cells" ("range_id", "level", "sample_size", "ac") VALUES (${rangeId}, 'S1', ${sampleSize}, ${ac})`;

    const rangeRows: Array<{ name: string; bounds: LotBounds; constraint: string | null }> = [
        { name: "lot_min 0", bounds: [0, 5], constraint: "qc_sampling_ranges_lot_bounds_check" },
        { name: "lot_max below lot_min", bounds: [100, 99], constraint: "qc_sampling_ranges_lot_bounds_check" },
        { name: "lot_max 1.000.000.001", bounds: [100, 1_000_000_001], constraint: "qc_sampling_ranges_lot_bounds_check" },
        { name: "lot_min 1.000.000.001 on an open range", bounds: [1_000_000_001, null], constraint: "qc_sampling_ranges_lot_bounds_check" },
        { name: "control: lot_min 1", bounds: [1, null], constraint: null },
        { name: "control: lot_max equal to lot_min", bounds: [100, 100], constraint: null },
        { name: "control: lot_max 1.000.000.000", bounds: [100, 1_000_000_000], constraint: null },
        { name: "control: lot_min 1.000.000.000 on an open range", bounds: [1_000_000_000, null], constraint: null },
    ];

    for (const row of rangeRows) {
        test(`T9.8 range ${row.name} ${row.constraint ? `is refused with 23514 ${row.constraint}` : "passes"}`, async () => {
            const draft = await insertStandard(db);
            await insertRanges(db, draft.id, [[2, 8]]);

            const result = await probe(db, rangeInsert(draft.id, row.bounds[0], row.bounds[1]));

            if (row.constraint) expect(result).toMatchObject(checkViolation(row.constraint));
            else expect(result).toBeNull();
        });
    }

    const cellRows: Array<{ name: string; sampleSize: number; ac: number; constraint: string | null }> = [
        { name: "sample_size 0", sampleSize: 0, ac: 0, constraint: "qc_sampling_cells_sample_size_check" },
        { name: "sample_size 1.000.001", sampleSize: 1_000_001, ac: 0, constraint: "qc_sampling_cells_sample_size_check" },
        { name: "ac −1", sampleSize: 2, ac: -1, constraint: "qc_sampling_cells_ac_check" },
        { name: "ac equal to sample_size", sampleSize: 3, ac: 3, constraint: "qc_sampling_cells_ac_check" },
        { name: "control: sample_size 1", sampleSize: 1, ac: 0, constraint: null },
        { name: "control: sample_size 1.000.000", sampleSize: 1_000_000, ac: 0, constraint: null },
        { name: "control: ac 0", sampleSize: 2, ac: 0, constraint: null },
    ];

    for (const row of cellRows) {
        test(`T9.8 cell ${row.name} ${row.constraint ? `is refused with 23514 ${row.constraint}` : "passes"}`, async () => {
            const draft = await insertStandard(db);
            const [range] = await insertRanges(db, draft.id, [[2, 8]]);

            const result = await probe(db, cellInsert(range!.id, row.sampleSize, row.ac));

            if (row.constraint) expect(result).toMatchObject(checkViolation(row.constraint));
            else expect(result).toBeNull();
        });
    }
});

describe("T9.9 keys (23505)", () => {
    test("T9.9 a slug twice is refused on qc_sampling_standards_slug_key", async () => {
        const published = await insertPublishedStandard(db, 1);

        expect(await probe(db, standardInsert({ slug: published.slug }).query)).toMatchObject(uniqueViolation("qc_sampling_standards_slug_key"));
    });

    test("T9.9 a version_number twice is refused on qc_sampling_standards_version_number_key", async () => {
        await insertPublishedStandard(db, 1);
        const draft = await insertDraftWithMatrix(db);

        expect(await probe(db, publishUpdate(draft.id, 1))).toMatchObject(uniqueViolation("qc_sampling_standards_version_number_key"));
    });

    test("T9.9 one lot_min twice in a standard is refused on qc_sampling_ranges_standard_id_lot_min_key", async () => {
        const draft = await insertDraftWithMatrix(db);

        const duplicate = sql`INSERT INTO "qc_sampling_ranges" ("id", "standard_id", "lot_min", "lot_max") VALUES (${crypto.randomUUID()}, ${draft.id}, 2, 5)`;

        expect(await probe(db, duplicate)).toMatchObject(uniqueViolation("qc_sampling_ranges_standard_id_lot_min_key"));
    });

    test("T9.9 one level twice in a range is refused on qc_sampling_cells_pkey", async () => {
        const draft = await insertDraftWithMatrix(db);

        const duplicate = sql`INSERT INTO "qc_sampling_cells" ("range_id", "level", "sample_size", "ac") VALUES (${draft.ranges[0]!.id}, 'S1', 5, 0)`;

        expect(await probe(db, duplicate)).toMatchObject(uniqueViolation("qc_sampling_cells_pkey"));
    });

    test("T9.9 one idempotency scope and key twice is refused on qc_sampling_standard_events_idempotency_key", async () => {
        const key = crypto.randomUUID();
        await db.query(eventInsert({ idempotency_scope: "create:kepala-qc", idempotency_key: key }));

        expect(await probe(db, eventInsert({ idempotency_scope: "create:kepala-qc", idempotency_key: key }))).toMatchObject(
            uniqueViolation("qc_sampling_standard_events_idempotency_key"),
        );
    });

    test("T9.9 a second valid plan row for one decision_id is refused on qc_decision_sampling_plans_pkey", async () => {
        const published = await insertPublishedStandard(db, 1);
        await db.query(planInsert(decision.decision_id, validPlan(published.id)));

        expect(await probe(db, planInsert(decision.decision_id, validPlan(published.id)))).toMatchObject(
            uniqueViolation("qc_decision_sampling_plans_pkey"),
        );
    });
});

describe("T9.10 plan row CHECK rules", () => {
    const rows: Array<{ name: string; plan: Partial<PlanValues>; constraint: string | null }> = [
        { name: "lot_qty 0", plan: { lot_qty: "0" }, constraint: "qc_decision_sampling_plans_lot_qty_check" },
        { name: "lot_qty 100,50", plan: { lot_qty: "100.50" }, constraint: "qc_decision_sampling_plans_lot_qty_check" },
        { name: "lot_qty 1.000.000.000.000", plan: { lot_qty: "1000000000000" }, constraint: "qc_decision_sampling_plans_lot_qty_check" },
        { name: "sample_size 0", plan: { sample_size: 0 }, constraint: "qc_decision_sampling_plans_sample_size_check" },
        { name: "sample_size 1.000.001", plan: { sample_size: 1_000_001, lot_qty: "2000000" }, constraint: "qc_decision_sampling_plans_sample_size_check" },
        { name: "sample_size above lot_qty", plan: { sample_size: 6, lot_qty: "5" }, constraint: "qc_decision_sampling_plans_sample_size_check" },
        { name: "ac equal to sample_size", plan: { ac: 2, sample_size: 2 }, constraint: "qc_decision_sampling_plans_ac_check" },
        { name: "cell_ac equal to cell_sample_size", plan: { cell_ac: 2, cell_sample_size: 2 }, constraint: "qc_decision_sampling_plans_cell_check" },
        { name: "lot_max below lot_min", plan: { lot_min: 8, lot_max: 2 }, constraint: "qc_decision_sampling_plans_lot_bounds_check" },
        { name: "lot_min 0", plan: { lot_min: 0 }, constraint: "qc_decision_sampling_plans_lot_bounds_check" },
        { name: "lot_max 1.000.000.001", plan: { lot_max: 1_000_000_001 }, constraint: "qc_decision_sampling_plans_lot_bounds_check" },
        { name: "lot_min 1.000.000.001 with an empty lot_max", plan: { lot_min: 1_000_000_001, lot_max: null }, constraint: "qc_decision_sampling_plans_lot_bounds_check" },
        { name: "cell_sample_size 0", plan: { cell_sample_size: 0 }, constraint: "qc_decision_sampling_plans_cell_check" },
        { name: "cell_sample_size 1.000.001", plan: { cell_sample_size: 1_000_001 }, constraint: "qc_decision_sampling_plans_cell_check" },
        { name: "ac −1", plan: { ac: -1 }, constraint: "qc_decision_sampling_plans_ac_check" },
        { name: "cell_ac −1", plan: { cell_ac: -1 }, constraint: "qc_decision_sampling_plans_cell_check" },
        {
            name: "a full_inspection_reason with sample_size below lot_qty",
            plan: { full_inspection_reason: "LIMIT", sample_size: 2, lot_qty: "5" },
            constraint: "qc_decision_sampling_plans_full_inspection_reason_check",
        },
        {
            name: "no full_inspection_reason with sample_size equal to lot_qty",
            plan: { full_inspection_reason: null, sample_size: 5, lot_qty: "5" },
            constraint: "qc_decision_sampling_plans_full_inspection_reason_check",
        },
        {
            name: "control: lot_qty 1 with sample_size 1 and a reason",
            plan: { lot_qty: "1", sample_size: 1, ac: 0, full_inspection_reason: "LOT_NOT_ABOVE_SAMPLE" },
            constraint: null,
        },
        { name: "control: lot_qty 999.999.999.999", plan: { lot_qty: "999999999999" }, constraint: null },
        { name: "control: lot_min 1", plan: { lot_min: 1 }, constraint: null },
        { name: "control: lot_max 1.000.000.000", plan: { lot_max: 1_000_000_000 }, constraint: null },
        { name: "control: an empty lot_max", plan: { lot_max: null }, constraint: null },
        { name: "control: cell_sample_size 1", plan: { cell_sample_size: 1, cell_ac: 0 }, constraint: null },
        { name: "control: cell_sample_size 1.000.000", plan: { cell_sample_size: 1_000_000 }, constraint: null },
        { name: "control: ac 0", plan: { ac: 0 }, constraint: null },
        { name: "control: cell_ac 0", plan: { cell_ac: 0 }, constraint: null },
    ];

    for (const row of rows) {
        test(`T9.10 plan ${row.name} ${row.constraint ? `is refused with 23514 ${row.constraint}` : "passes"}`, async () => {
            const published = await insertPublishedStandard(db, 1);

            const result = await probe(db, planInsert(decision.decision_id, { ...validPlan(published.id), ...row.plan }));

            if (row.constraint) expect(result).toMatchObject(checkViolation(row.constraint));
            else expect(result).toBeNull();
        });
    }
});

describe("T9.11 foreign keys", () => {
    test("T9.11 a plan row with an unknown decision_id fails with 23503", async () => {
        const published = await insertPublishedStandard(db, 1);

        expect(await probe(db, planInsert(crypto.randomUUID(), validPlan(published.id)))).toMatchObject(
            foreignKeyViolation("qc_decision_sampling_plans_decision_id_fkey"),
        );
    });

    test("T9.11 a plan row with an unknown standard_id fails with 23503", async () => {
        expect(await probe(db, planInsert(decision.decision_id, validPlan(crypto.randomUUID())))).toMatchObject(
            foreignKeyViolation("qc_decision_sampling_plans_standard_id_fkey"),
        );
    });

    test("T9.11 a delete of a decision that has a plan row is refused (AB12)", async () => {
        const published = await insertPublishedStandard(db, 1);
        await db.query(planInsert(decision.decision_id, validPlan(published.id)));

        const result = await probe(db, sql`DELETE FROM "qc_decisions" WHERE "id" = ${decision.decision_id}`);

        // L369: a RESTRICT delete answers 23001 on newer PostgreSQL versions and 23503 on older ones.
        expect(["23001", "23503"]).toContain(result?.code ?? "");
        expect(result?.constraint).toBe("qc_decision_sampling_plans_decision_id_fkey");
        const { rows } = await db.query<{ total: number }>(sql`SELECT count(*)::int AS "total" FROM "qc_decisions" WHERE "id" = ${decision.decision_id}`);
        expect(rows[0]!.total).toBe(1);
    });

    test("T9.11 the catalog shows RESTRICT for both plan keys and CASCADE for the range and cell keys", async () => {
        const { rows } = await db.query<{ conname: string; confdeltype: string }>(sql`
            SELECT "conname", "confdeltype"::text AS "confdeltype" FROM pg_constraint
             WHERE "contype" = 'f'
               AND "conrelid" IN ('qc_decision_sampling_plans'::regclass, 'qc_sampling_ranges'::regclass, 'qc_sampling_cells'::regclass)
             ORDER BY "conname"`);

        expect(rows).toEqual([
            { conname: "qc_decision_sampling_plans_decision_id_fkey", confdeltype: "r" },
            { conname: "qc_decision_sampling_plans_standard_id_fkey", confdeltype: "r" },
            { conname: "qc_sampling_cells_range_id_fkey", confdeltype: "c" },
            { conname: "qc_sampling_ranges_standard_id_fkey", confdeltype: "c" },
        ]);
    });
});

describe("T9.12 frozen plan guard (AB12)", () => {
    const cases = [
        { name: "an update", query: (id: string) => sql`UPDATE "qc_decision_sampling_plans" SET "ac" = 1 WHERE "decision_id" = ${id}` },
        { name: "a delete", query: (id: string) => sql`DELETE FROM "qc_decision_sampling_plans" WHERE "decision_id" = ${id}` },
    ];

    for (const row of cases) {
        test(`T9.12 ${row.name} of a plan row is refused by the frozen plan guard; the row does not change`, async () => {
            const published = await insertPublishedStandard(db, 1);
            await db.query(planInsert(decision.decision_id, validPlan(published.id)));
            const before = await rowJson("qc_decision_sampling_plans", decision.decision_id);

            expect(await probe(db, row.query(decision.decision_id))).toMatchObject(checkViolation(RULE.planFrozen));
            expect(await rowJson("qc_decision_sampling_plans", decision.decision_id)).toBe(before);
            expect(before).not.toBeNull();
        });
    }
});

describe("T9.13 events (AB14)", () => {
    const stateRows: Array<{ name: string; input: EventInput }> = [
        { name: "CREATED with a before_state", input: { event_type: "CREATED", before_state: { status: "DRAFT" }, after_state: { status: "DRAFT" } } },
        { name: "UPDATED without a before_state", input: { event_type: "UPDATED", before_state: null, after_state: { status: "DRAFT" } } },
        { name: "DELETED with an after_state", input: { event_type: "DELETED", before_state: { status: "DRAFT" }, after_state: { status: "DRAFT" } } },
        { name: "PUBLISHED without an after_state", input: { event_type: "PUBLISHED", before_state: { status: "DRAFT" }, after_state: null } },
    ];

    for (const row of stateRows) {
        test(`T9.13 an event ${row.name} is refused with 23514 qc_sampling_standard_events_states_check`, async () => {
            expect(await probe(db, eventInsert(row.input))).toMatchObject(checkViolation("qc_sampling_standard_events_states_check"));
        });
    }

    const guardRows = [
        { name: "an update", query: (id: string) => sql`UPDATE "qc_sampling_standard_events" SET "result" = '{"slug":"diubah"}' WHERE "id" = ${id}` },
        { name: "a delete", query: (id: string) => sql`DELETE FROM "qc_sampling_standard_events" WHERE "id" = ${id}` },
    ];

    for (const row of guardRows) {
        test(`T9.13 ${row.name} of an event row is refused by the append-only guard; the stored result does not change`, async () => {
            await db.query(eventInsert());
            const { rows } = await db.query<{ id: string }>(sql`SELECT "id" FROM "qc_sampling_standard_events"`);
            const eventId = rows[0]!.id;
            const before = await rowJson("qc_sampling_standard_events", eventId);

            expect(await probe(db, row.query(eventId))).toMatchObject(checkViolation(RULE.appendOnly));
            expect(await rowJson("qc_sampling_standard_events", eventId)).toBe(before);
            expect(before).not.toBeNull();
        });
    }
});

describe("T9.14 guard probe (L036)", () => {
    test("T9.14 with the publish guard trigger disabled, the gap publish of T9.6 passes; so T9.6 sees the guard", async () => {
        const draft = await insertStandard(db);
        await insertMatrix(db, draft.id, [[2, 8], [10, 15], [16, null]]);
        expect(await probe(db, publishUpdate(draft.id, 1))).toMatchObject(checkViolation(RULE.publishRanges));

        // Inside this test transaction only: the ALTER TABLE rolls back with it (L214).
        await db.query(sql`SAVEPOINT guard_probe`);
        await db.query(sql`ALTER TABLE "qc_sampling_standards" DISABLE TRIGGER "qc_sampling_standards_state_guard"`);
        const withoutGuard = await probe(db, publishUpdate(draft.id, 1));
        await db.query(sql`ROLLBACK TO SAVEPOINT guard_probe`);

        expect(withoutGuard).toBeNull();
        const { rows } = await db.query<{ enabled: string }>(sql`
            SELECT "tgenabled"::text AS "enabled" FROM pg_trigger
             WHERE "tgrelid" = 'qc_sampling_standards'::regclass AND "tgname" = 'qc_sampling_standards_state_guard'`);
        expect(rows).toEqual([{ enabled: "O" }]);
    });
});

describe("T50.1 a plan row names a published version only (QA Q4, F8)", () => {
    test("T50.1 a plan row that names a draft is refused by the published standard guard; no row is stored", async () => {
        const draft = await insertDraftWithMatrix(db);

        expect(await probe(db, planInsert(decision.decision_id, validPlan(draft.id)))).toMatchObject(checkViolation(RULE.planPublishedStandard));
        expect(await rowJson("qc_decision_sampling_plans", decision.decision_id)).toBeNull();
    });
});
