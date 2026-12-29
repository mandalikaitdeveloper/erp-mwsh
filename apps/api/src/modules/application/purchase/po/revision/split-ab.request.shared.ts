import { Prisma } from "@prisma/client";
import { PURCHASE_ORDER_ERROR_CODE } from "@erp/shared/purchase/po/po.schema";
import type { PurchaseSplitChargeModeDTO } from "@erp/shared/purchase/po/revision/revision.schema";
import { BadRequestError, ValidationError } from "../../../../../lib/errors.js";
import {
    calculatePurchaseOrderTotals,
    lockPurchaseOrderItems,
    round2,
    type LockedPurchaseOrderRow,
} from "../../internal/purchase-order.shared.js";
import type { RequestPurchaseOrderAmendDTO } from "../amend/amend.schema.js";
import { buildSplitRequest, type StoredSplitRequest } from "./revision.classify.shared.js";
import { planSplitCharges } from "./split-ab.charges.shared.js";
import { loadMovableQuantities } from "./split-ab.movable.shared.js";

// The Split A/B request (T33; transaction-control README BR24, BR28; flow.md → Split, api.md → Revision classification). It runs
// in the transaction of the amend request, after the N6 locks and the replay and version gates. It validates the choices on the
// locked rows and returns the canonical request; the caller stores the `PENDING` `SPLIT` revision. It writes nothing itself.

const LETTER_LIMIT_MESSAGE = "Huruf split PO sudah habis";
/** The `po_number` column length (data.md → Split numbering): `<base>-B` must fit. */
const PO_NUMBER_MAX = 20;
const LAST_SUFFIX = "Z";

type SplitBody = Pick<RequestPurchaseOrderAmendDTO, "split_lines" | "split_charges" | "terms_b">;

const isoDay = (value: unknown): string => new Date(value as string | Date).toISOString().slice(0, 10);

/** The next letter must exist (flow.md → Split numbering): 422 `PO_SPLIT_LETTER_LIMIT` when `Z` is used or the number is too long. */
const assertLetterAvailable = async (tx: Prisma.TransactionClient, po: LockedPurchaseOrderRow): Promise<void> => {
    const own = await tx.purchaseOrder.findUniqueOrThrow({ where: { id: po.id }, select: { split_base_number: true } });
    if (own.split_base_number === null) {
        // The first split: the base is the whole number, and `<base>-B` must fit the column.
        if (po.po_number !== null && `${po.po_number}-B`.length > PO_NUMBER_MAX) {
            throw new ValidationError(LETTER_LIMIT_MESSAGE, undefined, 422, PURCHASE_ORDER_ERROR_CODE.PO_SPLIT_LETTER_LIMIT);
        }
        return;
    }
    const used = await tx.purchaseOrder.count({ where: { split_base_number: own.split_base_number, split_suffix: LAST_SUFFIX } });
    if (used > 0) throw new ValidationError(LETTER_LIMIT_MESSAGE, undefined, 422, PURCHASE_ORDER_ERROR_CODE.PO_SPLIT_LETTER_LIMIT);
};

/**
 * Validates the split choices of the locked PO and builds the canonical request. The movable quantity comes from the one helper that
 * the approve uses again (N12). Unknown slugs are 422; a charge that is not a FIXED charge is 400 (api.md).
 */
export const planSplitRequest = async (
    tx: Prisma.TransactionClient,
    input: { po: LockedPurchaseOrderRow; body: SplitBody },
): Promise<{ request: StoredSplitRequest; activity: string }> => {
    const { po, body } = input;
    const splitLines = body.split_lines ?? [];
    const lines = await lockPurchaseOrderItems(tx, po.id);
    const lineBySlug = new Map(lines.map((line) => [line.slug, line] as const));

    const lineIssues: Array<{ path: Array<string | number>; message: string }> = [];
    const moved = splitLines.map((row, index) => {
        const line = lineBySlug.get(row.item_slug);
        if (line === undefined) lineIssues.push({ path: ["split_lines", index, "item_slug"], message: "Item bukan milik Purchase Order ini" });
        return { row, line, quantity: new Prisma.Decimal(row.quantity) };
    });
    if (lineIssues.length > 0) throw new ValidationError("Item PO tidak ditemukan", lineIssues);

    const chargeRows = await tx.purchaseOrderCharge.findMany({ where: { po_id: po.id }, orderBy: { sort_order: "asc" } });
    const chargeBySlug = new Map(chargeRows.map((row) => [row.slug, row] as const));
    const modes = new Map<string, PurchaseSplitChargeModeDTO>();
    const chargeIssues: Array<{ path: Array<string | number>; message: string }> = [];
    (body.split_charges ?? []).forEach((choice, index) => {
        const charge = chargeBySlug.get(choice.charge_slug);
        if (charge === undefined) chargeIssues.push({ path: ["split_charges", index, "charge_slug"], message: "Biaya bukan milik Purchase Order ini" });
        else if (charge.charge_type !== "FIXED") throw new BadRequestError("Pilihan biaya hanya untuk biaya tetap (FIXED)", "VALIDATION_ERROR");
        else modes.set(charge.id, choice.mode);
    });
    if (chargeIssues.length > 0) throw new ValidationError("Biaya PO tidak ditemukan", chargeIssues);

    await assertLetterAvailable(tx, po);

    const movable = await loadMovableQuantities(tx, moved.flatMap(({ line }) => (line === undefined ? [] : [line.id])));
    const exceeded = moved.flatMap(({ row, line, quantity }) => {
        const room = line === undefined ? undefined : movable.get(line.id);
        return room !== undefined && quantity.greaterThan(room.movable) ? [{ item_slug: row.item_slug, max_quantity: room.movable.toFixed() }] : [];
    });
    if (exceeded.length > 0) {
        throw new ValidationError("Qty ke PO B melebihi qty yang dapat dipindah", { lines: exceeded }, 422, PURCHASE_ORDER_ERROR_CODE.PO_SPLIT_QTY_EXCEEDED);
    }

    const termsB = body.terms_b ?? { mode: "COPY_PATTERN" as const };
    let termsRequest: Parameters<typeof buildSplitRequest>[0]["termsB"] = { mode: "COPY_PATTERN" };
    if (termsB.mode === "MANUAL") {
        termsRequest = { mode: "MANUAL", payment_terms: termsB.payment_terms.map((term) => ({ amount: term.amount, due_date: isoDay(term.due_date) })) };
        // BR24 (AC39): the manual terms must add up to the PO B payable, with the charges as the choices put them.
        const movedById = new Map(moved.flatMap(({ line, quantity }) => (line === undefined ? [] : [[line.id, quantity] as const])));
        const goodsOf = (qtyOf: (line: (typeof lines)[number]) => Prisma.Decimal) =>
            lines.map((line) => ({ orderedQty: qtyOf(line), unitPrice: line.unit_price }));
        const goodsB = goodsOf((line) => movedById.get(line.id) ?? new Prisma.Decimal(0));
        const goodsA = goodsOf((line) => line.ordered_qty.minus(line.cancelled_qty).minus(movedById.get(line.id) ?? 0));
        const value = (goods: typeof goodsA): Prisma.Decimal => round2(goods.reduce((sum, row) => sum.plus(row.orderedQty.mul(row.unitPrice)), new Prisma.Decimal(0)));
        const plan = planSplitCharges(chargeRows, modes, { a: value(goodsA), b: value(goodsB) });
        const payableB = calculatePurchaseOrderTotals(goodsB.filter((row) => row.orderedQty.greaterThan(0)), po.exchange_rate, plan.forB).supplierPayableAmount;
        const sum = round2(termsB.payment_terms.reduce((total, term) => total.plus(term.amount), new Prisma.Decimal(0)));
        if (!sum.equals(payableB)) {
            const message = "Total termin PO B tidak sama dengan tagihan supplier PO B";
            throw new ValidationError(message, [{ path: ["terms_b", "payment_terms"], message }], 422, "PAYMENT_TERMS_TOTAL_MISMATCH");
        }
    }

    const request = buildSplitRequest({
        lines: moved.flatMap(({ line, quantity }) => (line === undefined ? [] : [{ line_slug: line.slug, quantity: quantity.toFixed(2) }])),
        charges: chargeRows.filter((row) => row.charge_type === "FIXED").map((row) => ({ charge_id: row.id, mode: modes.get(row.id) ?? "KEEP_ON_A" })),
        termsB: termsRequest,
    });
    return { request, activity: `Split Purchase Order diajukan ${po.slug}` };
};
