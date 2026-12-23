import { afterAll, afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { summarizeFinalDecision } from "@erp/shared/qc/incoming/final-decision-calculation";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import prisma from "../../../config/prisma.js";
import * as s3Lib from "../../../lib/s3.js";
import type { FinalDecisionInput } from "../../../modules/application/qc/incoming/incoming.final-decision.service.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import { changeSupplierBatches } from "../../../modules/application/qc/incoming/incoming.supplier-batch.service.js";
import { loadDecisionHistory, toDecisionLot } from "../../../modules/application/qc/incoming/internal/incoming-decision-rules.shared.js";
import { lockLots, toQty } from "../../../modules/application/qc/internal/qc.shared.js";
import * as samplingStandardService from "../../../modules/application/qc/sampling-standard/sampling-standard.service.js";
import * as issueService from "../../../modules/application/qc/issue/issue.service.js";
import { QueryQCIssueSchema } from "../../../modules/application/qc/issue/issue.schema.js";
import * as penyerahanService from "../../../modules/application/qc/penyerahan/penyerahan.service.js";
import { holdLock, waitForLockWaiters } from "../../fixtures/race.js";
import { statementsOf } from "../../fixtures/statements.js";
import { pairFg, receiveAll } from "../penyerahan/penyerahan.fixture.js";
import { lotState } from "../qc-flow.fixture.js";
import { connectTestClient } from "../sampling-standard/sampling-standard.fixture.js";
import { destructiveTest, seedSpecialTestLot, specialCheckOf, VISUAL_THREE } from "../../purchase/po/reject-followup.fixture.js";
import { defectItem, specialTestItem } from "./incoming.decision-body.fixture.js";
import { correctDecisionOf, decide, decisionsOf, finalRequestOf, finish, issuePaths, requestOf, THREE } from "./incoming.decision-lot.fixture.js";
import { fgBalance, seedWarehouse } from "./incoming.direct.fixture.js";
import { balanceOf, jakartaDate, jakartaPeriod, LOCAL_PURCHASE_KEYS, staffActor, SYSTEM_ACTOR } from "./incoming.fixture.js";
import { BASE, routeTokens, send, token } from "./incoming.routes.fixture.js";
import { cleanupPlanIncoming, decisionStateOf, pcsItem, publishNamedVersion, seedPlanIncoming } from "./incoming.sampling-plan.fixture.js";

// The final decision of a lot (final-decision BR15-BR20, AC16-AC21, AC24, AB1-AB6): the samples, the stock, and the Penyerahan to
// the destination in one save. The lot of AC16: 1.000 on the SJ, 998 counted, 3 rejects in the quality check.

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

type Sample = NonNullable<FinalDecisionInput["samples"]>[number];
const sampleOf = (qty: number, purpose: Sample["purpose"] = "SAMPLING"): Sample => ({ purpose, recipient_name: purpose === "PRODEV" ? "Tim Prodev" : "Lab QC", qty, purpose_detail: `Uji ${qty}` });
const AC16 = [sampleOf(5), sampleOf(10, "PRODEV"), sampleOf(2, "OTHER")];

/** A counted lot in Gudang QC with its destination, before the quality check. */
const seedCounted = async (input: { counted?: string; fg?: boolean; destination?: boolean; batch?: string | null } = {}) => {
    await publishNamedVersion(observer, 1, { name: "Umum AQL 4,0", aql: 4 });
    const lot = await seedPlanIncoming(
        [pcsItem({ received: "1000", counted: input.counted ?? "998", ...(input.batch !== undefined && { supplier_batch: input.batch }) })],
        { coverage_rule: "COUNT", hold_balance: true },
    );
    await prisma.qCIncoming.update({ where: { id: lot.id }, data: { coverage_rule: "DIRECT" } });
    const gudang = await seedWarehouse(input.fg ? "Gudang FG" : "Gudang RM", [input.fg ? "FINISH_GOODS" : "RAW_MATERIAL"]);
    if (input.destination !== false) {
        await prisma.qCIncomingItem.updateMany({ where: { incoming_id: lot.id }, data: { destination_warehouse_id: gudang.id, destination_kind: input.fg ? "FG" : "RM" } });
        await prisma.qCLot.updateMany({ where: { incoming_id: lot.id }, data: { destination_warehouse_id: gudang.id } });
    }
    const fg = input.fg ? await pairFg(lot.rm_ids[0]!) : null;
    const rm = (place: string, condition: "GOOD" | "HOLD" | "REJECT") => balanceOf(lot.rm_ids[0]!, place, condition, jakartaPeriod()).then((qty) => qty ?? 0);
    return {
        ...lot, gudang, fg,
        stock: async () => ({
            destination: await rm(gudang.id, "GOOD") + (fg ? await fgBalance(fg.id, gudang.id) : 0),
            good: await rm(lot.qc_warehouse_id, "GOOD"), hold: await rm(lot.qc_warehouse_id, "HOLD"), reject: await rm(lot.qc_warehouse_id, "REJECT"),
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
/** The warehouse receives the Penyerahan of the final decision (BR37). */
const receiveOf = async (lot: Lot) => receiveAll((await handoversOf(lot))[0]!.slug);
const everything = async (lot: Lot) => [await decisionStateOf(lot), await lot.stock(), await prisma.qCIssue.count(), await prisma.qCHandover.count()];

describe("save", () => {
    test("AC18, AC21, AC46: samples 5, 10, and 2 leave 978 that wait for Gudang RM, REJECT 3, three Goods Issues, one Penyerahan, and a follow-up of 3", async () => {
        const lot = await seedReleased();
        expect(await lot.stock()).toEqual({ destination: 0, good: 0, hold: 998, reject: 0 });

        const { incoming, replayed } = await finish(lot, await finalRequestOf(lot, { samples: AC16, notes: "Batch pertama" }));

        expect([replayed, incoming.status]).toEqual([false, "INSPECTION_COMPLETED"]);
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
        expect(handover).toMatchObject({ status: "SENT", destination_warehouse_id: lot.gudang.id, destination_kind: "RM", handover_number: expect.stringMatching(/^QCH-\d{6}-\d{5}$/) });
        expect(handover!.items.map((item) => Number(item.qty))).toEqual([978]);
        expect((await penyerahanService.detail(handover!.slug, SYSTEM_ACTOR)).slug).toBe(handover!.slug);
        expect((await prisma.purchaseRejectFollowup.findMany({ where: { qc_lot_id: lot.lot_ids[0]! } })).map((row) => [Number(row.reject_qty), row.status])).toEqual([[3, "PENDING"]]);
        expect(await lotState(lot.lot_slugs[0]!)).toMatchObject({ good: 978, reject: 3, hold: 0, issued: 17 });
        await receiveOf(lot);
        expect(await lot.stock()).toEqual({ destination: 978, good: 0, hold: 0, reject: 3 });
        expect(await lotState(lot.lot_slugs[0]!)).toMatchObject({ good: 0, reject: 3, hold: 0, issued: 17 });
    });

    test("BR36: Penyerahan lists the lot that both checks released until its final decision", async () => {
        const lot = await seedCounted();
        const listed = () => penyerahanService.listLots({ page: 1, take: 25 }, SYSTEM_ACTOR);
        expect((await listed()).total).toBe(0);
        await decide(lot, await requestOf(lot, { defects: THREE }));
        expect(await listed()).toMatchObject({ total: 1, items: [{ slug: lot.lot_slugs[0]!, status: "WAITING", available_qty: 0, holds: [], accepted_qty: 998 }] });
        await finish(lot, await finalRequestOf(lot));
        expect((await listed()).total).toBe(0);
    });

    test("AC24: a surplus of 10 and 3 rejects give Good 1.007, all of it for Gudang RM", async () => {
        const lot = await seedReleased({ counted: "1010" });
        await finish(lot, await finalRequestOf(lot));
        expect(Number((await finalOf(lot)).good_qty)).toBe(1007);
        await receiveOf(lot);
        expect(await lot.stock()).toEqual({ destination: 1007, good: 0, hold: 0, reject: 3 });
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

    test("a lot for an FG warehouse arrives as its paired FG, and a fraction is refused", async () => {
        const lot = await seedReleased({ fg: true });
        await expect(finish(lot, await finalRequestOf(lot, { samples: [sampleOf(1.5)] }))).rejects.toMatchObject({ statusCode: 422, code: "QC_FG_QTY_NOT_WHOLE" });
        await finish(lot, await finalRequestOf(lot, { samples: AC16 }));
        await receiveOf(lot);
        expect(await fgBalance(lot.fg!.id, lot.gudang.id)).toBe(978);
        expect((await handoversOf(lot))[0]).toMatchObject({ destination_kind: "FG", items: [{ fg_id: lot.fg!.id }] });
    });

    describe("QC chooses the warehouse (final-decision BR26)", () => {
        const lotOf = async (lot: Lot) => (await incomingService.detail(lot.slug, SYSTEM_ACTOR)).items![0]!.lots[0]!;

        test("AC35: the goods go to the chosen warehouse, not to the one of Tandai Tiba, also after a reversal", async () => {
            const lot = await seedReleased();
            const other = await seedWarehouse("Gudang RM lain", ["RAW_MATERIAL"]);
            await finish(lot, await finalRequestOf(lot, { samples: [sampleOf(5)], destination_warehouse_slug: other.slug }));
            await receiveOf(lot);
            const [handover] = await handoversOf(lot);
            expect(handover).toMatchObject({ destination_warehouse_id: other.id, destination_kind: "RM" });
            expect(await balanceOf(lot.rm_ids[0]!, other.id, "GOOD", jakartaPeriod())).toBe(990);
            expect(await lot.stock()).toEqual({ destination: 0, good: 0, hold: 0, reject: 3 });
            expect((await lotOf(lot)).destination_warehouse).toEqual({ slug: other.slug, name: other.name, kind: "RM" });

            await penyerahanService.reverse(handover!.slug, { expected_version: handover!.version, idempotency_key: crypto.randomUUID(), reason: "Salah" }, SYSTEM_ACTOR);
            expect((await lotOf(lot)).destination_warehouse?.slug).toBe(other.slug);
        });

        test("AC35: a lot without a destination takes the chosen one", async () => {
            const lot = await seedReleased({ destination: false });
            await finish(lot, await finalRequestOf(lot, { destination_warehouse_slug: lot.gudang.slug }));
            await receiveOf(lot);
            expect(await lot.stock()).toEqual({ destination: 995, good: 0, hold: 0, reject: 3 });
        });

        test("AB6: an unknown, QC, or archived warehouse is refused, and an FG warehouse needs a paired FG", async () => {
            const lot = await seedReleased();
            const fg = await seedWarehouse("Gudang FG", ["FINISH_GOODS"]);
            const gone = await seedWarehouse("Gudang lama", ["RAW_MATERIAL"]);
            await prisma.warehouse.update({ where: { id: gone.id }, data: { deleted_at: new Date() } });
            const qc = await prisma.warehouse.findUniqueOrThrow({ where: { id: lot.qc_warehouse_id }, select: { slug: true } });
            const before = await everything(lot);
            for (const [slug, code] of [["tidak-ada", "WAREHOUSE_STOCK_ROLE_INVALID"], [qc.slug, "WAREHOUSE_STOCK_ROLE_INVALID"], [gone.slug, "WAREHOUSE_STOCK_ROLE_INVALID"], [fg.slug, "QC_DESTINATION_NOT_ALLOWED"]] as const) {
                await expect(finish(lot, await finalRequestOf(lot, { destination_warehouse_slug: slug }))).rejects.toMatchObject({ statusCode: 422, code });
            }
            expect(await everything(lot)).toEqual(before);
            const paired = await pairFg(lot.rm_ids[0]!);
            await finish(lot, await finalRequestOf(lot, { destination_warehouse_slug: fg.slug }));
            await receiveOf(lot);
            expect(await fgBalance(paired.id, fg.id)).toBe(995);
        });
    });

    test("D09 T09: ten samples take as many statements as two", async () => {
        const statements: number[] = [];
        for (const count of [2, 10]) {
            await cleanupPlanIncoming();
            const lot = await seedReleased();
            const request = await finalRequestOf(lot, { samples: Array.from({ length: count }, () => sampleOf(1)) });
            statements.push(await statementsOf(() => finish(lot, request)));
        }
        expect(statements[1]).toBe(statements[0]!);
    });
});

describe("refusals store nothing", () => {
    test("AC17: samples of 996 are refused with the highest quantity and its unit", async () => {
        const lot = await seedReleased();
        const before = await everything(lot);
        const call = finish(lot, await finalRequestOf(lot, { samples: [sampleOf(990), sampleOf(6)] }));
        const error = await call.then(() => null, (reason: unknown) => reason);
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
    });
});

describe("supplier batch gate (final-decision BR43, BR44, AB20)", () => {
    const REQUIRED = { statusCode: 422, code: "QC_SUPPLIER_BATCH_REQUIRED" };
    const RELEASED_STOCK = { destination: 0, good: 995, hold: 0, reject: 3 };
    const refusalOf = (call: Promise<unknown>) => call.then(() => null, (error: unknown) => error as { statusCode: number; code: string; message: string });
    const changeBatch = (lot: { slug: string; lot_slugs: string[] }, from: string | null, to: string, index = 0) =>
        changeSupplierBatches(lot.slug, { idempotency_key: crypto.randomUUID(), lots: [{ lot_slug: lot.lot_slugs[index]!, expected_supplier_batch: from, supplier_batch: to }] }, SYSTEM_ACTOR);
    const batchOf = async (lotId: string) => (await prisma.qCLot.findUniqueOrThrow({ where: { id: lotId } })).supplier_batch;
    /** The history rows, the batch audit events, and the keyed audit events (one per saved command) of the Incoming. */
    const trailOf = async (lot: Pick<Lot, "id" | "lot_ids">) => ({
        history: await prisma.qCLotBatchChange.count({ where: { lot_id: { in: lot.lot_ids } } }),
        batch_events: await prisma.qCAuditEvent.count({ where: { incoming_id: lot.id, source_type: "QC_SUPPLIER_BATCH" } }),
        keyed_events: await prisma.qCAuditEvent.count({ where: { incoming_id: lot.id, idempotency_key: { not: null } } }),
    });
    const versionsOf = async (lot: Pick<Lot, "id" | "lot_ids">) => [
        (await prisma.qCIncoming.findUniqueOrThrow({ where: { id: lot.id } })).version,
        (await prisma.qCLot.findUniqueOrThrow({ where: { id: lot.lot_ids[0]! } })).version,
    ];
    const holdLot = (lotId: string) => holdLock(async (tx) => { await tx.$queryRaw`SELECT id FROM qc_lots WHERE id = ${lotId}::uuid FOR UPDATE`; });
    /**
     * The versions [Incoming, lot] after one final decision, from the versions before the race: one step for the Incoming; two for
     * the lot, the decision and the reservation of its Penyerahan. A batch change adds no version.
     */
    const afterFinalDecision = ([incoming = 0, lot = 0]: number[]) => [incoming + 1, lot + 2];

    test("AC53: a lot without a batch answers 422 that names the lot and Ubah Terima Fisik, and no stock moves; after B-2412 the save passes", async () => {
        const lot = await seedReleased({ batch: null });
        const { lot_code } = await prisma.qCLot.findUniqueOrThrow({ where: { id: lot.lot_ids[0]! } });
        const request = await finalRequestOf(lot);
        const before = [await everything(lot), await prisma.stockMovement.count(), await trailOf(lot)];

        const refused = await refusalOf(finish(lot, request));

        expect(refused).toMatchObject(REQUIRED);
        expect([refused!.message.includes(lot_code), refused!.message.includes("Ubah Terima Fisik")]).toEqual([true, true]);
        expect([await everything(lot), await prisma.stockMovement.count(), await trailOf(lot)]).toEqual(before);

        await changeBatch(lot, null, "B-2412");
        const { incoming, replayed } = await finish(lot, request);
        expect([replayed, incoming.status]).toEqual([false, "INSPECTION_COMPLETED"]);
        expect(await lot.stock()).toEqual(RELEASED_STOCK);
        expect(await batchOf(lot.lot_ids[0]!)).toBe("B-2412");
    });

    test("AC54: of two ready lots, the one with B-2411 passes and the one without a batch is still refused", async () => {
        await publishNamedVersion(observer, 1, { name: "Umum AQL 4,0", aql: 4 });
        const both = await seedPlanIncoming(
            [pcsItem({ received: "1000", counted: "998", supplier_batch: "B-2411" }, { received: "1000", counted: "998", supplier_batch: null })],
            { coverage_rule: "COUNT", hold_balance: true },
        );
        for (const index of [0, 1]) await decide(both, await requestOf(both, { defects: THREE }, index));

        await finish(both, await finalRequestOf(both, {}, 0));

        expect(await refusalOf(finish(both, await finalRequestOf(both, {}, 1)))).toMatchObject(REQUIRED);
        const lots = await prisma.qCLot.findMany({ where: { id: { in: both.lot_ids } } });
        const lotOf = (index: number) => {
            const lot = lots.find((row) => row.id === both.lot_ids[index]);
            if (lot === undefined) throw new Error(`lotOf: no lot ${both.lot_ids[index]} (index ${index}) of the Incoming ${both.slug}`);
            return lot;
        };
        expect([0, 1].map((index) => [lotOf(index).supplier_batch, Number(lotOf(index).hold_qty), lotOf(index).quality_status])).toEqual([
            ["B-2411", 0, "RELEASE"],
            [null, 998, null],
        ]);
    });

    test("races: a batch change that waits behind the final decision sees the closed lot and adds no history", async () => {
        const lot = await seedReleased({ batch: "B-2411" });
        const request = await finalRequestOf(lot);
        const before = await trailOf(lot);
        const versions = await versionsOf(lot);
        const held = await holdLot(lot.lot_ids[0]!);
        const decided = finish(lot, request);
        await waitForLockWaiters(1);
        const changed = refusalOf(changeBatch(lot, "B-2411", "B-2412"));
        await waitForLockWaiters(2);
        await held.release();

        const { replayed } = await decided;
        expect(replayed).toBe(false);
        expect(await changed).toMatchObject({ statusCode: 400, code: "QC_STATE_INVALID" });
        expect(await lot.stock()).toEqual(RELEASED_STOCK);
        expect(await batchOf(lot.lot_ids[0]!)).toBe("B-2411");
        expect(await versionsOf(lot)).toEqual(afterFinalDecision(versions));
        expect(await trailOf(lot)).toEqual({ ...before, keyed_events: before.keyed_events + 1 });
    });

    test("races: a final decision that waits behind a batch change sees the batch and saves", async () => {
        const lot = await seedReleased({ batch: null });
        const request = await finalRequestOf(lot);
        const before = await trailOf(lot);
        const versions = await versionsOf(lot);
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
        expect(await versionsOf(lot)).toEqual(afterFinalDecision(versions));
        expect(await trailOf(lot)).toEqual({ history: before.history + 1, batch_events: before.batch_events + 1, keyed_events: before.keyed_events + 2 });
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

    test("N6: a save that waits for its document numbers holds no warehouse and no stock row yet", async () => {
        const lot = await seedReleased();
        const request = await finalRequestOf(lot, { samples: AC16 });
        const head = `QCG-${jakartaDate().slice(0, 7).replace("-", "")}-`;
        const numbers = await holdLock(async (tx) => { await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${head}))`; });
        const running = finish(lot, request).then(() => "saved", (error: unknown) => error);
        await waitForLockWaiters(1);
        const free = await prisma.$transaction(async (tx) => {
            await tx.$queryRaw`SELECT id FROM warehouses WHERE id = ${lot.gudang.id} FOR UPDATE NOWAIT`;
            await tx.$queryRaw`SELECT id FROM raw_materials WHERE id = ${lot.rm_ids[0]!} FOR UPDATE NOWAIT`;
            await tx.$queryRaw`SELECT id FROM rm_stocks WHERE rm_id = ${lot.rm_ids[0]!} FOR UPDATE NOWAIT`;
        }).then(() => true, () => false);
        await numbers.release();
        expect(free).toBe(true);
        expect(await running).toBe("saved");
    });
});

describe("a lot that waits for the final decision", () => {
    const takeHold = async (lot: Lot, qty: number) => {
        const { version } = await prisma.qCLot.findUniqueOrThrow({ where: { id: lot.lot_ids[0]! } });
        return issueService.create({
            idempotency_key: crypto.randomUUID(), type: "CONSUMPTION", purpose: "SAMPLING", occurred_on: jakartaDate(), recipient_name: "Lab QC", reason: "Uji",
            items: [{ lot_slug: lot.lot_slugs[0]!, expected_lot_version: version, source_condition: "HOLD", qty }],
        }, SYSTEM_ACTOR);
    };

    // A DIRECT lot never issues undecided goods. A lot from before lot-release does.
    const asOlder = (lot: Lot) => prisma.qCIncoming.update({ where: { id: lot.id }, data: { coverage_rule: "COUNT" } });

    test("BR16: a Goods Issue cannot take its goods, so no reject and no final decision is lost", async () => {
        const lot = await seedReleased();
        await asOlder(lot);
        const before = await everything(lot);
        for (const qty of [5, 998]) await expect(takeHold(lot, qty)).rejects.toMatchObject({ statusCode: 400, code: "QC_STATE_INVALID" });
        expect(await everything(lot)).toEqual(before);
        await finish(lot, await finalRequestOf(lot));
        expect(await lot.stock()).toEqual({ destination: 0, good: 995, hold: 0, reject: 3 });
    });

    test("before the Release a Goods Issue still takes undecided goods", async () => {
        const lot = await seedCounted();
        await asOlder(lot);
        await takeHold(lot, 5);
        expect((await lot.stock()).hold).toBe(993);
    });
});

describe("correction", () => {
    test("it is refused until the Penyerahan and every sample are reversed; then the whole quantity waits for a decision again", async () => {
        const lot = await seedReleased();
        await finish(lot, await finalRequestOf(lot, { samples: [sampleOf(5), sampleOf(10, "PRODEV")] }));
        const final = await finalOf(lot);
        const [handover] = await handoversOf(lot);
        const refused = () => expect(correctDecisionOf(lot, final.slug)).rejects.toMatchObject({ statusCode: 400, code: "QC_DOWNSTREAM_EXISTS" });
        await refused();
        await penyerahanService.reverse(handover!.slug, { expected_version: handover!.version, idempotency_key: crypto.randomUUID(), reason: "Salah" }, SYSTEM_ACTOR);
        await refused();
        for (const issue of await issuesOf(final.id)) {
            await issueService.reverse(issue.slug, { expected_version: issue.version, idempotency_key: crypto.randomUUID(), reason: "Batal" }, SYSTEM_ACTOR);
        }
        await correctDecisionOf(lot, final.slug);
        expect(await lot.stock()).toEqual({ destination: 0, good: 0, hold: 998, reject: 0 });
        // The Release is still active, so the lot waits for a new final decision.
        await finish(lot, await finalRequestOf(lot));
        expect((await lot.stock()).good).toBe(995);
    });
});

test("the route: 401, 403 without each key (BR36: qc:incoming:decide alone does not release a lot), 422 for own totals or an unknown warehouse, then 201 and 200 (AB1, AB4, AB6)", async () => {
    const { local } = await routeTokens();
    const lot = await seedReleased();
    const path = `${BASE}/${lot.slug}/final-decisions`;
    const request = await finalRequestOf(lot, { samples: [sampleOf(5)] });
    const { samples: _samples, ...withoutSamples } = request;
    const P = PERMISSIONS.qc;
    const before = await everything(lot);

    expect((await send("", "POST", path, request)).status).toBe(401);
    expect((await send(await token([P.incomingRead, P.issueWrite, ...LOCAL_PURCHASE_KEYS]), "POST", path, request)).status).toBe(403);
    const withoutRelease = await token([P.incomingRead, P.incomingCount, P.incomingDecide, P.incomingCorrect, P.issueWrite, ...LOCAL_PURCHASE_KEYS]);
    expect((await send(withoutRelease, "POST", path, request)).status).toBe(403);
    expect((await send(withoutRelease, "POST", path, withoutSamples)).status).toBe(403);
    expect((await send(await token([P.incomingRead, P.incomingRelease, ...LOCAL_PURCHASE_KEYS]), "POST", path, request)).status).toBe(403);
    expect((await send(await token([P.incomingRead, P.incomingRelease, P.issueWrite]), "POST", path, request)).status).toBe(403);
    for (const extra of [{ good_qty: 995 }, { reject_qty: 0 }, { total_good_qty: 998 }]) {
        expect((await send(local, "POST", path, { ...request, ...extra })).status).toBe(422);
    }
    expect((await send(local, "POST", path, { ...request, samples: Array.from({ length: 11 }, () => sampleOf(1)) })).status).toBe(422);
    expect((await send(local, "POST", path, { ...request, samples: [{ ...sampleOf(1), purpose_detail: " " }] })).status).toBe(422);
    expect(await everything(lot)).toEqual(before);

    // Without a sample the Goods Issue key is not needed.
    const releaseOnly = await token([P.incomingRead, P.incomingRelease, ...LOCAL_PURCHASE_KEYS]);
    expect((await send(releaseOnly, "POST", path, { ...withoutSamples, destination_warehouse_slug: "gudang-lain" })).status).toBe(422);
    expect((await send(releaseOnly, "POST", path, withoutSamples)).status).toBe(201);
    expect((await send(releaseOnly, "POST", path, withoutSamples)).status).toBe(200);
    expect(await prisma.loggingActivity.count({ where: { description: { contains: lot.lot_slugs[0]! } } })).toBe(1);
    expect((await lot.stock()).good).toBe(995);
});

test("the route, AC53, E01: a lot without a batch answers a 422 ValidationError QC_SUPPLIER_BATCH_REQUIRED that names the lot and Ubah Terima Fisik", async () => {
    const { local } = await routeTokens();
    const lot = await seedReleased({ batch: null });
    const [lotId] = lot.lot_ids;
    if (lotId === undefined) throw new Error("AC53 route: seedReleased gave no lot");
    const { lot_code } = await prisma.qCLot.findUniqueOrThrow({ where: { id: lotId } });
    const { samples: _samples, ...request } = await finalRequestOf(lot);
    const before = await everything(lot);

    const refused = await send(local, "POST", `${BASE}/${lot.slug}/final-decisions`, request);

    expect(refused.status).toBe(422);
    const answer = (await refused.json()) as { error?: string; code?: string; message?: string };
    expect([answer.error, answer.code]).toEqual(["ValidationError", "QC_SUPPLIER_BATCH_REQUIRED"]);
    expect([answer.message?.includes(lot_code), answer.message?.includes("Ubah Terima Fisik")]).toEqual([true, true]);
    expect(await everything(lot)).toEqual(before);
});

// T16 of docs/plans/2026-12-21-qc-special-test.md (docs/modules/qc/special-test/README.md BR13, BR17, BR20; AC30, AC31, AC36) on L1:
// the counted PCS lot of 1.000 (received 1.000), a DIRECT lot in Gudang QC. The visual default "Umum AQL 4,0" gives n 80, Ac 7 / Re 8;
// the Default Uji Khusus "Uji Khusus AQL 1,0" gives n 13, Ac 0 / Re 1; "Kritis AQL 0,65" gives n 20, Ac 0 / Re 1.
describe("special tests in Keputusan Akhir (special-test BR13, BR17, BR20)", () => {
    /** Keputusan Akhir as it opens: the summary of the lot without samples, from the locked lot and its decisions. */
    const openFinalDecision = (lotId: string) => prisma.$transaction(async (tx) => {
        const [lot] = await lockLots(tx, [lotId]);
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
