import { afterAll, afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import prisma from "../../../config/prisma.js";
import * as s3Lib from "../../../lib/s3.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import * as issueService from "../../../modules/application/qc/issue/issue.service.js";
import { holdLock, waitForLockWaiters } from "../../fixtures/race.js";
import { connectTestClient } from "../sampling-standard/sampling-standard.fixture.js";
import { decisionsOf, requestOf } from "./incoming.decision-lot.fixture.js";
import { jakartaDate, LOCAL_PURCHASE_KEYS, staffActor, SYSTEM_ACTOR } from "./incoming.fixture.js";
import {
    KEPALA_QC, save, saveDestructiveSort, seedDirectLot, seedDirectSpecialLot, seedOlderLots, sendAs, SORT, sortResult, STAFF,
} from "./incoming.full-inspection.fixture.js";
import { cleanupPlanIncoming, decisionStateOf, type SeededPlanIncoming } from "./incoming.sampling-plan.fixture.js";

// T9 of docs/plans/2026-12-22-qc-full-inspection-main.md: the races of the result of "Sortir 100%" (docs/modules/qc/full-inspection/flow.md
// → Locks). A test holds the Incoming row until both requests wait, so the queue decides the order. Each refused call names its code (L611).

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

const REVERSER = staffActor([PERMISSIONS.qc.issueReverse, ...LOCAL_PURCHASE_KEYS]);
const outcome = (call: Promise<unknown>) => call.then(() => "saved", (error: { code?: string }) => error.code ?? String(error));
/** Runs the two requests behind the held Incoming row, in the given order. */
const inOrder = async (seeded: SeededPlanIncoming, first: () => Promise<unknown>, second: () => Promise<unknown>): Promise<string[]> => {
    const holder = await holdLock(async (tx) => {
        await tx.$queryRaw`SELECT id FROM qc_incomings WHERE id = ${seeded.id}::uuid FOR UPDATE`;
    });
    const winner = outcome(first());
    await waitForLockWaiters(1);
    const loser = outcome(second());
    await waitForLockWaiters(2);
    await holder.release();
    return Promise.all([winner, loser]);
};
const resultsOf = async (seeded: SeededPlanIncoming) => (await decisionsOf(seeded.lot_ids[0]!)).filter((row) => row.checked_qty !== null).length;
const lotVersion = async (seeded: SeededPlanIncoming) => (await prisma.qCLot.findUniqueOrThrow({ where: { id: seeded.lot_ids[0]! } })).version;

type Rival = { name: string; /** The code of the rival after the result. */ loses: string; seed: () => Promise<{ seeded: SeededPlanIncoming; checked: number; rival: () => Promise<unknown> }> };
const rivals: Rival[] = [
    {
        name: "the reversal of a destructive Goods Issue",
        loses: "QC_LOT_SORTED",
        seed: async () => {
            const seeded = await seedDirectSpecialLot(observer);
            await saveDestructiveSort(seeded);
            const issue = await prisma.qCIssue.findFirstOrThrow();
            const body = { expected_version: issue.version, idempotency_key: crypto.randomUUID(), reason: "Salah uji" };
            return { seeded, checked: 984, rival: () => issueService.reverse(issue.slug, body, REVERSER) };
        },
    },
    {
        name: "the return of a loan",
        loses: "STALE_VERSION",
        seed: async () => {
            await seedDirectLot(observer);
            const seeded = await seedOlderLots();
            const { issue } = await issueService.create({
                type: "LOAN", purpose: "PRODEV", occurred_on: jakartaDate(), recipient_name: "Lab R&D", custodian_location: "Lab R&D", due_date: jakartaDate(7), idempotency_key: crypto.randomUUID(),
                items: [{ lot_slug: seeded.lot_slugs[0]!, expected_lot_version: await lotVersion(seeded), source_condition: "HOLD", qty: 10 }],
            }, SYSTEM_ACTOR);
            await save(seeded, SORT, STAFF);
            const body = {
                expected_version: issue.version, idempotency_key: crypto.randomUUID(),
                event_items: [{ issue_item_slug: issue.items![0]!.slug, qty: 10, expected_lot_version: await lotVersion(seeded) }],
            };
            return { seeded, checked: 981, rival: () => issueService.recordReturns(issue.slug, body, SYSTEM_ACTOR) };
        },
    },
    {
        name: "the correction of the count",
        loses: "STALE_VERSION",
        seed: async () => {
            const seeded = await seedDirectLot(observer);
            await save(seeded, SORT, STAFF);
            const view = await incomingService.detail(seeded.slug, SYSTEM_ACTOR);
            const body = {
                expected_version: view.version, expected_po_version: view.po.version, idempotency_key: crypto.randomUUID(), correction_kind: "COUNT" as const,
                source_event_slug: view.items![0]!.lots[0]!.counts[0]!.slug, reason: "Salah hitung",
            };
            return { seeded, checked: 991, rival: () => incomingService.correct(seeded.slug, body, SYSTEM_ACTOR) };
        },
    },
];

describe("a result against another request of the lot (T07, D14)", () => {
    for (const { name, loses, seed } of rivals) {
        test(`the result first: ${name} gets ${loses}, and the undecided quantity stays`, async () => {
            const { seeded, checked, rival } = await seed();
            const request = await requestOf(seeded, sortResult(checked));
            const before = await decisionStateOf(seeded);

            expect(await inOrder(seeded, () => sendAs(seeded, request, STAFF), rival)).toEqual(["saved", loses]);

            expect(await resultsOf(seeded)).toBe(1);
            const after = await decisionStateOf(seeded);
            expect([after.movements, after.balances]).toEqual([before.movements, before.balances]);
        });

        test(`${name} first: the result gets STALE_VERSION and is not stored`, async () => {
            const { seeded, checked, rival } = await seed();
            const request = await requestOf(seeded, sortResult(checked));

            expect(await inOrder(seeded, rival, () => sendAs(seeded, request, STAFF))).toEqual(["saved", "STALE_VERSION"]);

            expect(await resultsOf(seeded)).toBe(0);
        });
    }

    test("AB3: two users save a result at the same time: one is stored, the other gets STALE_VERSION", async () => {
        const seeded = await seedDirectLot(observer);
        await save(seeded, SORT, STAFF);
        const [first, second] = [await requestOf(seeded, sortResult(991, 91)), await requestOf(seeded, sortResult(991, 90))];

        expect(await inOrder(seeded, () => sendAs(seeded, first, STAFF), () => sendAs(seeded, second, { ...KEPALA_QC, id: SYSTEM_ACTOR.id }))).toEqual(["saved", "STALE_VERSION"]);

        const rows = await decisionsOf(seeded.lot_ids[0]!);
        expect(rows.filter((row) => row.checked_qty !== null).map((row) => Number(row.defects[0]!.defect_qty))).toEqual([91]);
    });

    test("ten parallel sends of one result store it once; the others replay the first answer", async () => {
        const seeded = await seedDirectLot(observer);
        await save(seeded, SORT, STAFF);
        const request = await requestOf(seeded, sortResult(991, 91));

        const answers = await Promise.all(Array.from({ length: 10 }, () => sendAs(seeded, request, STAFF)));

        const first = answers.filter((answer) => !answer.replayed);
        expect(first).toHaveLength(1);
        for (const answer of answers) expect(answer.incoming).toEqual(first[0]!.incoming);
        expect(await resultsOf(seeded)).toBe(1);
    });
});
