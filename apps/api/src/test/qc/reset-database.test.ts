import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import type { Client } from "pg";
import prisma from "../../config/prisma.js";
import { cleanupTracking } from "../purchase/tracking/tracking.fixture.js";
import { resetDatabase } from "../setup.js";
import { cleanupItemIncoming } from "./incoming/incoming.item-cleanup.fixture.js";
import { cleanupPlanIncoming, seedPlanIncoming } from "./incoming/incoming.sampling-plan.fixture.js";
import {
    cleanupQcCoverageWarehouses,
    cleanupQcRows,
    fullInspectionRows,
    seedDestructiveSpecialTests,
    seedFullInspectionOrders,
    seedHold,
    seedHoldRevisions,
    specialTestRows,
    type HoldKind,
} from "./qc.fixture.js";
import { seedItemQcContext, shipToQc } from "./qc-item.fixture.js";
import { commitSamplingGraph, connectTestClient, seedDecisionFixture, validPlan } from "./sampling-standard/sampling-standard.fixture.js";

// SF4: the deferred trigger qc_arrival_delivery_note_document refuses a commit that leaves an arrival with
// delivery_note_document_required = true and no active Surat Jalan file. resetDatabase must delete the QC rows in one transaction.

beforeEach(cleanupItemIncoming);
afterEach(cleanupItemIncoming);

// The arrival comes from the item shipment save (`shipToQc`): it stores the Surat Jalan and the Packing List file.
describe("resetDatabase with Surat Jalan arrivals left in the test database", () => {
    test("deletes an arrival that still holds its required Surat Jalan file", async () => {
        await shipToQc(await seedItemQcContext({ ordered: [100] }), 60);
        expect(await prisma.qCIncoming.count({ where: { delivery_note_document_required: true } })).toBe(1);
        expect(await prisma.qCAttachment.count()).toBe(2);

        await expect(resetDatabase()).resolves.toBeUndefined();

        expect(await prisma.qCIncoming.count()).toBe(0);
        expect(await prisma.qCAttachment.count()).toBe(0);
    });

    test("deletes an arrival with delivery_note_document_required = true and no file", async () => {
        await shipToQc(await seedItemQcContext({ ordered: [100] }), 60);
        // A crashed run can leave this state. One transaction switches the trigger off for the delete and on again.
        await prisma.$transaction(async (tx) => {
            await tx.$executeRaw`ALTER TABLE "qc_attachments" DISABLE TRIGGER "qc_arrival_delivery_note_document_attachment"`;
            await tx.$executeRaw`DELETE FROM "qc_attachments"`;
            await tx.$executeRaw`ALTER TABLE "qc_attachments" ENABLE TRIGGER "qc_arrival_delivery_note_document_attachment"`;
        });
        expect(await prisma.qCIncoming.count({ where: { delivery_note_document_required: true } })).toBe(1);
        expect(await prisma.qCAttachment.count()).toBe(0);

        await expect(resetDatabase()).resolves.toBeUndefined();

        expect(await prisma.qCIncoming.count()).toBe(0);
    });
});

// T8 of docs/plans/2026-12-19-qc-supplier-batch.md (N9, L290): a batch change row restricts its lot, and its frozen guard
// refuses a row delete (final-decision I14). Both test resets delete every lot, so each must remove the history first.
const seedLotWithBatchChange = async (): Promise<void> => {
    const seeded = await seedPlanIncoming([{ lots: [{ received: "10" }] }]);
    const [lotId] = seeded.lot_ids;
    if (lotId === undefined) throw new Error("seedLotWithBatchChange: seedPlanIncoming gave no lot");
    await prisma.qCLotBatchChange.create({
        data: {
            slug: `qclbc-reset-${crypto.randomUUID().slice(0, 8)}`,
            lot_id: lotId,
            old_value: null,
            new_value: "B-2412",
            changed_by: "gudang@test.local",
            changed_by_id: "reset-fixture",
        },
    });
};

describe("test resets with a supplier batch change", () => {
    afterEach(async () => {
        await cleanupPlanIncoming();
    });

    test("cleanupQcRows leaves no lot and no batch change row", async () => {
        await seedLotWithBatchChange();

        await cleanupQcRows();

        expect(await prisma.qCLotBatchChange.count()).toBe(0);
        expect(await prisma.qCLot.count()).toBe(0);
    });

    test("resetDatabase leaves no lot and no batch change row", async () => {
        await seedLotWithBatchChange();

        await resetDatabase();

        expect(await prisma.qCLotBatchChange.count()).toBe(0);
        expect(await prisma.qCLot.count()).toBe(0);
    });
});

// T10 of docs/plans/2026-12-22-qc-hold-texts-and-inspection-form.md (N2, L290): a revision of the Berita Acara texts restricts its
// quality HOLD or quantity HOLD, and its frozen guard refuses a row delete (form-templates I6). One case per owner kind, so a reset
// that clears only one of the two foreign keys fails.
describe.each(["decision", "count"] as const)("test resets with a text revision of a %s HOLD (form-templates N2)", (kind) => {
    const seedHoldWithTexts = async (owner: HoldKind): Promise<void> => {
        const seeded = await seedPlanIncoming([{ lots: [{ received: "10" }] }]);
        const [lotId] = seeded.lot_ids;
        if (lotId === undefined) throw new Error("seedHoldWithTexts: seedPlanIncoming gave no lot");
        const hold = await seedHold(owner, { incoming_id: seeded.id, lot_id: lotId });
        await seedHoldRevisions(hold, [{ revision: 1, root_cause: "Segel box rusak", changed_at: new Date() }]);
    };
    const rows = async () => ({
        revisions: await prisma.qCHoldAction.count(), checks: await prisma.qCDecision.count() + await prisma.qCCount.count(), lots: await prisma.qCLot.count(),
    });

    afterEach(async () => {
        await cleanupPlanIncoming();
    });

    test.each([["cleanupQcRows", cleanupQcRows], ["resetDatabase", resetDatabase]] as const)("%s leaves no revision, no check, and no lot", async (_name, reset) => {
        await seedHoldWithTexts(kind);
        expect(await rows()).toEqual({ revisions: 1, checks: 1, lots: 1 });

        await reset();

        expect(await rows()).toEqual({ revisions: 0, checks: 0, lots: 0 });
    });
});

// T10 of docs/plans/2026-12-22-qc-full-inspection.md (N8, L290): an order of a full inspection is frozen and restricts its count
// or its decision (full-inspection I2), so each test reset truncates it before it deletes the checks.
describe("test resets with a full inspection order of each check", () => {
    const EMPTY = { count_orders: 0, decision_orders: 0, held_counts: 0, held_decisions: 0, lots: 0 };

    afterEach(async () => {
        await cleanupQcRows();
        await cleanupTracking();
        await cleanupQcCoverageWarehouses();
    });

    for (const { name, reset } of [{ name: "cleanupQcRows", reset: cleanupQcRows }, { name: "resetDatabase", reset: resetDatabase }]) {
        test(`${name} removes the order of a count, the order of a decision, both checks, and the lot`, async () => {
            await seedFullInspectionOrders(await seedDecisionFixture());
            expect(await fullInspectionRows()).toEqual({ count_orders: 1, decision_orders: 1, held_counts: 1, held_decisions: 1, lots: 1 });

            await reset();

            expect(await fullInspectionRows()).toEqual(EMPTY);
        });
    }
});

// T10 of docs/plans/2026-12-21-qc-special-test.md (N6, L290): a special test is frozen (S13), restricts its decision and its
// version, and qc_issues and qc_decision_defects reference it. PostgreSQL truncates it only together with every table that
// references it, so both test resets hold it and the Goods Issue chain in one TRUNCATE. A row delete of a special-test
// item would also queue the deferred balance check of its lot. The seed commits two destructive tests: one Goods Issue
// POSTED, one REVERSED (special-test BR11, BR23).
describe("test resets with two destructive special tests (special-test N6)", () => {
    let client: Client;
    // seedDecisionFixture holds one lot and one decision; the sampling graph adds the version that the tests name.
    const SEEDED = {
        special_tests: 2, posted_issues: 1, reversed_issues: 1, issue_items: 2, lots: 1, lots_with_special_samples: 1, decisions: 1,
    };
    const EMPTY = {
        special_tests: 0, posted_issues: 0, reversed_issues: 0, issue_items: 0, lots: 0, lots_with_special_samples: 0, decisions: 0,
    };

    const seedSpecialTests = async (): Promise<void> => {
        const fixture = await seedDecisionFixture();
        const standard = await commitSamplingGraph(client, fixture.decision_id);
        await seedDestructiveSpecialTests(fixture, validPlan(standard.id));
    };

    beforeAll(async () => {
        client = await connectTestClient();
    });

    afterAll(async () => {
        await client.end();
    });

    afterEach(async () => {
        await cleanupQcRows();
        await cleanupTracking();
        await cleanupQcCoverageWarehouses();
    });

    test("cleanupQcRows removes both special tests, the POSTED and the REVERSED Goods Issue, their items, and the lot", async () => {
        await seedSpecialTests();
        expect(await specialTestRows()).toEqual(SEEDED);

        await cleanupQcRows();

        expect(await specialTestRows()).toEqual(EMPTY);
        expect(await prisma.qCSamplingStandard.count()).toBe(0);
    });

    test("resetDatabase removes both special tests, the POSTED and the REVERSED Goods Issue, their items, and the lot", async () => {
        await seedSpecialTests();
        expect(await specialTestRows()).toEqual(SEEDED);

        await resetDatabase();

        expect(await specialTestRows()).toEqual(EMPTY);
        expect(await prisma.qCSamplingStandard.count()).toBe(0);
    });
});
