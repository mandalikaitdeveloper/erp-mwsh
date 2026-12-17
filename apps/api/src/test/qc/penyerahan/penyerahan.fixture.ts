import type { ResponseQCPenyerahanDTO } from "@erp/shared/qc/penyerahan/penyerahan.schema";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import prisma from "../../../config/prisma.js";
import * as issueService from "../../../modules/application/qc/issue/issue.service.js";
import * as penyerahanService from "../../../modules/application/qc/penyerahan/penyerahan.service.js";
import { givePairUnit } from "../../fixtures/pair-unit.js";
import { balanceOf, jakartaDate, jakartaPeriod, KT_FG_PREFIX, seedQcContext, staffActor, SYSTEM_ACTOR } from "../incoming/incoming.fixture.js";
import { seedHold } from "../incoming/incoming.decision-place.fixture.js";
import { seedWarehouse } from "../incoming/incoming.direct.fixture.js";
import { lotState, receiveAndCount, type CountedLot } from "../qc-flow.fixture.js";

// Lots of the new flow in Gudang QC, and Penyerahan documents, for the suites of lot-release. The flow fixture makes a
// LEGACY Incoming, so its rule and destination change here.

const ACTOR = { created_by: "penyerahan-fixture@test.local", created_by_id: "penyerahan-fixture" };
const tag = (): string => crypto.randomUUID().slice(0, 8);

export type WaitingLot = CountedLot & { code: string; rmId: string; destination: { id: string; slug: string; name: string }; fg: { id: string; code: string; name: string } | null };
type LotInput = { qty?: number; good?: number; reject?: number; category?: "LOCAL" | "IMPORT" | "FRAGRANCE"; beside?: WaitingLot; fg?: boolean };

/** The active paired FG of a Kertas Tester. */
export const pairFg = async (rmId: string): Promise<{ id: string; code: string; name: string }> => {
    const code = `${KT_FG_PREFIX}${tag()}`;
    const fg = await prisma.finishGood.create({
        data: { code, slug: code.toLowerCase(), name: `KT ${code}`, status: "ACTIVE", updated_by: ACTOR.created_by },
        select: { id: true, code: true, name: true },
    });
    await prisma.rawMaterial.update({ where: { id: rmId }, data: { unit_id: await givePairUnit(fg.id), paired_fg_id: fg.id } });
    return fg;
};

const seedDestination = async (fg: boolean): Promise<WaitingLot["destination"]> => {
    const { id } = await seedWarehouse(fg ? "Gudang FG" : "Gudang RM", [fg ? "FINISH_GOODS" : "RAW_MATERIAL"]);
    return prisma.warehouse.findUniqueOrThrow({ where: { id }, select: { id: true, slug: true, name: true } });
};

/**
 * A counted lot of a new PO whose stock is in Gudang QC, with GOOD and REJECT of one decision. `fg` sends it to an FG warehouse.
 * `beside` gives it both warehouses of another lot, so one document can hold the two.
 */
export const seedWaitingLot = async (input: LotInput = {}): Promise<WaitingLot> => {
    const qty = input.qty ?? 100;
    const own = await seedQcContext({ ordered: [qty], ...(input.category && { category: input.category }) });
    const ctx = input.beside ? { ...own, qcWarehouse: input.beside.ctx.qcWarehouse } : own;
    const lot = { ctx, ...(await receiveAndCount(ctx, qty, { good: input.good ?? 0, reject: input.reject ?? 0 })) };
    const rmId = ctx.po.rm_ids[0]!;
    const destination = input.beside?.destination ?? await seedDestination(input.fg ?? false);
    await prisma.qCIncoming.update({ where: { slug: lot.incoming.slug }, data: { coverage_rule: "DIRECT" } });
    await prisma.qCIncomingItem.updateMany({
        where: { incoming: { slug: lot.incoming.slug } },
        data: { destination_warehouse_id: destination.id, destination_kind: input.fg ? "FG" : "RM" },
    });
    const { lot_code: code } = await prisma.qCLot.update({ where: { id: lot.lotId }, data: { stock_place: "QC_WAREHOUSE", destination_warehouse_id: destination.id } });
    return { ...lot, code, rmId, destination, fg: input.fg ? await pairFg(rmId) : null };
};

export const seedHeldLot = async (input: Pick<LotInput, "qty" | "category" | "beside"> = {}) => {
    const lot = await seedWaitingLot(input);
    return { ...lot, hold: await seedHold(lot.lotId) };
};

type DocumentInput = { qty?: number; status?: "SENT" | "RECEIVED" | "REVERSED" | "DRAFT"; created_at?: Date };
/** One document with one line per lot; seed the second lot `beside` the first. It moves no stock. */
export const seedDocument = async (lots: readonly WaitingLot[], input: DocumentInput = {}): Promise<{ id: string; slug: string; number: string }> => {
    const [first] = lots;
    const status = input.status ?? "RECEIVED";
    const now = input.created_at ?? new Date();
    const number = `QCH-FIX-${tag().toUpperCase()}`;
    const source = first!.ctx.qcWarehouse.id;
    const document = await prisma.qCHandover.create({
        data: {
            slug: `qch-${crypto.randomUUID()}`, handover_number: number, status, source_warehouse_id: source, destination_warehouse_id: first!.destination.id,
            destination_kind: first!.fg ? "FG" : "RM", occurred_on: new Date(now.toISOString().slice(0, 10)), created_at: now, ...ACTOR,
            ...(status !== "DRAFT" && {
                surrendered_by_id: ACTOR.created_by_id, surrendered_by_name: "Sari QC",
            }),
            ...((status === "RECEIVED" || status === "REVERSED") && { received_at: now, receive_posting_group_id: crypto.randomUUID() }),
            ...(status === "REVERSED" && {
                reversed_by: "kepala-qc@test.local", reversed_by_id: "kepala-qc", reversed_at: now, reverse_reason: "Salah lot", reverse_posting_group_id: crypto.randomUUID(),
            }),
        },
        select: { id: true, slug: true },
    });
    await prisma.qCHandoverItem.createMany({
        data: lots.map((lot, index) => ({
            slug: `qchi-${crypto.randomUUID()}`, handover_id: document.id, lot_id: lot.lotId, source_warehouse_id: source, destination_warehouse_id: first!.destination.id,
            qty: input.qty ?? 10, fg_id: lot.fg?.id ?? null, created_at: new Date(now.getTime() + index),
        })),
    });
    return { ...document, number };
};

/** The request of lines on the present version of each lot. */
export const handOverBody = async (lines: ReadonlyArray<{ lot: WaitingLot; qty: number }>) => ({
    idempotency_key: crypto.randomUUID(),
    items: await Promise.all(lines.map(async ({ lot, qty }) => ({ lot_slug: lot.lotSlug, expected_lot_version: (await lotState(lot.lotSlug)).version, qty }))),
});
/** Sends the lines. The document waits for its warehouse. */
export const sendOver = async (lines: ReadonlyArray<{ lot: WaitingLot; qty: number }>) =>
    (await penyerahanService.create(await handOverBody(lines), SYSTEM_ACTOR)).penyerahan;

/** A warehouse person who sent and released nothing. */
export const RECEIVER = staffActor([PERMISSIONS.qc.penyerahanRead, PERMISSIONS.qc.penyerahanReceive, PERMISSIONS.warehouse.read], "qc-receiver", "gudang@test.local");
/** The request of a receipt. Each line arrives in full, or with the quantity of `received` at its place. */
export const receiveBody = (document: ResponseQCPenyerahanDTO, received: readonly number[] = [], reason?: string) => ({
    expected_version: document.version, idempotency_key: crypto.randomUUID(), ...(reason !== undefined && { reason }),
    items: document.items!.map((item, index) => ({ item_slug: item.slug, received_qty: received[index] ?? item.qty })),
});
/** Receives the whole document as the warehouse. */
export const receiveAll = async (slug: string) =>
    (await penyerahanService.receive(slug, receiveBody(await penyerahanService.detail(slug, SYSTEM_ACTOR)), RECEIVER)).penyerahan;
/** A document that its warehouse received in full. */
export const handOver = async (lines: ReadonlyArray<{ lot: WaitingLot; qty: number }>) => receiveAll((await sendOver(lines)).slug);

/** GOOD of the lot in Gudang QC and in its warehouse (RM), and of its paired FG there. No balance row counts as 0. */
export const stockOf = async (lot: WaitingLot) => {
    const fg = lot.fg && await prisma.fGStock.findFirst({ where: { fg_id: lot.fg.id, location_id: lot.destination.id, stock_condition: "GOOD", period_month: jakartaPeriod() } });
    return {
        qc: await balanceOf(lot.rmId, lot.ctx.qcWarehouse.id, "GOOD", jakartaPeriod()) ?? 0,
        rm: await balanceOf(lot.rmId, lot.destination.id, "GOOD", jakartaPeriod()) ?? 0,
        fg: Number(fg?.qty ?? 0),
    };
};

type SampleInput = { loan?: boolean; purpose?: "SAMPLING" | "PRODEV" };
/** A Goods Issue of GOOD from the lot. */
export const issueFrom = async (lot: WaitingLot, qty: number, input: SampleInput = {}) => (await issueService.create({
    type: input.loan ? "LOAN" : "CONSUMPTION", purpose: input.purpose ?? "SAMPLING", occurred_on: jakartaDate(), recipient_name: "Lab QC", idempotency_key: crypto.randomUUID(),
    ...(input.loan ? { custodian_location: "Lab R&D", due_date: jakartaDate(7) } : { reason: "Sampel uji" }),
    items: [{ lot_slug: lot.lotSlug, expected_lot_version: (await lotState(lot.lotSlug)).version, source_condition: "GOOD", qty }],
}, SYSTEM_ACTOR)).issue;
