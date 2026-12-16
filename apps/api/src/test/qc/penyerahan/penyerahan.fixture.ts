import prisma from "../../../config/prisma.js";
import { givePairUnit } from "../../fixtures/pair-unit.js";
import { KT_FG_PREFIX, seedQcContext } from "../incoming/incoming.fixture.js";
import { seedHold } from "../incoming/incoming.decision-place.fixture.js";
import { seedWarehouse } from "../incoming/incoming.direct.fixture.js";
import { receiveAndCount, type CountedLot } from "../qc-flow.fixture.js";

// Lots of the new flow in Gudang QC, and Penyerahan documents, for the suites of lot-release. No writer makes such a lot
// before plan T22, so the rows change here.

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

type DocumentInput = { qty?: number; status?: "RECEIVED" | "REVERSED" | "DRAFT"; created_at?: Date };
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
                surrendered_by_id: ACTOR.created_by_id, surrendered_by_name: "Sari QC", received_at: now, receive_posting_group_id: crypto.randomUUID(),
            }),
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
