import { afterAll, afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import * as s3Lib from "../../../lib/s3.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import * as issueService from "../../../modules/application/qc/issue/issue.service.js";
import { connectTestClient } from "../sampling-standard/sampling-standard.fixture.js";
import { boxEntry, countBody, countItem, fortyBoxes, type CountRow } from "./incoming.count-body.fixture.js";
import { NEW_SAMPLE, recheckRow, type CheckRow } from "./incoming.decision-body.fixture.js";
import { finalRequestOf, finish, requestOf } from "./incoming.decision-lot.fixture.js";
import { jakartaDate, SYSTEM_ACTOR } from "./incoming.fixture.js";
import {
    correctNewest, correctionOf, inOrder, issues, lotRowOf, newestOf, newSample, PLAIN_HOLD, save, savedStateOf, seedOlderLots, seedReceivedLots, sendAs, STATE_INVALID,
} from "./incoming.full-inspection.fixture.js";
import { publishNamedVersion, type SeededPlanIncoming } from "./incoming.sampling-plan.fixture.js";
import { cleanupItemAndPlanIncoming } from "./incoming.item-cleanup.fixture.js";

// T12 of docs/plans/2026-12-22-qc-full-inspection-main.md: the units of a "Cek ulang" stay in the lot while they wait for the final
// decision (docs/modules/qc/full-inspection/README.md BR19, A10, AC44, AC46; data.md → Units that stay in the lot).
// Each write is tested at the limit (5 left, refused) and one unit above it (6 left, saved).

const observer = await connectTestClient();
const put = spyOn(s3Lib, "putObject").mockImplementation(async () => {});
const del = spyOn(s3Lib, "deleteObject").mockImplementation(async () => {});
afterAll(async () => {
    put.mockRestore();
    del.mockRestore();
    await observer.end();
});
beforeEach(async () => {
    await cleanupItemAndPlanIncoming();
    await publishNamedVersion(observer, 1, { name: "Umum AQL 4,0", aql: 4 });
});
afterEach(cleanupItemAndPlanIncoming);

const RECHECK = (qty: number): CheckRow => recheckRow(qty > 0 ? issues(qty) : { defects: [] });
const CORRECT_RECHECK_FIRST = { ...STATE_INVALID, message: expect.stringContaining("Koreksi Cek ulang dulu") };
const REST_TOO_SMALL = { ...STATE_INVALID, message: "Sisa lot harus lebih dari 5 untuk issue Cek ulang. Periksa Goods Issue dan Cek Kuantitas lot ini" };

const versionOf = async (seeded: SeededPlanIncoming) => (await lotRowOf(seeded)).version;
const holdOf = async (seeded: SeededPlanIncoming) => (await lotRowOf(seeded)).hold_qty;
/** Everything that a refusal must leave as it was, with the counts of the lot. */
const stateOf = async (seeded: SeededPlanIncoming) => ({ ...(await savedStateOf(seeded)), counts: await prisma.qCCount.count(), coverage: await prisma.purchaseReceiptQuantityCorrection.count() });
const expectRefused = async (seeded: SeededPlanIncoming, call: () => Promise<unknown>, answer: object) => {
    const before = await stateOf(seeded);
    await expect(call()).rejects.toMatchObject(answer);
    expect(await stateOf(seeded)).toEqual(before);
};

/** A counted lot of 1.000 of a COUNT Incoming with a Cek ulang of 5. */
const seedRechecked = async (): Promise<SeededPlanIncoming> => {
    const seeded = await seedOlderLots();
    await save(seeded, RECHECK(5));
    return seeded;
};
type IssueType = "CONSUMPTION" | "LOAN";
const issueRequest = async (seeded: SeededPlanIncoming, quantities: number[], type: IssueType = "CONSUMPTION") => ({
    type, purpose: "SAMPLING" as const, occurred_on: jakartaDate(), recipient_name: "Lab QC", idempotency_key: crypto.randomUUID(),
    ...(type === "LOAN" ? { custodian_location: "Lab QC", due_date: jakartaDate(7) } : { reason: "Sampel uji" }),
    items: await Promise.all(quantities.map(async (qty) => ({ lot_slug: seeded.lot_slugs[0]!, expected_lot_version: await versionOf(seeded), source_condition: "HOLD" as const, qty }))),
});
const take = async (seeded: SeededPlanIncoming, qty: number, type: IssueType = "CONSUMPTION") =>
    (await issueService.create(await issueRequest(seeded, [qty], type), SYSTEM_ACTOR)).issue;
type Issue = Awaited<ReturnType<typeof take>>;
const giveBack = async (seeded: SeededPlanIncoming, loan: Issue, qty: number): Promise<Issue> => (await issueService.recordReturns(loan.slug, {
    expected_version: loan.version, idempotency_key: crypto.randomUUID(),
    event_items: [{ issue_item_slug: loan.items![0]!.slug, qty, expected_lot_version: await versionOf(seeded) }],
}, SYSTEM_ACTOR)).issue;
const EVENT = (issue: Issue) => ({ expected_version: issue.version, idempotency_key: crypto.randomUUID(), reason: "Salah catat" });
/** Reverses the newest return that is not reversed. */
const takeReturnBack = async (loan: Issue): Promise<Issue> => {
    const { slug } = loan.items![0]!.returns.find((row) => !row.reversed)!;
    return (await issueService.reverseReturn(loan.slug, slug, EVENT(loan), SYSTEM_ACTOR)).issue;
};

/** A lot that the receive service made, not counted. */
const seedReceived = async (qty: number, unit = "PCS"): Promise<SeededPlanIncoming> => ({ ...(await seedReceivedLots([qty], unit)), po_slug: "", decision_slugs: [] });
const count = async (seeded: SeededPlanIncoming, row: CountRow) => {
    const view = await incomingService.detail(seeded.slug, SYSTEM_ACTOR);
    return incomingService.recordCounts(seeded.slug, countBody(view, [countItem(await lotRowOf(seeded), { unit: "PCS", ...row })]), SYSTEM_ACTOR);
};
const correctCount = async (seeded: SeededPlanIncoming, replacement?: CountRow) => {
    const [view, row] = [await incomingService.detail(seeded.slug, SYSTEM_ACTOR), await lotRowOf(seeded)];
    return incomingService.correct(seeded.slug, {
        expected_version: view.version, idempotency_key: crypto.randomUUID(), correction_kind: "COUNT", reason: "Salah hitung",
        source_event_slug: row.counts.filter((entry) => !entry.reversed).at(-1)!.slug,
        expected_po_version: view.po.version,
        ...(replacement && { count_items: [countItem(row, { unit: "PCS", ...replacement })] as [ReturnType<typeof countItem>] }),
    }, SYSTEM_ACTOR);
};
const SURPLUS = (actual_qty: number): CountRow => ({ actual_qty, over_receipt_reason: "Supplier kirim lebih", confirm_over_tolerance: true });

describe("AC46: a Goods Issue from HOLD", () => {
    test("995 of 1.000 is refused, in one line and in two; 994 is saved and leaves 6", async () => {
        const seeded = await seedRechecked();
        await expectRefused(seeded, () => take(seeded, 995), CORRECT_RECHECK_FIRST);
        await expectRefused(seeded, () => take(seeded, 995, "LOAN"), CORRECT_RECHECK_FIRST);
        await expectRefused(seeded, async () => issueService.create(await issueRequest(seeded, [500, 495]), SYSTEM_ACTOR), CORRECT_RECHECK_FIRST);
        await take(seeded, 994);
        expect(await holdOf(seeded)).toBe(6);
        await expectRefused(seeded, () => take(seeded, 1), CORRECT_RECHECK_FIRST);
    });

    test("without a Cek ulang that waits, all units can leave: after its correction, and after a Cek ulang without issues", async () => {
        const seeded = await seedRechecked();
        await correctNewest(seeded, SYSTEM_ACTOR);
        await save(seeded, RECHECK(0));
        await take(seeded, 1000);
        expect(await holdOf(seeded)).toBe(0);
    });

    test("one lot at its limit refuses a Goods Issue of two lots, and nothing of the other lot leaves", async () => {
        const seeded = await seedOlderLots({ received: "1000", counted: "1000" }, { received: "1000", counted: "1000" });
        await save(seeded, RECHECK(5), SYSTEM_ACTOR, 1);
        const versions = [await lotRowOf(seeded, 0), await lotRowOf(seeded, 1)].map((row) => row.version);
        const request = (second: number) => ({
            type: "CONSUMPTION" as const, purpose: "SAMPLING" as const, occurred_on: jakartaDate(), recipient_name: "Lab QC", reason: "Sampel uji", idempotency_key: crypto.randomUUID(),
            items: [1000, second].map((qty, index) => ({ lot_slug: seeded.lot_slugs[index]!, expected_lot_version: versions[index]!, source_condition: "HOLD" as const, qty })),
        });
        await expectRefused(seeded, () => issueService.create(request(995), SYSTEM_ACTOR), CORRECT_RECHECK_FIRST);
        await issueService.create(request(994), SYSTEM_ACTOR);
        expect([(await lotRowOf(seeded, 0)).hold_qty, (await lotRowOf(seeded, 1)).hold_qty]).toEqual([0, 6]);
    });
});

describe("AC46: the reversal of a loan return", () => {
    for (const { taken, left } of [{ taken: 895, left: 5 }, { taken: 894, left: 6 }]) {
        test(`a reversal of 100 that leaves ${left} is ${left > 5 ? "saved" : "refused"}`, async () => {
            const seeded = await seedRechecked();
            const loan = await giveBack(seeded, await take(seeded, 100, "LOAN"), 100);
            await take(seeded, taken);
            if (left > 5) {
                await takeReturnBack(loan);
                expect(await holdOf(seeded)).toBe(left);
            } else await expectRefused(seeded, () => takeReturnBack(loan), CORRECT_RECHECK_FIRST);
        });
    }

    test("after the final decision posted the 5, the limit is gone; the correction of that decision brings it back", async () => {
        const seeded = await seedRechecked();
        const loan = await take(seeded, 994, "LOAN");
        await save(seeded, {});
        await finish(seeded, await finalRequestOf(seeded));
        expect(await lotRowOf(seeded)).toMatchObject({ good_qty: 1, reject_qty: 5, hold_qty: 0 });
        // Nothing waits: the return and its reversal go down to 0, and so does a Goods Issue of the returned units.
        const again = await giveBack(seeded, await takeReturnBack(await giveBack(seeded, loan, 994)), 994);
        const all = await take(seeded, 994);
        await issueService.reverse(all.slug, EVENT(all), SYSTEM_ACTOR);
        expect(await holdOf(seeded)).toBe(994);

        // The 5 wait again after the correction of the decision. The Release goes too, because it blocks every issue from HOLD.
        await correctNewest(seeded, SYSTEM_ACTOR);
        await correctNewest(seeded, SYSTEM_ACTOR);
        expect(await holdOf(seeded)).toBe(1000);
        const one = await take(seeded, 1);
        await expectRefused(seeded, () => takeReturnBack(again), CORRECT_RECHECK_FIRST);
        await issueService.reverse(one.slug, EVENT(one), SYSTEM_ACTOR);
        await takeReturnBack(again);
        expect(await holdOf(seeded)).toBe(6);
    });
});

describe("AC44: a count of a lot with a Cek ulang of 5", () => {
    test("a count of 5 or less is refused and stores nothing; a Hold of 5 moves nothing, and its Release is refused; 6 is saved", async () => {
        const seeded = await seedReceived(1000);
        await save(seeded, RECHECK(5));
        for (const actual_qty of [5, 3, 0]) await expectRefused(seeded, () => count(seeded, { actual_qty }), CORRECT_RECHECK_FIRST);
        await count(seeded, { actual_qty: 5, outcome: "HOLD" });
        expect(await lotRowOf(seeded)).toMatchObject({ hold_qty: 1000, counted_at: null });
        await expectRefused(seeded, () => count(seeded, { actual_qty: 5 }), CORRECT_RECHECK_FIRST);
        await count(seeded, { actual_qty: 6 });
        expect(await holdOf(seeded)).toBe(6);
    });

    test("the result of Hitung 100% follows the same limit: 5 is refused and the order stays open, 6 is saved", async () => {
        const seeded = await seedReceived(1000);
        await save(seeded, RECHECK(5));
        const send = async (entry: Parameters<typeof boxEntry>[1]) => {
            const view = await incomingService.detail(seeded.slug, SYSTEM_ACTOR);
            return incomingService.recordCounts(seeded.slug, countBody(view, [{ ...boxEntry(await lotRowOf(seeded), entry), ...(entry.full_count && { outcome: undefined }) }]), SYSTEM_ACTOR);
        };
        const full = (content: number) => ({ box_lines: [{ box_content_qty: content, box_count: 1, has_remainder_box: false }], opened_box_count: 1, full_count: true as const });
        await send({ ...fortyBoxes(998), outcome: "HOLD", full_inspection: true });
        await expectRefused(seeded, () => send(full(5)), CORRECT_RECHECK_FIRST);
        await send(full(6));
        expect(await holdOf(seeded)).toBe(6);
    });

    test("without a Cek ulang that counts, a count of 0 is saved as today (AC32)", async () => {
        const seeded = await seedReceived(1000);
        await save(seeded, RECHECK(5));
        await correctNewest(seeded, SYSTEM_ACTOR);
        await count(seeded, { actual_qty: 0 });
        expect(await holdOf(seeded)).toBe(0);
    });

    test("a count reversal that leaves 5 is refused, also with a replacement of 5; a replacement of 6 is saved", async () => {
        const seeded = await seedReceived(5);
        await count(seeded, SURPLUS(1000));
        await save(seeded, RECHECK(5));
        await expectRefused(seeded, () => correctCount(seeded), CORRECT_RECHECK_FIRST);
        await expectRefused(seeded, () => correctCount(seeded, { actual_qty: 5 }), CORRECT_RECHECK_FIRST);
        await correctCount(seeded, SURPLUS(6));
        expect(await holdOf(seeded)).toBe(6);
    });

    // A Cek ulang or a Hold posts no quantity, so the balance after the reversal is final. Jumlah diterima is that balance.
    for (const unit of ["PCS", "KG"]) {
        const seedSurplus = async (received: number) => {
            const seeded = await seedReceived(received, unit);
            await count(seeded, { ...SURPLUS(1000), unit });
            await save(seeded, RECHECK(5));
            return seeded;
        };
        for (const outcome of ["HOLD", "RECHECK"] as const) {
            test(`${unit}: a replacement with ${outcome} is refused when the reversal leaves 5, and saved when it leaves 6`, async () => {
                const atLimit = await seedSurplus(5);
                await expectRefused(atLimit, () => correctCount(atLimit, { actual_qty: 900, outcome, unit }), CORRECT_RECHECK_FIRST);
                expect(await holdOf(atLimit)).toBe(1000);

                const above = await seedSurplus(6);
                await correctCount(above, { actual_qty: 900, outcome, unit });
                const row = await lotRowOf(above);
                expect(row).toMatchObject({ hold_qty: 6, counted_at: null });
                expect(row.counts.filter((entry) => !entry.reversed).map((entry) => entry.outcome)).toEqual([outcome]);
            });
        }
        test(`${unit}: a RELEASED replacement of 6 is saved, also when the reversal alone leaves 5`, async () => {
            const seeded = await seedSurplus(5);
            await correctCount(seeded, { ...SURPLUS(6), unit });
            expect(await holdOf(seeded)).toBe(6);
        });
    }

    test("a count reversal that leaves 6 is saved", async () => {
        const seeded = await seedReceived(6);
        await count(seeded, SURPLUS(1000));
        await save(seeded, RECHECK(5));
        await correctCount(seeded);
        expect(await holdOf(seeded)).toBe(6);
    });
});

describe("AC44: the correction of a quality check brings a Cek ulang of 5 back", () => {
    /** Cek ulang 5, Hold 9, then "Cek lagi" without issues: nothing waits until a corrector reverses the Cek lagi. */
    const replaceChecks = async (seeded: SeededPlanIncoming) => {
        await save(seeded, RECHECK(5));
        await save(seeded, PLAIN_HOLD);
        await save(seeded, await newSample(seeded, { ...NEW_SAMPLE, ...RECHECK(0) }));
    };
    const seedReplaced = async () => {
        const seeded = await seedOlderLots();
        await replaceChecks(seeded);
        return seeded;
    };
    const correct = (seeded: SeededPlanIncoming) => correctNewest(seeded, SYSTEM_ACTOR);
    const expectSaved = async (seeded: SeededPlanIncoming, left: number) => {
        await correct(seeded);
        expect(await lotRowOf(seeded)).toMatchObject({ quality_status: "HOLD", hold_qty: left });
    };

    test("with 6 left the correction is saved", async () => {
        const seeded = await seedReplaced();
        await take(seeded, 994);
        await expectSaved(seeded, 6);
    });

    test("with a loan of 995 it is refused; after 1 unit returns it is saved", async () => {
        const seeded = await seedReplaced();
        const loan = await take(seeded, 995, "LOAN");
        await expectRefused(seeded, () => correct(seeded), REST_TOO_SMALL);
        await giveBack(seeded, loan, 1);
        await expectSaved(seeded, 6);
    });

    test("with a wrong permanent issue of 995 it is refused; after 'Balik Pengeluaran' it is saved", async () => {
        const seeded = await seedReplaced();
        const wrong = await take(seeded, 995);
        await expectRefused(seeded, () => correct(seeded), REST_TOO_SMALL);
        await issueService.reverse(wrong.slug, EVENT(wrong), SYSTEM_ACTOR);
        await expectSaved(seeded, 1000);
    });

    test("with a right consumption of 995 it stays refused", async () => {
        const seeded = await seedReplaced();
        await take(seeded, 995);
        for (let attempt = 0; attempt < 2; attempt += 1) await expectRefused(seeded, () => correct(seeded), REST_TOO_SMALL);
    });

    test("with a low count of 5 it is refused; after the count is corrected to 1.000 it is saved", async () => {
        const seeded = await seedReceived(1000);
        await replaceChecks(seeded);
        await count(seeded, { actual_qty: 5 });
        await expectRefused(seeded, () => correct(seeded), REST_TOO_SMALL);
        await correctCount(seeded, { actual_qty: 1000 });
        await expectSaved(seeded, 1000);
    });
});

describe("a Cek ulang and another write at once (T07, D14)", () => {
    const recheckRequest = async (seeded: SeededPlanIncoming) => sendAs.bind(null, seeded, await requestOf(seeded, RECHECK(5)), SYSTEM_ACTOR);

    test("the Cek ulang first: the Goods Issue of 995 gets STALE_VERSION, and with the new version the limit", async () => {
        const seeded = await seedOlderLots();
        const [recheck, issue] = [await recheckRequest(seeded), await issueRequest(seeded, [995])];
        expect(await inOrder(seeded, recheck, () => issueService.create(issue, SYSTEM_ACTOR))).toEqual(["saved", "STALE_VERSION"]);
        await expectRefused(seeded, () => take(seeded, 995), CORRECT_RECHECK_FIRST);
    });

    test("the Goods Issue of 995 first: the Cek ulang of 5 gets STALE_VERSION, and with the new version nothing is left to check", async () => {
        const seeded = await seedOlderLots();
        const [recheck, issue] = [await recheckRequest(seeded), await issueRequest(seeded, [995])];
        expect(await inOrder(seeded, () => issueService.create(issue, SYSTEM_ACTOR), recheck)).toEqual(["saved", "STALE_VERSION"]);
        await expectRefused(seeded, () => save(seeded, RECHECK(5)), { statusCode: 422 });
    });

    // The reversal of a return names only the version of the Goods Issue, so only the read after the lot lock can refuse it.
    const seedReturned = async () => {
        const seeded = await seedOlderLots();
        const loan = await giveBack(seeded, await take(seeded, 995, "LOAN"), 900);
        return { seeded, loan };
    };

    test("the Cek ulang first: the reversal of a return of 900 reads it after the lock and is refused", async () => {
        const { seeded, loan } = await seedReturned();
        expect(await inOrder(seeded, await recheckRequest(seeded), () => takeReturnBack(loan))).toEqual(["saved", "QC_STATE_INVALID"]);
        expect([await holdOf(seeded), (await newestOf(seeded)).result]).toEqual([905, "RECHECK"]);
    });

    test("the reversal of the return first: the Cek ulang gets STALE_VERSION and stores nothing", async () => {
        const { seeded, loan } = await seedReturned();
        expect(await inOrder(seeded, () => takeReturnBack(loan), await recheckRequest(seeded))).toEqual(["saved", "STALE_VERSION"]);
        expect(await holdOf(seeded)).toBe(5);
        expect(await prisma.qCDecision.count({ where: { lot_id: seeded.lot_ids[0]! } })).toBe(0);
    });

    test("a correction that brings the 5 back and a Goods Issue at once give one valid order", async () => {
        const seeded = await seedRechecked();
        await save(seeded, PLAIN_HOLD);
        await save(seeded, await newSample(seeded, { ...NEW_SAMPLE, ...RECHECK(0) }));
        const [correction, issue] = [await correctionOf(seeded, (await newestOf(seeded)).slug), await issueRequest(seeded, [995])];
        expect(await inOrder(seeded, () => incomingService.correct(seeded.slug, correction, SYSTEM_ACTOR), () => issueService.create(issue, SYSTEM_ACTOR))).toEqual(["saved", "STALE_VERSION"]);
    });
});
