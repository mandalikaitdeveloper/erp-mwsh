import { afterAll, afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import * as s3Lib from "../../../lib/s3.js";
import type { DecideIncomingInput } from "../../../modules/application/qc/incoming/incoming.decision.service.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import * as issueService from "../../../modules/application/qc/issue/issue.service.js";
import * as samplingStandardService from "../../../modules/application/qc/sampling-standard/sampling-standard.service.js";
import { holdLock, waitForLockWaiters } from "../../fixtures/race.js";
import { connectTestClient } from "../sampling-standard/sampling-standard.fixture.js";
import { checkItem, decisionBody, defectItem, specialTestItem } from "./incoming.decision-body.fixture.js";
import { seedSampledLot } from "./incoming.decision-lot.fixture.js";
import { jakartaDate, SYSTEM_ACTOR } from "./incoming.fixture.js";
import { cleanupPlanIncoming, countedLot, pcsItem, publishNamedVersion, seedPlanIncoming, type SeededPlanIncoming } from "./incoming.sampling-plan.fixture.js";

// T14 of docs/plans/2026-12-21-qc-special-test.md: races of the destructive Goods Issue of a check (docs/modules/qc/special-test/
// README.md AB2, AB9; BR11; flow.md → Destructive Goods Issue, Replay). T07, T08.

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
/** Cek ulang with one destructive test of 13 (Total Issue 1), on a fresh detail read. */
const destructiveCheckOf = async (seeded: Lots): Promise<DecideIncomingInput> => {
    const view = await incomingService.detail(seeded.slug, SYSTEM_ACTOR);
    const row = view.items!.flatMap((item) => item.lots).find((lot) => lot.slug === seeded.lot_slugs[0])!;
    return decisionBody(view, [checkItem(row, {
        result: "RECHECK", special_tests: [specialTestItem(row.special_plan!.plan_key, { destructive: true, defects: [defectItem(1, "Bocor", [1])] })],
    })]);
};

/** The lot and its stock agree: the undecided quantity never goes below 0, and the special balance is the posted special issues. */
const assertLotConsistent = async (seeded: SeededPlanIncoming) => {
    const lot = await prisma.qCLot.findUniqueOrThrow({ where: { id: seeded.lot_ids[0]! } });
    const items = await prisma.qCIssueItem.findMany({ where: { lot_id: lot.id, issue: { status: "POSTED" } }, select: { issued_qty: true, issue: { select: { special_test_id: true } } } });
    const issued = items.reduce((total, item) => total + Number(item.issued_qty), 0);
    const special = items.filter((item) => item.issue.special_test_id !== null).reduce((total, item) => total + Number(item.issued_qty), 0);
    const balance = await prisma.itemStockBalance.findMany({ where: { item_id: seeded.item_ids[0]!, warehouse_id: seeded.qc_warehouse_id, stock_condition: "HOLD" } });
    expect(Number(lot.hold_qty)).toBeGreaterThanOrEqual(0);
    expect(Number(lot.hold_qty) + issued).toBe(Number(lot.accepted_qty));
    expect(Number(lot.issued_permanent_qty)).toBe(issued);
    expect(Number(lot.special_sample_qty)).toBe(special);
    expect(balance.reduce((total, row) => total + Number(row.qty), 0)).toBe(Number(lot.hold_qty));
    return { hold: Number(lot.hold_qty), issued, special };
};

describe("T14 parallel saves of one check (AB2, T08)", () => {
    test("AB2: ten parallel sends of one destructive check with one key give one decision and one Goods Issue; the others replay the first result", async () => {
        const seeded = await seedVersions();
        const request = await destructiveCheckOf(seeded);

        const results = await Promise.allSettled(Array.from({ length: 10 }, () => incomingService.recordDecisions(seeded.slug, request, SYSTEM_ACTOR)));

        expect(results.filter((result) => result.status === "rejected")).toEqual([]);
        const answers = results.flatMap((result) => (result.status === "fulfilled" ? [result.value] : []));
        expect(answers.filter((answer) => !answer.replayed)).toHaveLength(1);
        expect(await prisma.qCDecision.count({ where: { lot_id: seeded.lot_ids[0]! } })).toBe(1);
        expect(await prisma.qCIssue.count({ where: { special_test_id: { not: null } } })).toBe(1);
        expect(await assertLotConsistent(seeded)).toEqual({ hold: 987, issued: 13, special: 13 });
    });
});

describe("T14 a manual Goods Issue and a destructive check on one lot (AB9, T07)", () => {
    /** A COUNT lot of 30 in Gudang QC: it allows a manual HOLD debit. The visual 13 and the destructive 13 fit (26). */
    const seedCountLot = async () => {
        await seedVersions();
        return seedPlanIncoming([pcsItem(countedLot("30"))], { coverage_rule: "COUNT", hold_balance: true });
    };
    /** A manual Goods Issue of 20 HOLD: with the destructive 13 it is above the 30 of the lot. */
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

    /** No decision and no special-test Goods Issue were stored for the lot. */
    const assertNoCheckStored = async (seeded: SeededPlanIncoming) => {
        expect(await prisma.qCDecision.count({ where: { lot_id: seeded.lot_ids[0]! } })).toBe(0);
        expect(await prisma.qCIssue.count({ where: { special_test_id: { not: null } } })).toBe(0);
    };

    test("AB9: the manual Goods Issue queued first on the lot lock wins; the check that read the lot before it is refused with STALE_VERSION", async () => {
        const seeded = await seedCountLot();
        const [check, manual] = [await destructiveCheckOf(seeded), await manualIssueOf(seeded)];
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
        expect(await assertLotConsistent(seeded)).toEqual({ hold: 10, issued: 20, special: 0 });
    });

    test("AB9: a check that reads the lot after the manual Goods Issue is refused by BR21 under the lot lock; hold_qty stays 10", async () => {
        const seeded = await seedCountLot();
        expect(await issueService.create(await manualIssueOf(seeded), SYSTEM_ACTOR)).toBeDefined();
        const check = await destructiveCheckOf(seeded);

        const decided = await incomingService.recordDecisions(seeded.slug, check, SYSTEM_ACTOR).then(() => "decided", (error: { code?: string }) => error.code);

        // BE-SEC-04: a fresh lot version passes the version guards; the 13 + 13 samples are above the 10 undecided units (BR21).
        // With BR21 off, the HOLD balance of the stock posting refuses the 13 destroyed units instead (STOCK_INSUFFICIENT).
        expect(decided).toBe("QC_SPECIAL_SAMPLE_ABOVE_LOT");
        await assertNoCheckStored(seeded);
        expect(await assertLotConsistent(seeded)).toEqual({ hold: 10, issued: 20, special: 0 });
    });

    test("AB9: the destructive check queued first on the Incoming lock wins; the manual Goods Issue is refused and hold_qty never goes below 0", async () => {
        const seeded = await seedCountLot();
        const [check, manual] = [await destructiveCheckOf(seeded), await manualIssueOf(seeded)];
        const holder = await holdRow("qc_incomings", seeded.id);

        const deciding = incomingService.recordDecisions(seeded.slug, check, SYSTEM_ACTOR).then(() => "decided", (error: { code?: string }) => error.code);
        await waitForLockWaiters(1);
        const issuing = issueService.create(manual, SYSTEM_ACTOR).then(() => "issued", (error: { code?: string }) => error.code);
        await waitForLockWaiters(2);
        await holder.release();

        const [decided, issued] = await Promise.all([deciding, issuing]);
        expect(decided).toBe("decided");
        expect(issued).not.toBe("issued");
        expect(await assertLotConsistent(seeded)).toEqual({ hold: 17, issued: 13, special: 13 });
    });
});
