import { afterAll, afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import * as s3Lib from "../../../lib/s3.js";
import type { DecideIncomingInput } from "../../../modules/application/qc/incoming/incoming.decision.service.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import * as issueService from "../../../modules/application/qc/issue/issue.service.js";
import * as samplingStandardService from "../../../modules/application/qc/sampling-standard/sampling-standard.service.js";
import { holdLock, waitForLockWaiters } from "../../fixtures/race.js";
import { connectTestClient } from "../sampling-standard/sampling-standard.fixture.js";
import { checkItem, decisionBody, recheckRow, specialTestItem } from "./incoming.decision-body.fixture.js";
import { seedSampledLot } from "./incoming.decision-lot.fixture.js";
import { jakartaDate, SYSTEM_ACTOR } from "./incoming.fixture.js";
import { cleanupPlanIncoming, countedLot, pcsItem, publishNamedVersion, seedPlanIncoming, type SeededPlanIncoming } from "./incoming.sampling-plan.fixture.js";

// Races of a check with a special test (docs/modules/qc/special-test/README.md AB9, AB14; BR21, BR27; flow.md → Replay). The check
// posts no Goods Issue (docs/plans/2026-12-22-qc-no-destructive-test.md T7). T07, T08.

const observer = await connectTestClient();
const put = spyOn(s3Lib, "putObject").mockImplementation(async () => {});
const del = spyOn(s3Lib, "deleteObject").mockImplementation(async () => {});
afterAll(async () => {
    put.mockRestore();
    del.mockRestore();
    await observer.end();
});
beforeEach(cleanupPlanIncoming);
afterEach(cleanupPlanIncoming);

/** The visual default "Umum AQL 4,0" and the marked Default Uji Khusus "Uji Khusus AQL 1,0" (n 13, Ac 0). */
const seedVersions = async (): Promise<SeededPlanIncoming> => {
    const l1 = await seedSampledLot(observer, { place: "QC_WAREHOUSE" });
    const special = await publishNamedVersion(observer, 2, { name: "Uji Khusus AQL 1,0", aql: 1, default_level: "S2" });
    const { version } = await samplingStandardService.detail(special.slug);
    await samplingStandardService.setSpecialDefault(special.slug, { expected_version: version, idempotency_key: crypto.randomUUID() }, SYSTEM_ACTOR);
    return l1;
};

type Lots = { slug: string; lot_slugs: string[] };
/** Cek ulang with one visual issue and one special test of 13 without an issue, on a fresh detail read (full-inspection BR15). */
const specialCheckOf = async (seeded: Lots): Promise<DecideIncomingInput> => {
    const view = await incomingService.detail(seeded.slug, SYSTEM_ACTOR);
    const row = view.items!.flatMap((item) => item.lots).find((lot) => lot.slug === seeded.lot_slugs[0])!;
    return decisionBody(view, [checkItem(row, recheckRow({ special_tests: [specialTestItem(row.special_plan!.plan_key)] }))]);
};

/** The lot and its stock agree: the undecided quantity never goes below 0, and the issued quantity is the posted Goods Issues. */
const assertLotConsistent = async (seeded: SeededPlanIncoming) => {
    const lot = await prisma.qCLot.findUniqueOrThrow({ where: { id: seeded.lot_ids[0]! } });
    const items = await prisma.qCIssueItem.findMany({ where: { lot_id: lot.id, issue: { status: "POSTED" } }, select: { issued_qty: true } });
    const issued = items.reduce((total, item) => total + Number(item.issued_qty), 0);
    const balance = await prisma.itemStockBalance.findMany({ where: { item_id: seeded.item_ids[0]!, warehouse_id: seeded.qc_warehouse_id, stock_condition: "HOLD" } });
    expect(Number(lot.hold_qty)).toBeGreaterThanOrEqual(0);
    expect(Number(lot.hold_qty) + issued).toBe(Number(lot.accepted_qty));
    expect(Number(lot.issued_permanent_qty)).toBe(issued);
    expect(balance.reduce((total, row) => total + Number(row.qty), 0)).toBe(Number(lot.hold_qty));
    return { hold: Number(lot.hold_qty), issued };
};

describe("parallel saves of one check (AB14, T08)", () => {
    test("AB14: ten parallel sends of one check with a special test and one key give one decision and no Goods Issue; the others replay the first result", async () => {
        const seeded = await seedVersions();
        const request = await specialCheckOf(seeded);

        const results = await Promise.allSettled(Array.from({ length: 10 }, () => incomingService.recordDecisions(seeded.slug, request, SYSTEM_ACTOR)));

        expect(results.filter((result) => result.status === "rejected")).toEqual([]);
        const answers = results.flatMap((result) => (result.status === "fulfilled" ? [result.value] : []));
        expect(answers.filter((answer) => !answer.replayed)).toHaveLength(1);
        expect(await prisma.qCDecision.count({ where: { lot_id: seeded.lot_ids[0]! } })).toBe(1);
        expect(await prisma.qCDecisionSpecialTest.count()).toBe(1);
        expect(await prisma.qCIssue.count()).toBe(0);
        expect(await assertLotConsistent(seeded)).toEqual({ hold: 1000, issued: 0 });
        for (const answer of answers) expect(answer.incoming).toEqual(answers.find((first) => !first.replayed)!.incoming);
    });
});

describe("a manual Goods Issue and a check with a special test on one lot (AB9, T07)", () => {
    /** A COUNT lot of 30 in Gudang QC: it allows a manual HOLD debit. The visual 13 and the special 13 fit (26). */
    const seedCountLot = async () => {
        await seedVersions();
        return seedPlanIncoming([pcsItem(countedLot("30"))], { coverage_rule: "COUNT", hold_balance: true });
    };
    /** A manual Goods Issue of 20 HOLD: the 10 left are below the 26 sample units of the check (BR21). */
    const manualIssueOf = async (seeded: SeededPlanIncoming) => {
        const lot = await prisma.qCLot.findUniqueOrThrow({ where: { id: seeded.lot_ids[0]! }, select: { slug: true, version: true } });
        return {
            type: "CONSUMPTION" as const, purpose: "SAMPLING" as const, occurred_on: jakartaDate(), recipient_name: "Lab QC", reason: "Sampel uji",
            idempotency_key: crypto.randomUUID(), items: [{ lot_slug: lot.slug, expected_lot_version: lot.version, source_condition: "HOLD" as const, qty: 20 }],
        };
    };
    const holdRow = (table: "qc_lots" | "qc_incomings", id: string) => holdLock(async (tx) => {
        if (table === "qc_lots") await tx.$queryRaw`SELECT id FROM qc_lots WHERE id = ${id}::uuid FOR UPDATE`;
        else await tx.$queryRaw`SELECT id FROM qc_incomings WHERE id = ${id}::uuid FOR UPDATE`;
    });

    /** No decision and no special test were stored for the lot. */
    const assertNoCheckStored = async (seeded: SeededPlanIncoming) => {
        expect(await prisma.qCDecision.count({ where: { lot_id: seeded.lot_ids[0]! } })).toBe(0);
        expect(await prisma.qCDecisionSpecialTest.count()).toBe(0);
    };

    test("AB9: the manual Goods Issue queued first on the lot lock wins; the check that read the lot before it is refused with STALE_VERSION", async () => {
        const seeded = await seedCountLot();
        const [check, manual] = [await specialCheckOf(seeded), await manualIssueOf(seeded)];
        const holder = await holdRow("qc_lots", seeded.lot_ids[0]!);

        const issuing = issueService.create(manual, SYSTEM_ACTOR).then(() => "issued", (error: { code?: string }) => error.code);
        await waitForLockWaiters(1);
        const deciding = incomingService.recordDecisions(seeded.slug, check, SYSTEM_ACTOR).then(() => "decided", (error: { code?: string }) => error.code);
        await waitForLockWaiters(2);
        await holder.release();

        const [issued, decided] = await Promise.all([issuing, deciding]);
        expect(issued).toBe("issued");
        // BE-SEC-04: the stale expected_version (lockDecidableLot) and the stale expected_lot_version (lockIncomingLots) each answer
        // STALE_VERSION under the locks; with both guards off, BR21 refuses instead (QC_SPECIAL_SAMPLE_ABOVE_LOT).
        expect(decided).toBe("STALE_VERSION");
        await assertNoCheckStored(seeded);
        expect(await assertLotConsistent(seeded)).toEqual({ hold: 10, issued: 20 });
    });

    test("AB9: a check that reads the lot after the manual Goods Issue is refused by BR21 under the lot lock; hold_qty stays 10", async () => {
        const seeded = await seedCountLot();
        expect(await issueService.create(await manualIssueOf(seeded), SYSTEM_ACTOR)).toBeDefined();
        const check = await specialCheckOf(seeded);

        const decided = await incomingService.recordDecisions(seeded.slug, check, SYSTEM_ACTOR).then(() => "decided", (error: { code?: string }) => error.code);

        // BE-SEC-04: a fresh lot version passes the version guards; the 13 + 13 samples are above the 10 undecided units (BR21).
        expect(decided).toBe("QC_SPECIAL_SAMPLE_ABOVE_LOT");
        await assertNoCheckStored(seeded);
        expect(await assertLotConsistent(seeded)).toEqual({ hold: 10, issued: 20 });
    });

    test("AB9: the check queued first on the Incoming lock wins; the manual Goods Issue that read the lot before it is refused and hold_qty stays 30", async () => {
        const seeded = await seedCountLot();
        const [check, manual] = [await specialCheckOf(seeded), await manualIssueOf(seeded)];
        const holder = await holdRow("qc_incomings", seeded.id);

        const deciding = incomingService.recordDecisions(seeded.slug, check, SYSTEM_ACTOR).then(() => "decided", (error: { code?: string }) => error.code);
        await waitForLockWaiters(1);
        const issuing = issueService.create(manual, SYSTEM_ACTOR).then(() => "issued", (error: { code?: string }) => error.code);
        await waitForLockWaiters(2);
        await holder.release();

        const [decided, issued] = await Promise.all([deciding, issuing]);
        expect(decided).toBe("decided");
        expect(issued).not.toBe("issued");
        expect(await assertLotConsistent(seeded)).toEqual({ hold: 30, issued: 0 });
    });
});
