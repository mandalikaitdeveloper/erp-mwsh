import { afterAll, afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import prisma from "../../../config/prisma.js";
import * as s3Lib from "../../../lib/s3.js";
import * as stockLedger from "../../../lib/stock-ledger.js";
import * as issueService from "../../../modules/application/qc/issue/issue.service.js";
import * as qcShared from "../../../modules/application/qc/internal/qc.shared.js";
import { holdLock, waitForLockWaiters } from "../../fixtures/race.js";
import { lotState } from "../qc-flow.fixture.js";
import { connectTestClient } from "../sampling-standard/sampling-standard.fixture.js";
import { sendDecision, type DecisionItem } from "./incoming.decision-body.fixture.js";
import { correctDecisionOf, decide, decisionsOf, requestOf, seedSampledLot, THREE, type Entry } from "./incoming.decision-lot.fixture.js";
import { balanceOf, jakartaDate, jakartaPeriod, LOCAL_PURCHASE_KEYS, SYSTEM_ACTOR } from "./incoming.fixture.js";
import { BASE, routeTokens, token } from "./incoming.routes.fixture.js";
import { cleanupPlanIncoming, decisionStateOf } from "./incoming.sampling-plan.fixture.js";

// "Permintaan Sampel" of a decision (lot-inspection BR54, BR55; AC63, AB16; plan T14, N6). The lot has 1.000 pcs.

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

type Sample = NonNullable<DecisionItem["samples"]>[number];
const sampleOf = (qty: number, purpose: Sample["purpose"] = "SAMPLING"): Sample => ({ purpose, recipient_name: purpose === "PRODEV" ? "Tim Prodev" : "Lab QC", qty, purpose_detail: `Uji ${qty}` });
const AC44: Entry = { good_qty: 997, reject_qty: 3, defects: THREE };
const issuesOf = (decisionId: string) => prisma.qCIssue.findMany({ where: { decision_id: decisionId }, orderBy: { issue_number: "asc" }, include: { items: true } });
const reverseIssue = (issue: { slug: string; version: number }) =>
    issueService.reverse(issue.slug, { expected_version: issue.version, idempotency_key: crypto.randomUUID(), reason: "Batal" }, SYSTEM_ACTOR);

describe("samples of a decision", () => {
    test.each([["a lot in Gudang QC", "QC_WAREHOUSE"], ["an older lot", undefined]] as const)(
        "AC63 %s: QC 5 and Prodev 10 make two Goods Issues, and GOOD is 982", async (_label, place) => {
            const lot = await seedSampledLot(observer, place ? { place } : {});

            await decide(lot, await requestOf(lot, { ...AC44, samples: [sampleOf(5), sampleOf(10, "PRODEV")] }));

            const [decision] = await decisionsOf(lot.lot_ids[0]!);
            expect([decision!.good_qty, decision!.reject_qty].map(Number)).toEqual([997, 3]);
            const issues = await issuesOf(decision!.id);
            expect(issues.map((issue) => [issue.type, issue.status, issue.purpose, issue.recipient_name, issue.purpose_detail, Number(issue.items[0]!.issued_qty), issue.items[0]!.source_condition]))
                .toEqual([
                    ["CONSUMPTION", "POSTED", "SAMPLING", "Lab QC", "Uji 5", 5, "GOOD"],
                    ["CONSUMPTION", "POSTED", "PRODEV", "Tim Prodev", "Uji 10", 10, "GOOD"],
                ]);
            const [first, second] = issues.map((issue) => Number(issue.issue_number.split("-")[2]));
            expect(second).toBe(first! + 1);
            expect(await lotState(lot.lot_slugs[0]!)).toMatchObject({ good: 982, reject: 3, hold: 0, issued: 15 });
            expect(await balanceOf(lot.rm_ids[0]!, lot.qc_warehouse_id, "GOOD", jakartaPeriod())).toBe(982);
            expect((await prisma.qCLot.findUniqueOrThrow({ where: { id: lot.lot_ids[0]! } })).quality_status).toBe("RELEASE");
        },
    );

    test("samples equal to the whole GOOD are saved", async () => {
        const lot = await seedSampledLot(observer);
        await decide(lot, await requestOf(lot, { ...AC44, samples: [sampleOf(990), sampleOf(7)] }));
        expect(await lotState(lot.lot_slugs[0]!)).toMatchObject({ good: 0, issued: 997 });
    });

    test("every number is taken before the first stock posting (N6)", async () => {
        const lot = await seedSampledLot(observer);
        const request = await requestOf(lot, { ...AC44, samples: [sampleOf(5), sampleOf(10)] });
        const numbers = spyOn(qcShared, "nextQcNumbers");
        const postings = spyOn(stockLedger, "postStockEntries");
        try {
            await decide(lot, request);
            expect(numbers).toHaveBeenCalledTimes(1);
            expect(postings).toHaveBeenCalledTimes(3);
            expect(numbers.mock.invocationCallOrder[0]!).toBeLessThan(postings.mock.invocationCallOrder[0]!);
        } finally {
            numbers.mockRestore();
            postings.mockRestore();
        }
    });

    test("a failed sample posting stores nothing: no decision, no Goods Issue, no stock", async () => {
        const lot = await seedSampledLot(observer);
        const request = await requestOf(lot, { ...AC44, samples: [sampleOf(5), sampleOf(10)] });
        const before = await decisionStateOf(lot);
        const issues = await prisma.qCIssue.count();
        const real = stockLedger.postStockEntries;
        let calls = 0;
        const postings = spyOn(stockLedger, "postStockEntries").mockImplementation(async (...args) => {
            calls += 1;
            if (calls === 3) throw new Error("posting failed");
            return real(...args);
        });
        try {
            await expect(decide(lot, request)).rejects.toThrow("posting failed");
        } finally {
            postings.mockRestore();
        }
        expect(await decisionStateOf(lot)).toEqual(before);
        expect(await prisma.qCIssue.count()).toBe(issues);
    });

    test("AB16: a decision with samples and a Goods Issue of the same lot at the same time: one is refused, and GOOD stays at 0 or above", async () => {
        const lot = await seedSampledLot(observer);
        await decide(lot, await requestOf(lot, { good_qty: 10, reject_qty: 0, no_defects: true }));
        const request = await requestOf(lot, { good_qty: 10, reject_qty: 0, samples: [sampleOf(10)] });
        const { version } = await prisma.qCLot.findUniqueOrThrow({ where: { id: lot.lot_ids[0]! } });
        const lock = await holdLock(async (tx) => { await tx.$queryRaw`SELECT id FROM qc_incomings WHERE slug = ${lot.slug} FOR UPDATE`; });
        const settled = Promise.allSettled([
            decide(lot, request),
            issueService.create({
                idempotency_key: crypto.randomUUID(), type: "CONSUMPTION", purpose: "SAMPLING", occurred_on: jakartaDate(), recipient_name: "Lab QC", reason: "Uji",
                items: [{ lot_slug: lot.lot_slugs[0]!, expected_lot_version: version, source_condition: "GOOD", qty: 10 }],
            }, SYSTEM_ACTOR),
        ]);
        await waitForLockWaiters(2);
        await lock.release();

        const results = await settled;
        expect(results.map((result) => result.status).sort()).toEqual(["fulfilled", "rejected"]);
        expect(results.find((result) => result.status === "rejected")).toMatchObject({ reason: { statusCode: 409, code: "STALE_VERSION" } });
        const state = await lotState(lot.lot_slugs[0]!);
        expect([state.issued, state.good]).toEqual(results[0].status === "fulfilled" ? [10, 10] : [10, 0]);
    });
});

describe("correction of a decision with samples", () => {
    test("is refused with the numbers until every sample is reversed, also when another decision gave enough GOOD", async () => {
        const lot = await seedSampledLot(observer);
        await decide(lot, await requestOf(lot, { good_qty: 597, reject_qty: 3, defects: THREE, samples: [sampleOf(5), sampleOf(10, "PRODEV")] }));
        const [decision] = await decisionsOf(lot.lot_ids[0]!);
        await decide(lot, await requestOf(lot, { good_qty: 400, reject_qty: 0 }));
        const [first, second] = await issuesOf(decision!.id);

        await expect(correctDecisionOf(lot, decision!.slug)).rejects.toMatchObject({
            statusCode: 400, code: "QC_DOWNSTREAM_EXISTS", message: expect.stringContaining(`${first!.issue_number}, ${second!.issue_number}`),
        });
        await reverseIssue(first!);
        await expect(correctDecisionOf(lot, decision!.slug)).rejects.toMatchObject({ code: "QC_DOWNSTREAM_EXISTS" });
        await reverseIssue(second!);
        await correctDecisionOf(lot, decision!.slug);
        expect(await lotState(lot.lot_slugs[0]!)).toMatchObject({ good: 400, hold: 600, reject: 0, issued: 0 });
    });
});

test("the route: 403 without qc:issue:write, 422 for samples above GOOD or an 11th sample, then 201", async () => {
    const { local } = await routeTokens();
    const lot = await seedSampledLot(observer);
    const path = `${BASE}/${lot.slug}/decisions`;
    const request = await requestOf(lot, { ...AC44, samples: [sampleOf(5)] });
    const [item] = request.decision_items;
    const withSamples = (samples: Sample[]) => ({ ...request, decision_items: [{ ...item!, samples }] });
    const decideOnly = await token([PERMISSIONS.qc.incomingRead, PERMISSIONS.qc.incomingDecide, ...LOCAL_PURCHASE_KEYS]);
    const decideAndIssue = await token([PERMISSIONS.qc.incomingRead, PERMISSIONS.qc.incomingDecide, PERMISSIONS.qc.issueWrite, ...LOCAL_PURCHASE_KEYS]);
    put.mockClear();

    expect((await sendDecision(decideOnly, path, request)).status).toBe(403);
    expect((await sendDecision(local, path, withSamples([sampleOf(998)]))).status).toBe(422);
    expect((await sendDecision(local, path, withSamples([sampleOf(990), sampleOf(8)]))).status).toBe(422);
    expect((await sendDecision(local, path, withSamples(Array.from({ length: 11 }, () => sampleOf(1))))).status).toBe(422);
    expect(put).not.toHaveBeenCalled();
    expect(await decisionsOf(lot.lot_ids[0]!)).toEqual([]);
    expect((await sendDecision(decideAndIssue, path, request)).status).toBe(201);
    expect((await sendDecision(decideAndIssue, path, request)).status).toBe(200);
    expect(await issuesOf((await decisionsOf(lot.lot_ids[0]!))[0]!.id)).toHaveLength(1);
});
