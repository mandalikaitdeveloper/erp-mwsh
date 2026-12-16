import { afterAll, afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import prisma from "../../../config/prisma.js";
import * as s3Lib from "../../../lib/s3.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import * as issueService from "../../../modules/application/qc/issue/issue.service.js";
import { holdLock, waitForLockWaiters } from "../../fixtures/race.js";
import { statementsOf } from "../../fixtures/statements.js";
import { lotState } from "../qc-flow.fixture.js";
import { connectTestClient } from "../sampling-standard/sampling-standard.fixture.js";
import { countBody, countItem, MATCHES_SJ } from "./incoming.count-body.fixture.js";
import { decisionBody, decisionItem, sendDecision, type DecisionItem } from "./incoming.decision-body.fixture.js";
import { correctDecisionOf, decide, decisionsOf, requestOf, seedSampledLot, THREE, type Entry } from "./incoming.decision-lot.fixture.js";
import { receiveInDirectFlow, seedDirectScenario } from "./incoming.direct.fixture.js";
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

    test("ten samples change the lot once, and each one has its own posting group that QC can reverse alone", async () => {
        const lot = await seedSampledLot(observer);
        const lotRow = () => prisma.qCLot.findUniqueOrThrow({ where: { id: lot.lot_ids[0]! } });
        const before = await lotRow();
        const quantities = Array.from({ length: 10 }, (_, index) => index + 1);
        const request = await requestOf(lot, { ...AC44, samples: quantities.map((qty) => sampleOf(qty)) });
        await decide(lot, request);

        // One change of the lot by the decision, and one by all its samples.
        expect((await lotRow()).version).toBe(before.version + 2);
        const issues = await issuesOf((await decisionsOf(lot.lot_ids[0]!))[0]!.id);
        expect(issues.map((issue) => Number(issue.items[0]!.issued_qty))).toEqual(quantities);
        const events = await prisma.qCAuditEvent.findMany({ where: { event_type: "ISSUE_POSTED", issue_id: { in: issues.map((issue) => issue.id) } } });
        const groupOf = new Map(events.map((event) => [event.issue_id, event.posting_group_id!]));
        expect(new Set(groupOf.values()).size).toBe(10);
        const movements = await prisma.stockMovement.findMany({ where: { posting_group_id: { in: [...groupOf.values()] } } });
        expect(issues.map((issue) => movements.filter((row) => row.posting_group_id === groupOf.get(issue.id)).map((row) => [row.type, Number(row.qty), row.reason])))
            .toEqual(issues.map((issue, index) => [["OUT", index + 1, `QC Goods Issue ${issue.issue_number}`]]));
        expect(await lotState(lot.lot_slugs[0]!)).toMatchObject({ good: 942, issued: 55 });

        await reverseIssue(issues[3]!);
        expect((await issuesOf(issues[0]!.decision_id!)).map((issue) => issue.status)).toEqual(quantities.map((qty) => (qty === 4 ? "REVERSED" : "POSTED")));
        expect(await lotState(lot.lot_slugs[0]!)).toMatchObject({ good: 946, issued: 51 });
        expect(await balanceOf(lot.rm_ids[0]!, lot.qc_warehouse_id, "GOOD", jakartaPeriod())).toBe(946);
    });

    test("D09 T09: ten samples take as many statements as two", async () => {
        const statements: number[] = [];
        for (const count of [2, 10]) {
            await cleanupPlanIncoming();
            const lot = await seedSampledLot(observer);
            const request = await requestOf(lot, { ...AC44, samples: Array.from({ length: count }, () => sampleOf(1)) });
            statements.push(await statementsOf(() => decide(lot, request)));
        }
        expect(statements[1]).toBe(statements[0]!);
    });

    test("N6: a decision that waits for its numbers holds no stock row yet", async () => {
        const lot = await seedSampledLot(observer);
        const request = await requestOf(lot, { ...AC44, samples: [sampleOf(5), sampleOf(10)] });
        const head = `QCG-${jakartaDate().slice(0, 7).replace("-", "")}-`;
        const numbers = await holdLock(async (tx) => { await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${head}))`; });
        const running = decide(lot, request).then(() => "saved", (error: unknown) => error);
        await waitForLockWaiters(1);
        // NOWAIT fails at once when the waiting decision has the item or a balance.
        const free = await prisma.$transaction(async (tx) => {
            await tx.$queryRaw`SELECT id FROM raw_materials WHERE id = ${lot.rm_ids[0]!} FOR UPDATE NOWAIT`;
            await tx.$queryRaw`SELECT id FROM rm_stocks WHERE rm_id = ${lot.rm_ids[0]!} FOR UPDATE NOWAIT`;
        }).then(() => true, () => false);
        await numbers.release();

        expect(free).toBe(true);
        expect(await running).toBe("saved");
    });

    test("a refused second sample stores nothing: no decision, no Goods Issue, no stock", async () => {
        // The GOOD of this older lot is at its destination, and the stock there has only enough for the first sample.
        const s = await seedDirectScenario();
        await receiveInDirectFlow(s, [{ index: 0, qty: 60 }]);
        const read = async () => {
            const view = await incomingService.detail(s.incoming.slug, SYSTEM_ACTOR);
            return { view, lot: view.items!.flatMap((item) => item.lots)[0]! };
        };
        const counting = await read();
        await incomingService.recordCounts(s.incoming.slug, countBody(counting.view, [countItem(counting.lot, MATCHES_SJ)]), SYSTEM_ACTOR);
        const stock = { rm_id: s.po.rm_ids[0]!, location_id: s.gudangRmA.id, stock_condition: "GOOD" as const };
        await prisma.rMStock.updateMany({ where: stock, data: { qty: 7 } });
        const { view, lot } = await read();
        const request = decisionBody(view, [decisionItem(lot, { good: 60, reject: 0, samples: [sampleOf(5), sampleOf(10)] })]);
        const stateOf = async () => [await lotState(lot.slug), await prisma.qCDecision.count(), await prisma.qCIssue.count(), await prisma.stockMovement.count(), await balanceOf(stock.rm_id, stock.location_id, "GOOD", jakartaPeriod())];
        const before = await stateOf();

        await expect(decide(s.incoming, request)).rejects.toMatchObject({ statusCode: 400, code: "STOCK_INSUFFICIENT" });
        expect(await stateOf()).toEqual(before);

        // With 15 in the warehouse the same request is saved, so the second sample was the reason.
        await prisma.rMStock.updateMany({ where: stock, data: { qty: 15 } });
        await decide(s.incoming, request);
        expect(await prisma.qCIssue.count()).toBe(2);
    });

    test("two equal sends at the same time: one decision, and one Goods Issue per sample (T08)", async () => {
        const lot = await seedSampledLot(observer);
        const request = await requestOf(lot, { ...AC44, samples: [sampleOf(5), sampleOf(10, "PRODEV")] });
        const lock = await holdLock(async (tx) => { await tx.$queryRaw`SELECT id FROM qc_incomings WHERE slug = ${lot.slug} FOR UPDATE`; });
        const running = Promise.all([decide(lot, request), decide(lot, request)]);
        await waitForLockWaiters(2);
        await lock.release();

        expect((await running).map((result) => result.replayed).sort()).toEqual([false, true]);
        const rows = await decisionsOf(lot.lot_ids[0]!);
        expect(rows).toHaveLength(1);
        expect(rows[0]!.defects.map((defect) => defect.photos.length)).toEqual([1, 1]);
        expect((await issuesOf(rows[0]!.id)).map((issue) => Number(issue.items[0]!.issued_qty))).toEqual([5, 10]);
        expect(await lotState(lot.lot_slugs[0]!)).toMatchObject({ good: 982, reject: 3, issued: 15 });
        expect(await balanceOf(lot.rm_ids[0]!, lot.qc_warehouse_id, "GOOD", jakartaPeriod())).toBe(982);
        expect((await decide(lot, request)).replayed).toBe(true);
        expect(await issuesOf(rows[0]!.id)).toHaveLength(2);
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
