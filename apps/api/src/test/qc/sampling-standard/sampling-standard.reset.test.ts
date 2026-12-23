import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import type { Client } from "pg";
import prisma from "../../../config/prisma.js";
import { isPrismaForeignKeyError } from "../../../lib/prisma-errors.js";
import { cleanupTracking } from "../../purchase/tracking/tracking.fixture.js";
import { resetDatabase, TEST_STAFF_ID } from "../../setup.js";
import {
    cleanupQcCoverageWarehouses,
    cleanupQcRows,
    fullInspectionRows,
    seedCountBoxes,
    seedCountNotification,
    seedDestructiveSpecialTests,
    seedFullInspectionOrders,
    specialTestRows,
} from "../qc.fixture.js";
import {
    commitSamplingGraph,
    connectTestClient,
    seedDecisionFixture,
    sql,
    validPlan,
    type DecisionFixture,
} from "./sampling-standard.fixture.js";

// bun run --cwd apps/api test src/test/qc/sampling-standard/sampling-standard.reset.test.ts
// Cases T9.15 and T9.16 of docs/plans/2026-12-04-qc-sampling-standard.md (plan note N2, L462).
// The sampling guards refuse a row delete, and a plan row restricts its decision. So the global reset and
// cleanupQcRows truncate the five sampling tables before the decision delete, inside their transaction.
// A scoped cleanup (cleanupTracking) never truncates: a plan row of its decisions must fail it.

let client: Client;
// Each graph publishes its own version number, so a graph left by a failed case never blocks the next one.
let nextVersionNumber = 1;

/** A BEFORE DELETE trigger on qc_incomings that raises: the reset fails after its truncate (T9.15). */
const addRefusingTrigger = async (): Promise<void> => {
    await client.query(sql`
        CREATE FUNCTION "qcs_reset_probe_refuse"() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
          RAISE EXCEPTION 'qcs_reset_probe: a delete of qc_incomings fails after the truncate';
        END;
        $$`);
    await client.query(sql`
        CREATE TRIGGER "qcs_reset_probe_refuse" BEFORE DELETE ON "qc_incomings"
        FOR EACH ROW EXECUTE FUNCTION "qcs_reset_probe_refuse"()`);
};

const dropRefusingTrigger = async (): Promise<void> => {
    await client.query(sql`DROP TRIGGER IF EXISTS "qcs_reset_probe_refuse" ON "qc_incomings"`);
    await client.query(sql`DROP FUNCTION IF EXISTS "qcs_reset_probe_refuse"()`);
};

const samplingCounts = async () => ({
    standards: await prisma.qCSamplingStandard.count(),
    ranges: await prisma.qCSamplingRange.count(),
    cells: await prisma.qCSamplingCell.count(),
    plans: await prisma.qCDecisionSamplingPlan.count(),
    events: await prisma.qCSamplingStandardEvent.count(),
    decisions: await prisma.qCDecision.count(),
});

const EMPTY = { standards: 0, ranges: 0, cells: 0, plans: 0, events: 0, decisions: 0 };
// One published standard with the 15 ISO ranges of seven cells (BR4), one event, one decision with its plan row.
const GRAPH = { standards: 1, ranges: 15, cells: 105, plans: 1, events: 1, decisions: 1 };

/** The rows of one graph by id: every one of them must stay after a failed call. */
const graphRows = async (fixture: DecisionFixture, standardId: string) => ({
    standard: await prisma.qCSamplingStandard.count({ where: { id: standardId, status: "PUBLISHED" } }),
    ranges: await prisma.qCSamplingRange.count({ where: { standard_id: standardId } }),
    cells: await prisma.qCSamplingCell.count({ where: { range: { standard_id: standardId } } }),
    event: await prisma.qCSamplingStandardEvent.count({ where: { standard_id: standardId } }),
    plan: await prisma.qCDecisionSamplingPlan.count({ where: { decision_id: fixture.decision_id, standard_id: standardId } }),
    decision: await prisma.qCDecision.count({ where: { id: fixture.decision_id } }),
});

const GRAPH_ROWS = { standard: 1, ranges: 15, cells: 105, event: 1, plan: 1, decision: 1 };

/** Every row that seedDecisionFixture wrote, by id. */
const fixtureRows = async (fixture: DecisionFixture) => ({
    po: await prisma.purchaseOrder.count({ where: { id: fixture.po_id } }),
    receipt: await prisma.purchaseReceipt.count({ where: { id: fixture.receipt_id } }),
    correction: await prisma.purchaseReceiptQuantityCorrection.count({ where: { id: fixture.correction_id } }),
    incoming: await prisma.qCIncoming.count({ where: { id: fixture.incoming_id } }),
    lot: await prisma.qCLot.count({ where: { id: fixture.lot_id } }),
    decision: await prisma.qCDecision.count({ where: { id: fixture.decision_id } }),
    qc_warehouse: await prisma.warehouse.count({ where: { id: fixture.qc_warehouse_id } }),
    destination_warehouse: await prisma.warehouse.count({ where: { id: fixture.destination_warehouse_id } }),
    supplier: await prisma.supplier.count({ where: { id: fixture.supplier_id } }),
    item: await prisma.item.count({ where: { id: fixture.item_id } }),
});

const FIXTURE_PRESENT = {
    po: 1, receipt: 1, correction: 1, incoming: 1, lot: 1, decision: 1, qc_warehouse: 1, destination_warehouse: 1, supplier: 1, item: 1,
};
const FIXTURE_GONE = {
    po: 0, receipt: 0, correction: 0, incoming: 0, lot: 0, decision: 0, qc_warehouse: 0, destination_warehouse: 0, supplier: 0, item: 0,
};

const seedGraph = async (): Promise<{ fixture: DecisionFixture; standardId: string }> => {
    const fixture = await seedDecisionFixture();
    const standard = await commitSamplingGraph(client, fixture.decision_id, nextVersionNumber);
    nextVersionNumber += 1;
    return { fixture, standardId: standard.id };
};

const failureOf = (call: Promise<void>): Promise<unknown> => call.then(() => null, (error: unknown) => error);

beforeAll(async () => {
    client = await connectTestClient();
});

afterAll(async () => {
    await client.end();
});

afterEach(async () => {
    await dropRefusingTrigger();
    await cleanupQcRows();
    await cleanupTracking();
    await cleanupQcCoverageWarehouses();
});

describe("T9.16 start state", () => {
    test("T9.16 the file finds no row in qc_sampling_standards after the preload reset", async () => {
        expect(await prisma.qCSamplingStandard.count()).toBe(0);
    });
});

describe("T9.15 resetDatabase()", () => {
    test("T9.15 resetDatabase() leaves the five sampling tables and qc_decisions empty", async () => {
        await seedGraph();
        expect(await samplingCounts()).toEqual(GRAPH);

        await resetDatabase();

        expect(await samplingCounts()).toEqual(EMPTY);
    });

    test("T9.15 resetDatabase() that fails after the truncate keeps every row of the graph; without the failure it passes", async () => {
        const { fixture, standardId } = await seedGraph();
        await addRefusingTrigger();

        let failure: unknown;
        try {
            failure = await failureOf(resetDatabase());
        } finally {
            await dropRefusingTrigger();
        }

        expect(String(failure)).toContain("qcs_reset_probe");
        expect(await graphRows(fixture, standardId)).toEqual(GRAPH_ROWS);
        expect(await samplingCounts()).toEqual(GRAPH);
        expect(await prisma.qCIncoming.count({ where: { id: fixture.incoming_id } })).toBe(1);

        await resetDatabase();

        expect(await samplingCounts()).toEqual(EMPTY);
    });
});

describe("T9.15 cleanupQcRows()", () => {
    test("T9.15 cleanupQcRows() leaves the five sampling tables and qc_decisions empty", async () => {
        await seedGraph();
        expect(await samplingCounts()).toEqual(GRAPH);

        await cleanupQcRows();

        expect(await samplingCounts()).toEqual(EMPTY);
    });

    test("T9.15 cleanupQcRows() that fails after the truncate keeps every row of the graph; without the failure it passes", async () => {
        const { fixture, standardId } = await seedGraph();
        await addRefusingTrigger();

        let failure: unknown;
        try {
            failure = await failureOf(cleanupQcRows());
        } finally {
            await dropRefusingTrigger();
        }

        expect(String(failure)).toContain("qcs_reset_probe");
        expect(await graphRows(fixture, standardId)).toEqual(GRAPH_ROWS);
        expect(await samplingCounts()).toEqual(GRAPH);
        expect(await prisma.qCIncoming.count({ where: { id: fixture.incoming_id } })).toBe(1);

        await cleanupQcRows();

        expect(await samplingCounts()).toEqual(EMPTY);
    });
});

// T10 of docs/plans/2026-12-21-qc-special-test.md (N6, L290, L462): the graph adds two destructive special tests of its decision,
// one Goods Issue POSTED and one REVERSED. A special test restricts its version and its decision, so both resets truncate it
// with the Goods Issue chain inside their transaction: a reset that fails after that truncate keeps every row.
describe("T10 resets of a graph with two destructive special tests", () => {
    const SPECIAL_SEEDED = {
        special_tests: 2, posted_issues: 1, reversed_issues: 1, issue_items: 2, lots: 1, lots_with_special_samples: 1, decisions: 1,
    };
    const SPECIAL_EMPTY = {
        special_tests: 0, posted_issues: 0, reversed_issues: 0, issue_items: 0, lots: 0, lots_with_special_samples: 0, decisions: 0,
    };
    const resets = [
        { name: "resetDatabase()", reset: resetDatabase },
        { name: "cleanupQcRows()", reset: cleanupQcRows },
    ];

    for (const { name, reset } of resets) {
        test(`T10 ${name} that fails after the truncate keeps both special tests and their Goods Issues; without the failure it empties them`, async () => {
            const { fixture, standardId } = await seedGraph();
            await seedDestructiveSpecialTests(fixture, validPlan(standardId));
            expect(await specialTestRows()).toEqual(SPECIAL_SEEDED);
            await addRefusingTrigger();

            let failure: unknown;
            try {
                failure = await failureOf(reset());
            } finally {
                await dropRefusingTrigger();
            }

            expect(String(failure)).toContain("qcs_reset_probe");
            expect(await specialTestRows()).toEqual(SPECIAL_SEEDED);
            expect(await graphRows(fixture, standardId)).toEqual(GRAPH_ROWS);

            await reset();

            expect(await specialTestRows()).toEqual(SPECIAL_EMPTY);
            expect(await samplingCounts()).toEqual(EMPTY);
        });
    }
});

// T10 of docs/plans/2026-12-22-qc-full-inspection.md (N8, L290): both resets truncate the full inspection orders inside their
// transaction, so a reset that fails after that truncate keeps every order.
describe("T10 resets of a lot with a full inspection order of each check", () => {
    const ORDERS_SEEDED = { count_orders: 1, decision_orders: 1, held_counts: 1, held_decisions: 1, lots: 1 };
    const ORDERS_EMPTY = { count_orders: 0, decision_orders: 0, held_counts: 0, held_decisions: 0, lots: 0 };

    for (const { name, reset } of [{ name: "resetDatabase()", reset: resetDatabase }, { name: "cleanupQcRows()", reset: cleanupQcRows }]) {
        test(`T10 ${name} that fails after the truncate keeps both orders; without the failure it empties them`, async () => {
            await seedFullInspectionOrders(await seedDecisionFixture());
            await addRefusingTrigger();

            let failure: unknown;
            try {
                failure = await failureOf(reset());
            } finally {
                await dropRefusingTrigger();
            }

            expect(String(failure)).toContain("qcs_reset_probe");
            expect(await fullInspectionRows()).toEqual(ORDERS_SEEDED);

            await reset();

            expect(await fullInspectionRows()).toEqual(ORDERS_EMPTY);
        });
    }
});

// docs/plans/2026-12-16-qc-lot-quantity.md N11: the rows of a count from boxes refuse a delete and restrict their count.
describe("the rows of a count from boxes", () => {
    const seedCount = async () => {
        const fixture = await seedDecisionFixture();
        const count = await prisma.qCCount.findFirstOrThrow({ where: { lot_id: fixture.lot_id }, select: { id: true } });
        await seedCountNotification({ count_id: count.id, po_id: fixture.po_id, account_id: TEST_STAFF_ID });
        return { fixture, countId: count.id };
    };

    test("cleanupQcRows() removes a count with its baris isi, its baris temuan, and its notification", async () => {
        const { countId } = await seedCount();
        await seedCountBoxes(countId);

        await cleanupQcRows();

        expect(await prisma.qCCountBoxFinding.count()).toBe(0);
        expect(await prisma.qCCountBoxLine.count()).toBe(0);
        expect(await prisma.notification.count({ where: { count_id: { not: null } } })).toBe(0);
        expect(await prisma.qCCount.count()).toBe(0);
    });

    test("cleanupTracking() removes the notifications of its own counts, and refuses a count with baris isi", async () => {
        const first = await seedCount();
        await cleanupTracking();
        expect(await fixtureRows(first.fixture)).toEqual(FIXTURE_GONE);
        expect(await prisma.notification.count({ where: { count_id: first.countId } })).toBe(0);

        const second = await seedCount();
        await seedCountBoxes(second.countId);
        const failure = await failureOf(cleanupTracking());

        expect(isPrismaForeignKeyError(failure)).toBe(true);
        expect(String(failure)).toContain("qc_count_box_lines_count_id_fkey");
        expect(await fixtureRows(second.fixture)).toEqual(FIXTURE_PRESENT);
    });
});

describe("T9.16 Tracking cleanup precondition", () => {
    test("T9.16 one: a Tracking decision without a plan row leaves cleanupTracking() passing", async () => {
        const fixture = await seedDecisionFixture();
        expect(await prisma.qCDecision.count({ where: { incoming_id: fixture.incoming_id } })).toBe(1);
        expect(await prisma.qCDecisionSamplingPlan.count({ where: { decision_id: fixture.decision_id } })).toBe(0);
        expect(await fixtureRows(fixture)).toEqual(FIXTURE_PRESENT);

        await cleanupTracking();

        expect(await fixtureRows(fixture)).toEqual(FIXTURE_GONE);
    });

    test("T9.16 two: a plan row fails cleanupTracking() on the plan foreign key and it removes nothing; cleanupQcRows() first lets it pass", async () => {
        const { fixture, standardId } = await seedGraph();
        expect(await fixtureRows(fixture)).toEqual(FIXTURE_PRESENT);

        const failure = await failureOf(cleanupTracking());

        expect(isPrismaForeignKeyError(failure)).toBe(true);
        expect(String(failure)).toContain("qc_decision_sampling_plans_decision_id_fkey");
        expect(await fixtureRows(fixture)).toEqual(FIXTURE_PRESENT);
        expect(await graphRows(fixture, standardId)).toEqual(GRAPH_ROWS);

        await cleanupQcRows();
        await cleanupTracking();

        // cleanupQcRows removed the Incoming, so cleanupTracking no longer finds the QC warehouse of the fixture.
        expect(await prisma.warehouse.count({ where: { id: fixture.qc_warehouse_id } })).toBe(1);
        await cleanupQcCoverageWarehouses();
        expect(await fixtureRows(fixture)).toEqual(FIXTURE_GONE);
        expect(await samplingCounts()).toEqual(EMPTY);
    });
});
