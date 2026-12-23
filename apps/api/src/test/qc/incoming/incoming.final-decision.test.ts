import { afterAll, afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { summarizeFinalDecision } from "@erp/shared/qc/incoming/final-decision-calculation";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import prisma from "../../../config/prisma.js";
import { itemBalance } from "../../fixtures/transfer.js";
import * as s3Lib from "../../../lib/s3.js";
import type { FinalDecisionInput } from "../../../modules/application/qc/incoming/incoming.final-decision.service.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import { changeSupplierBatches } from "../../../modules/application/qc/incoming/incoming.supplier-batch.service.js";
import { loadDecisionHistory, toDecisionLot } from "../../../modules/application/qc/incoming/internal/incoming-decision-rules.shared.js";
import { lockItemLots, toQty } from "../../../modules/application/qc/internal/qc.shared.js";
import * as samplingStandardService from "../../../modules/application/qc/sampling-standard/sampling-standard.service.js";
import * as issueService from "../../../modules/application/qc/issue/issue.service.js";
import { QueryQCIssueSchema } from "../../../modules/application/qc/issue/issue.schema.js";
import { holdLock, waitForLockWaiters } from "../../fixtures/race.js";
import { connectTestClient } from "../sampling-standard/sampling-standard.fixture.js";
import { destructiveTest, seedSpecialTestLot, specialCheckOf, VISUAL_THREE } from "../../purchase/po/reject-followup.fixture.js";
import { defectItem, specialTestItem } from "./incoming.decision-body.fixture.js";
import { decide, decisionsOf, finalRequestOf, finish, issuePaths, requestOf, THREE } from "./incoming.decision-lot.fixture.js";
import { jakartaDate, LOCAL_PURCHASE_KEYS, staffActor, SYSTEM_ACTOR } from "./incoming.fixture.js";
import { cleanupPlanIncoming, countedLot, decisionStateOf, pcsItem, publishNamedVersion, seedPlanIncoming } from "./incoming.sampling-plan.fixture.js";

// The final decision of a lot on items (final-decision BR15-BR20, AC16-AC21, AC24, AB1-AB6; design BR2, BR9, BR13): the samples, the stock,
// and the Penyerahan to the destination in one save. HOLD leaves Gudang QC as GOOD and REJECT; each sample is a Goods Issue that takes GOOD.
// The lot of AC16: 1.000 on the delivery note, 998 counted, 3 rejects in the quality check. The destination kind follows the item type
// (BR13, QC_DESTINATION_MISMATCH): there is no FG pair. The services are called directly (plan N1).

const observer = await connectTestClient();
const put = spyOn(s3Lib, "putObject").mockImplementation(async () => {});
const del = spyOn(s3Lib, "deleteObject").mockImplementation(async () => {});
afterAll(async () => {
    put.mockRestore();
    del.mockRestore();
    await observer.end();
});
const cleanup = async () => {
    await cleanupPlanIncoming();
    await prisma.warehouse.deleteMany({ where: { slug: { startsWith: "piqc-fd-" } } });
};
beforeEach(cleanup);
afterEach(cleanup);

type Sample = NonNullable<FinalDecisionInput["samples"]>[number];
const sampleOf = (qty: number, purpose: Sample["purpose"] = "SAMPLING"): Sample => ({ purpose, recipient_name: purpose === "PRODEV" ? "Tim Prodev" : "Lab QC", qty, purpose_detail: `Uji ${qty}` });
const AC16 = [sampleOf(5), sampleOf(10, "PRODEV"), sampleOf(2, "OTHER")];

const destinationWarehouse = (kind: "RM" | "FG") => prisma.warehouse.create({
    data: {
        slug: `piqc-fd-${crypto.randomUUID().slice(0, 8)}`, name: `Gudang ${kind} fd`, type: [kind === "FG" ? "FINISH_GOODS" : "RAW_MATERIAL"], stock_role: "STANDARD", updated_by: "final-decision-test",
    },
    select: { id: true, slug: true },
});

/** A counted lot in Gudang QC with its destination, before the quality check. `fg` makes the destination an FG warehouse. */
const seedCounted = async (input: { counted?: string; fg?: boolean; item?: "FG"; destination?: boolean; batch?: string | null } = {}) => {
    await publishNamedVersion(observer, 1, { name: "Umum AQL 4,0", aql: 4 });
    const lot = await seedPlanIncoming(
        [{ ...pcsItem({ received: "1000", counted: input.counted ?? "998", ...(input.batch !== undefined && { supplier_batch: input.batch }) }), ...(input.item && { item_type: input.item }) }],
        { coverage_rule: "COUNT", hold_balance: true },
    );
    await prisma.qCIncoming.update({ where: { id: lot.id }, data: { coverage_rule: "DIRECT" } });
    const gudang = await destinationWarehouse(input.fg ? "FG" : "RM");
    if (input.destination !== false) {
        await prisma.qCIncomingItem.updateMany({ where: { incoming_id: lot.id }, data: { destination_warehouse_id: gudang.id, destination_kind: input.fg ? "FG" : "RM" } });
        await prisma.qCLot.updateMany({ where: { incoming_id: lot.id }, data: { destination_warehouse_id: gudang.id } });
    }
    const balance = async (warehouseId: string, condition: "GOOD" | "HOLD" | "REJECT") => (await itemBalance(lot.item_ids[0]!, warehouseId, condition)).qty;
    return {
        ...lot, gudang,
        stock: async () => ({
            destination: await balance(gudang.id, "GOOD"),
            good: await balance(lot.qc_warehouse_id, "GOOD"), hold: await balance(lot.qc_warehouse_id, "HOLD"), reject: await balance(lot.qc_warehouse_id, "REJECT"),
        }),
    };
};
const seedReleased = async (input: Parameters<typeof seedCounted>[0] = {}) => {
    const lot = await seedCounted(input);
    await decide(lot, await requestOf(lot, { defects: THREE }));
    return lot;
};
type Lot = Awaited<ReturnType<typeof seedCounted>>;
const finalOf = async (lot: Lot) => (await decisionsOf(lot.lot_ids[0]!)).at(-1)!;
const issuesOf = (decisionId: string) => prisma.qCIssue.findMany({ where: { decision_id: decisionId }, orderBy: { issue_number: "asc" }, include: { items: true } });
const handoversOf = (lot: Lot) => prisma.qCHandover.findMany({ where: { items: { some: { lot_id: lot.lot_ids[0]! } } }, include: { items: true } });
const lotState = async (lot: Lot) => {
    const row = await prisma.qCLot.findUniqueOrThrow({ where: { id: lot.lot_ids[0]! } });
    return { good: Number(row.good_qty), reject: Number(row.reject_qty), hold: Number(row.hold_qty), issued: Number(row.issued_permanent_qty), allocated: Number(row.allocated_good_qty), batch: row.supplier_batch };
};
const everything = async (lot: Lot) => [await decisionStateOf(lot), await lot.stock(), await prisma.qCIssue.count(), await prisma.qCHandover.count()];

describe("save", () => {
    test("AC18, AC21, AC46: samples 5, 10, and 2 leave 978 that wait for the destination, REJECT 3, three Goods Issues, one Penyerahan, and a follow-up of 3", async () => {
        const lot = await seedReleased();
        expect(await lot.stock()).toEqual({ destination: 0, good: 0, hold: 998, reject: 0 });

        const { incoming, replayed } = await finish(lot, await finalRequestOf(lot, { samples: AC16, notes: "Batch pertama" }));

        expect([replayed, incoming.status]).toEqual([false, "INSPECTION_COMPLETED"]);
        // HOLD −998, GOOD +995 and REJECT +3 at Gudang QC; the three samples take 17 GOOD (adapter, item unit).
        expect(await lot.stock()).toEqual({ destination: 0, good: 978, hold: 0, reject: 3 });
        const final = await finalOf(lot);
        const [release] = await decisionsOf(lot.lot_ids[0]!);
        expect(final).toMatchObject({ result: "DECIDED", sample_decision_id: release!.id, notes: "Batch pertama", defects: [] });
        expect([final.good_qty, final.reject_qty].map(Number)).toEqual([995, 3]);
        expect(final.sampling_plan).toMatchObject({ sample_size: 80, ac: 7 });
        const issues = await issuesOf(final.id);
        expect(issues.map((issue) => [issue.type, issue.status, issue.purpose, issue.recipient_name, issue.purpose_detail, Number(issue.items[0]!.issued_qty), issue.items[0]!.source_condition])).toEqual([
            ["CONSUMPTION", "POSTED", "SAMPLING", "Lab QC", "Uji 5", 5, "GOOD"],
            ["CONSUMPTION", "POSTED", "PRODEV", "Tim Prodev", "Uji 10", 10, "GOOD"],
            ["CONSUMPTION", "POSTED", "OTHER", "Lab QC", "Uji 2", 2, "GOOD"],
        ]);
        const [handover, ...more] = await handoversOf(lot);
        expect(more).toEqual([]);
        // The goods stay in Gudang QC until the destination receives them (BR37): the Penyerahan only reserves the GOOD.
        expect(handover).toMatchObject({ status: "SENT", destination_warehouse_id: lot.gudang.id, destination_kind: "RM", handover_number: expect.stringMatching(/^QCH-\d{6}-\d{5}$/) });
        expect(handover!.items.map((item) => [Number(item.qty), item.fg_id])).toEqual([[978, null]]);
        expect((await prisma.purchaseRejectFollowup.findMany({ where: { qc_lot_id: lot.lot_ids[0]! } })).map((row) => [Number(row.reject_qty), row.status])).toEqual([[3, "PENDING"]]);
        expect(await lotState(lot)).toMatchObject({ good: 978, reject: 3, hold: 0, issued: 17, allocated: 978 });
    });

    test("AC24: a surplus of 10 and 3 rejects give Good 1.007, all of it for the destination", async () => {
        const lot = await seedReleased({ counted: "1010" });

        await finish(lot, await finalRequestOf(lot));

        expect(Number((await finalOf(lot)).good_qty)).toBe(1007);
        expect((await handoversOf(lot))[0]!.items.map((item) => Number(item.qty))).toEqual([1007]);
        expect(await lot.stock()).toEqual({ destination: 0, good: 1007, hold: 0, reject: 3 });
    });

    test("AC20: samples of the whole Good make no Penyerahan", async () => {
        const lot = await seedReleased();

        await finish(lot, await finalRequestOf(lot, { samples: [sampleOf(990), sampleOf(5)] }));

        expect(await lot.stock()).toEqual({ destination: 0, good: 0, hold: 0, reject: 3 });
        expect(await handoversOf(lot)).toEqual([]);
    });

    test("a lot without a destination keeps its Good in Gudang QC", async () => {
        const lot = await seedReleased({ destination: false });

        await finish(lot, await finalRequestOf(lot, { samples: [sampleOf(5)] }));

        expect(await lot.stock()).toEqual({ destination: 0, good: 990, hold: 0, reject: 3 });
        expect(await handoversOf(lot)).toEqual([]);
    });

    test("BR9, BR15: a sample of 1.5 of an FG item is refused 422 QC_ITEM_UNIT_QTY_INVALID, and nothing is stored", async () => {
        const lot = await seedReleased({ fg: true, item: "FG" });
        const before = await everything(lot);

        await expect(finish(lot, await finalRequestOf(lot, { samples: [sampleOf(1.5)] }))).rejects.toMatchObject({ statusCode: 422, code: "QC_ITEM_UNIT_QTY_INVALID" });

        expect(await everything(lot)).toEqual(before);
    });

    describe("QC chooses the warehouse (final-decision BR26, design BR13)", () => {
        test("AC35: the goods go to the chosen warehouse, not to the stored one", async () => {
            const lot = await seedReleased();
            const other = await destinationWarehouse("RM");

            await finish(lot, await finalRequestOf(lot, { destination_warehouse_slug: other.slug }));

            expect((await handoversOf(lot))[0]).toMatchObject({ destination_warehouse_id: other.id, destination_kind: "RM" });
        });

        test("AC35: a lot without a destination takes the chosen one", async () => {
            const lot = await seedReleased({ destination: false });

            await finish(lot, await finalRequestOf(lot, { destination_warehouse_slug: lot.gudang.slug }));

            expect((await handoversOf(lot))[0]).toMatchObject({ destination_warehouse_id: lot.gudang.id });
        });

        test("AB6, BR13: an unknown warehouse is refused, and an FG warehouse is refused for an RM item with QC_DESTINATION_MISMATCH (no FG pair)", async () => {
            const lot = await seedReleased();
            const fgWarehouse = await destinationWarehouse("FG");
            const before = await everything(lot);

            await expect(finish(lot, await finalRequestOf(lot, { destination_warehouse_slug: "gudang-tidak-ada" }))).rejects.toMatchObject({ statusCode: 422, code: "WAREHOUSE_STOCK_ROLE_INVALID" });
            await expect(finish(lot, await finalRequestOf(lot, { destination_warehouse_slug: fgWarehouse.slug }))).rejects.toMatchObject({ statusCode: 400, code: "QC_DESTINATION_MISMATCH" });

            expect(await everything(lot)).toEqual(before);
        });

        test("BR13: an FG item goes to an FG warehouse, and another RM warehouse is refused for it", async () => {
            const lot = await seedReleased({ fg: true, item: "FG" });
            const rmWarehouse = await destinationWarehouse("RM");
            const fgWarehouse = await destinationWarehouse("FG");

            await expect(finish(lot, await finalRequestOf(lot, { destination_warehouse_slug: rmWarehouse.slug }))).rejects.toMatchObject({ code: "QC_DESTINATION_MISMATCH" });
            await finish(lot, await finalRequestOf(lot, { destination_warehouse_slug: fgWarehouse.slug }));

            expect((await handoversOf(lot))[0]).toMatchObject({ destination_warehouse_id: fgWarehouse.id, destination_kind: "FG" });
        });
    });
});

describe("refusals store nothing", () => {
    test("AC17: samples of 996 are refused with the highest quantity and its unit", async () => {
        const lot = await seedReleased();
        const before = await everything(lot);

        const error = await finish(lot, await finalRequestOf(lot, { samples: [sampleOf(990), sampleOf(6)] })).then(() => null, (reason: unknown) => reason);

        expect(error).toMatchObject({ statusCode: 422, details: [{ path: ["samples"], message: "Paling banyak 995 PCS" }] });
        expect(await issuePaths(Promise.reject(error))).toEqual([["samples"]]);
        expect(await everything(lot)).toEqual(before);
    });

    test("AC19: an archived destination is refused, and no stock moves", async () => {
        const lot = await seedReleased();
        await prisma.warehouse.update({ where: { id: lot.gudang.id }, data: { deleted_at: new Date() } });
        const before = await everything(lot);

        await expect(finish(lot, await finalRequestOf(lot, { samples: AC16 }))).rejects.toMatchObject({ statusCode: 409, code: "WAREHOUSE_ARCHIVED" });

        expect(await everything(lot)).toEqual(before);
    });

    test("AB3: a lot without a quality Release is refused: not checked, Cek ulang, or HOLD", async () => {
        const lot = await seedCounted();
        const refused = async () => expect(finish(lot, await finalRequestOf(lot))).rejects.toMatchObject({ statusCode: 400, code: "QC_STATE_INVALID" });

        await refused();
        await decide(lot, await requestOf(lot, { result: "RECHECK", defects: THREE, deviation_reason: "Sampel salah ambil" }));
        await refused();
        await decide(lot, await requestOf(lot, { result: "HOLD", defects: [defectItem(9)] }));
        await refused();

        expect(await lot.stock()).toMatchObject({ hold: 998, destination: 0 });
    });

    test("a decided lot refuses a second final decision, and an old version answers 409", async () => {
        const lot = await seedReleased();
        const request = await finalRequestOf(lot);

        await expect(finish(lot, { ...request, expected_lot_version: request.expected_lot_version - 1 })).rejects.toMatchObject({ statusCode: 409, code: "STALE_VERSION" });
        await finish(lot, request);

        await expect(finish(lot, await finalRequestOf(lot))).rejects.toMatchObject({ statusCode: 400, code: "QC_STATE_INVALID" });
        expect(await lot.stock()).toEqual({ destination: 0, good: 995, hold: 0, reject: 3 });
    });
});

describe("supplier batch gate (final-decision BR43, BR44, AB20)", () => {
    const REQUIRED = { statusCode: 422, code: "QC_SUPPLIER_BATCH_REQUIRED" };
    const RELEASED_STOCK = { destination: 0, good: 995, hold: 0, reject: 3 };
    const refusalOf = (call: Promise<unknown>) => call.then(() => null, (error: unknown) => error as { statusCode: number; code: string; message: string });
    const changeBatch = (lot: { slug: string; lot_slugs: string[] }, from: string | null, to: string) =>
        changeSupplierBatches(lot.slug, { idempotency_key: crypto.randomUUID(), lots: [{ lot_slug: lot.lot_slugs[0]!, expected_supplier_batch: from, supplier_batch: to }] }, SYSTEM_ACTOR);
    const holdLot = (lotId: string) => holdLock(async (tx) => { await tx.$queryRaw`SELECT id FROM qc_lots WHERE id = ${lotId}::uuid FOR UPDATE`; });

    test("AC53: a lot without a batch answers 422 that names the lot and Ubah Terima Fisik, and no stock moves; after B-2412 the save passes", async () => {
        const lot = await seedReleased({ batch: null });
        const { lot_code } = await prisma.qCLot.findUniqueOrThrow({ where: { id: lot.lot_ids[0]! } });
        const request = await finalRequestOf(lot);
        const before = await everything(lot);

        const refused = await refusalOf(finish(lot, request));

        expect(refused).toMatchObject(REQUIRED);
        expect([refused!.message.includes(lot_code), refused!.message.includes("Ubah Terima Fisik")]).toEqual([true, true]);
        expect(await everything(lot)).toEqual(before);

        await changeBatch(lot, null, "B-2412");
        const { incoming, replayed } = await finish(lot, request);
        expect([replayed, incoming.status]).toEqual([false, "INSPECTION_COMPLETED"]);
        expect(await lot.stock()).toEqual(RELEASED_STOCK);
        expect((await lotState(lot)).batch).toBe("B-2412");
    });

    test("races: a batch change that waits behind the final decision sees the closed lot and changes nothing", async () => {
        const lot = await seedReleased({ batch: "B-2411" });
        const request = await finalRequestOf(lot);
        const held = await holdLot(lot.lot_ids[0]!);
        const decided = finish(lot, request);
        await waitForLockWaiters(1);
        const changed = refusalOf(changeBatch(lot, "B-2411", "B-2412"));
        await waitForLockWaiters(2);
        await held.release();

        expect((await decided).replayed).toBe(false);
        expect(await changed).toMatchObject({ statusCode: 400, code: "QC_STATE_INVALID" });
        expect(await lot.stock()).toEqual(RELEASED_STOCK);
        expect((await lotState(lot)).batch).toBe("B-2411");
        expect(await prisma.qCLotBatchChange.count({ where: { lot_id: lot.lot_ids[0]! } })).toBe(0);
    });

    test("races: a final decision that waits behind a batch change sees the batch and saves", async () => {
        const lot = await seedReleased({ batch: null });
        const request = await finalRequestOf(lot);
        const held = await holdLot(lot.lot_ids[0]!);
        const changed = changeBatch(lot, null, "B-2412");
        await waitForLockWaiters(1);
        const decided = finish(lot, request);
        await waitForLockWaiters(2);
        await held.release();

        expect((await changed).replayed).toBe(false);
        const { incoming, replayed } = await decided;
        expect([replayed, incoming.items![0]!.lots[0]!.supplier_batch]).toEqual([false, "B-2412"]);
        expect(await lot.stock()).toEqual(RELEASED_STOCK);
        expect(await prisma.qCLotBatchChange.count({ where: { lot_id: lot.lot_ids[0]! } })).toBe(1);
    });
});

describe("double submit and races", () => {
    test("AB2: two equal sends at the same time give one decision, one Penyerahan, and one Goods Issue per sample; a later resend replays", async () => {
        const lot = await seedReleased();
        const request = await finalRequestOf(lot, { samples: AC16 });
        const lock = await holdLock(async (tx) => { await tx.$queryRaw`SELECT id FROM qc_incomings WHERE id = ${lot.id}::uuid FOR UPDATE`; });
        const running = Promise.all([finish(lot, request), finish(lot, request)]);
        await waitForLockWaiters(2);
        await lock.release();

        expect((await running).map((result) => result.replayed).sort()).toEqual([false, true]);
        expect((await finish(lot, request)).replayed).toBe(true);
        expect(await decisionsOf(lot.lot_ids[0]!)).toHaveLength(2);
        expect(await issuesOf((await finalOf(lot)).id)).toHaveLength(3);
        expect(await handoversOf(lot)).toHaveLength(1);
        expect((await lot.stock()).good).toBe(978);
        await expect(finish(lot, { ...request, samples: [sampleOf(5)] })).rejects.toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });
    });

    test("two different final decisions at the same time: one is saved, one is stale", async () => {
        const lot = await seedReleased();
        const requests = [await finalRequestOf(lot, { samples: [sampleOf(5)] }), await finalRequestOf(lot, { samples: [sampleOf(10)] })];
        const lock = await holdLock(async (tx) => { await tx.$queryRaw`SELECT id FROM qc_incomings WHERE id = ${lot.id}::uuid FOR UPDATE`; });
        const settled = Promise.allSettled(requests.map((request) => finish(lot, request)));
        await waitForLockWaiters(2);
        await lock.release();

        const results = await settled;

        expect(results.map((result) => result.status).sort()).toEqual(["fulfilled", "rejected"]);
        expect(results.find((result) => result.status === "rejected")).toMatchObject({ reason: { statusCode: 409, code: "STALE_VERSION" } });
        expect(await handoversOf(lot)).toHaveLength(1);
    });

    test("N6: a save that waits for its document numbers holds no warehouse and no item stock row yet", async () => {
        const lot = await seedReleased();
        const request = await finalRequestOf(lot, { samples: AC16 });
        const head = `QCG-${jakartaDate().slice(0, 7).replace("-", "")}-`;
        const numbers = await holdLock(async (tx) => { await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${head}))`; });
        const running = finish(lot, request).then(() => "saved", (error: unknown) => error);
        await waitForLockWaiters(1);

        const free = await prisma.$transaction(async (tx) => {
            await tx.$queryRaw`SELECT id FROM warehouses WHERE id = ${lot.gudang.id} FOR UPDATE NOWAIT`;
            await tx.$queryRaw`SELECT id FROM items WHERE id = ${lot.item_ids[0]!} FOR UPDATE NOWAIT`;
        }).then(() => true, () => false);
        await numbers.release();

        expect(free).toBe(true);
        expect(await running).toBe("saved");
    });
});

describe("correction", () => {
    test("a decision that has samples or a Penyerahan is refused until they are reversed (R3-F6): the stock stays", async () => {
        const lot = await seedReleased();
        await finish(lot, await finalRequestOf(lot, { samples: AC16 }));
        const slug = (await prisma.qCIncoming.findUniqueOrThrow({ where: { id: lot.id }, select: { slug: true } })).slug;
        const final = await finalOf(lot);
        const version = (await prisma.qCIncoming.findUniqueOrThrow({ where: { id: lot.id } })).version;

        await expect(incomingService.correct(slug, {
            expected_version: version, idempotency_key: crypto.randomUUID(), correction_kind: "DECISION", source_event_slug: final.slug, reason: "Salah input",
        }, SYSTEM_ACTOR)).rejects.toMatchObject({ code: "QC_DOWNSTREAM_EXISTS" });

        expect(await lot.stock()).toEqual({ destination: 0, good: 978, hold: 0, reject: 3 });
    });
});

// T16 of docs/plans/2026-12-21-qc-special-test.md (docs/modules/qc/special-test/README.md BR13, BR17, BR20; AC30, AC31, AC36) on L1:
// the counted PCS lot of 1.000 (received 1.000), a DIRECT lot in Gudang QC. The visual default "Umum AQL 4,0" gives n 80, Ac 7 / Re 8;
// the Default Uji Khusus "Uji Khusus AQL 1,0" gives n 13, Ac 0 / Re 1; "Kritis AQL 0,65" gives n 20, Ac 0 / Re 1.
describe("special tests in Keputusan Akhir (special-test BR13, BR17, BR20)", () => {
    /** Keputusan Akhir as it opens: the summary of the lot without samples, from the locked lot and its decisions. */
    const openFinalDecision = (lotId: string) => prisma.$transaction(async (tx) => {
        const [lot] = await lockItemLots(tx, [lotId]);
        return summarizeFinalDecision({ received_qty: toQty(lot!.received_qty), lot: toDecisionLot(lot!, await loadDecisionHistory(tx, lot!.id), null), samples: [] });
    });
    const quantitiesOf = (decision: { good_qty: unknown; reject_qty: unknown }) => [Number(decision.good_qty), Number(decision.reject_qty)];
    const lastDecisionOf = async (lot: { lot_ids: string[] }) => (await decisionsOf(lot.lot_ids[0]!)).at(-1)!;

    test("AC30: visual baris issue 3 and a non-destructive special test with baris issue 2, released with a reason: Issue Kualitas is 5", async () => {
        // REJECT = 3 visual + 2 of the non-destructive test = 5 (BR13). Nothing left the lot: Good = 1.000 − 5 = 995. Count 1.000 = SJ.
        const lot = await seedSpecialTestLot(observer);
        await decide(lot, await specialCheckOf(lot, { deviation_reason: "Disetujui kepala QC", defects: VISUAL_THREE }, (key) => [
            specialTestItem(key, { name: "Uji Tekan", defects: [defectItem(2, "Retak", [4])] }),
        ]));

        expect(await openFinalDecision(lot.lot_ids[0]!)).toMatchObject({ good_qty: 995, reject_quantity_qty: 0, reject_quality_qty: 5, total_good_qty: 995 });

        await finish(lot, await finalRequestOf(lot));
        expect(quantitiesOf(await lastDecisionOf(lot))).toEqual([995, 5]);
    });

    test("AC31: visual 3 and a destructive test of 13 with baris issue 1, released with a reason: Issue Kualitas 3, Issue Kuantitas 0, Good 984, no special sample line", async () => {
        // The destructive line counts only for its own Jumlah cacat (BR13): REJECT = 3. The 13 destroyed units are already out of the
        // undecided quantity: Good = 1.000 − 13 − 3 = 984 (BR17). Issue Kuantitas compares the count with the SJ: 1.000 − 1.000 = 0 (BR22).
        const lot = await seedSpecialTestLot(observer);
        await decide(lot, await specialCheckOf(lot, { deviation_reason: "Disetujui kepala QC", defects: VISUAL_THREE }, (key) => [destructiveTest(key, 4)]));

        expect(await openFinalDecision(lot.lot_ids[0]!)).toMatchObject({ good_qty: 984, reject_quantity_qty: 0, reject_quality_qty: 3, sample_qty: 0, total_good_qty: 984 });

        await finish(lot, await finalRequestOf(lot));
        const final = await lastDecisionOf(lot);
        expect(quantitiesOf(final)).toEqual([984, 3]);
        expect(await issuesOf(final.id)).toEqual([]);
        const detailLot = (await incomingService.detail(lot.slug, SYSTEM_ACTOR)).items![0]!.lots[0]!;
        const [release, decided] = detailLot.decisions;
        expect([release!.samples, decided!.samples]).toEqual([[], []]);
        // Riwayat shows the Goods Issue of the 13 destroyed units on the test.
        expect(release!.special_tests).toMatchObject([{ position: 1, name: "Uji Bocor", destructive: true, defect_qty: 1, issue: { qty: 13, status: "POSTED" } }]);
        // QA final r1 Q5: the Goods Issue list of the lot, read by a Goods Issue reader, shows the same Goods Issue in one row: the number
        // of Riwayat, the test name, the lot code, and the issued 13.
        const reader = staffActor([PERMISSIONS.qc.issueRead, ...LOCAL_PURCHASE_KEYS]);
        const list = await issueService.list(QueryQCIssueSchema.parse({ lot_slug: lot.lot_slugs[0]!, take: 25 }), reader);
        expect(list.items.map((row) => [row.issue_number, row.special_test, row.lot_code, row.summary.issued_qty]))
            .toEqual([[release!.special_tests?.[0]?.issue?.issue_number, { name: "Uji Bocor" }, detailLot.lot_code, 13]]);
    });

    test("AC36: after the check of AC15 and its Keputusan Akhir, an archive of 'Kritis AQL 0,65' and a move of the mark leave Riwayat at 'Kritis AQL 0,65', 20 pcs, Ac 0 / Re 1", async () => {
        const lot = await seedSpecialTestLot(observer);
        const kritis = await publishNamedVersion(observer, 3, { name: "Kritis AQL 0,65", aql: 0.65, default_level: "S2" });
        const umum = await prisma.qCSamplingStandard.findFirstOrThrow({ where: { version_number: 1, name: "Umum AQL 4,0" }, select: { slug: true } });
        const plans = await incomingService.samplingPlans(lot.slug, { standard: kritis.slug, purpose: "SPECIAL" }, SYSTEM_ACTOR);
        await decide(lot, await specialCheckOf(lot, {}, () => [
            specialTestItem(plans.lots[0]!.sampling_plan.plan_key, { name: "Uji Pecah", sampling_standard_slug: kritis.slug, sampling_reason: "Botol kaca baru", total_issue_qty: 0 }),
        ]));
        await finish(lot, await finalRequestOf(lot));
        const riwayat = async () => (await incomingService.detail(lot.slug, SYSTEM_ACTOR)).items![0]!.lots[0]!.decisions.map((decision) => decision.special_tests);
        const before = await riwayat();

        // A publisher archives "Kritis AQL 0,65" and marks "Umum AQL 4,0" as the Default Uji Khusus.
        await samplingStandardService.archive(kritis.slug, { expected_version: (await samplingStandardService.detail(kritis.slug)).version, idempotency_key: crypto.randomUUID() }, SYSTEM_ACTOR);
        await samplingStandardService.setSpecialDefault(umum.slug, { expected_version: (await samplingStandardService.detail(umum.slug)).version, idempotency_key: crypto.randomUUID() }, SYSTEM_ACTOR);

        const after = await riwayat();
        expect(after).toEqual(before);
        expect(after[0]).toMatchObject([{
            name: "Uji Pecah", destructive: false, defect_qty: 0, recommendation: "ACCEPT",
            sampling_plan: { standard: { slug: kritis.slug, name: "Kritis AQL 0,65" }, level: "S2", sample_size: 20, ac: 0, re: 1, was_default: false, chosen_reason: "Botol kaca baru" },
        }]);
        expect(await prisma.qCSamplingStandard.findUniqueOrThrow({ where: { slug: kritis.slug }, select: { status: true, is_special_default: true } })).toEqual({ status: "ARCHIVED", is_special_default: false });
    });
});
