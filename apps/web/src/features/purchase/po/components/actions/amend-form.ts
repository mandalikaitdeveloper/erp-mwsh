import { ZodError } from "zod";
import { formatCurrencyAmount } from "@/lib/utils";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import type { PurchaseChargeBilledByDTO, PurchaseChargeTreatmentDTO, SupplierCurrencyDTO } from "@erp/shared";
import type { PoChargeFlags } from "@/features/purchase/po/po-flags";
import type { AmendCharge, AmendSnapshot } from "@/features/purchase/po/po-amend-payload";
import type { AmendTermRow, SplitChargeMode } from "@/features/purchase/po/po-amend-calc";
import type { PurchaseSplitTermsBModeDTO } from "@erp/shared/purchase/po/revision/revision.schema";
import { resolveChargePair, type ChargeMasterLookup } from "@/features/purchase/po/po-charge-preview";
import type { RequestPurchaseOrderAmendDTO } from "@erp/shared/purchase/po/amend/amend.schema";
import { buildPurchaseOrderNumber, parsePurchaseOrderNumber, purchaseOrderNumberPreview, PurchaseOrderNumberSequenceSchema, type PurchaseOrderNumberSeriesDTO } from "@erp/shared/purchase/po/po-number-series";

// Hotfix 2026-11-04: `qty` is the new ordered quantity as typed; `minQty` is the server floor.
export type AmendLine = {
    // `label` is "SKU name" (BR18). The line unit (BR6): `unitId` is the chosen unit, `initialUnitId` the stored one.
    // `unitLocked` is true after the first shipment or receipt: the unit cannot change (BR24).
    itemId: string | null; sku: string | null; unitId: number; initialUnitId: number; unitName: string; itemUnitId: number | null; unitLocked: boolean;
    slug: string; label: string; effectiveQty: number; initialPrice: number; price: string; syncMasterPrice: boolean;
    cancelledQty: number; initialQty: number; qty: string; minQty: number;
    // BR24 "Qty ke PO B": the typed quantity that moves to PO B, and the movable quantity of the detail (null = no split offered).
    splitQty: string; splittableQty: number | null;
};
export type AmendState = {
    expectedDeliveryDate: string;
    // The stored date and number support the number preview; the sequence stays text to preserve leading zeroes.
    poDate: string;
    poNumber: string;
    storedPoDate: string;
    numberSeries: PurchaseOrderNumberSeriesDTO | null | undefined;
    retiredPoNumbers: string[];
    numberMode: "KEEP" | "AUTOMATIC" | "MANUAL";
    sequence: string;
    currency: SupplierCurrencyDTO;
    // Negotiated rate as typed (IDR: "1"); defaults to the PO rate, or to master after a currency change.
    exchangeRate: string;
    lines: AmendLine[];
    // billed_by drives the supplier-payable preview; category names for the picker come from the PO's charge rows.
    // `treatment` lets the Non-PPN switch see an INPUT_VAT charge; it is never sent.
    // `slug` is the stored charge; the split names a FIXED charge by it (BR28). It never reaches the amend body.
    charges: Array<{ slug?: string; label: string; charge_type: "PERCENT" | "FIXED"; value: string; category_slug: string; billed_by?: PurchaseChargeBilledByDTO; treatment?: PurchaseChargeTreatmentDTO }>;
    terms: AmendTermRow[];
    flags: PoChargeFlags;
    // BR28: the choice per FIXED charge of PO A, by charge slug. BR24: the terms of PO B (rows only for `MANUAL`).
    splitCharges: Record<string, SplitChargeMode>;
    termsB: { mode: PurchaseSplitTermsBModeDTO; rows: AmendTermRow[] };
};
export type AmendFormValues = AmendState & Pick<RequestPurchaseOrderAmendDTO, "reason">;

/** One FIXED charge of the split block: its amount, its hint share on PO A and PO B, and the chosen mode (BR28). */
export type SplitFixedChargeRow = { slug: string; label: string; amount: number; a: number; b: number; mode: SplitChargeMode };

/** Lowest ordered quantity of a line: cancelled + received + legacy missing + still in Incoming (server floor). */
export function amendLineMinQty(item: { cancelled_qty: number; qc?: { supplier_received_qty: number; legacy_settled_missing_qty: number; active_incoming_qty: number } }): number {
    const qc = item.qc;
    return Math.round((item.cancelled_qty + (qc ? qc.supplier_received_qty + qc.legacy_settled_missing_qty + qc.active_incoming_qty : 0)) * 100) / 100;
}

export function amendQtyError(text: string, minQty: number): string | null {
    const value = Number(text);
    if (text.trim() === "" || !Number.isFinite(value)) return "Qty wajib diisi";
    if (value <= 0) return "Qty harus lebih dari 0";
    if (value < minQty) return `Qty minimal ${minQty.toLocaleString("id-ID")}`;
    return null;
}

/** The text of the Input of a term: the amount that the form shows. The last open term holds the remainder (A0). */
export function termInputs(terms: readonly AmendTermRow[], currency: SupplierCurrencyDTO): Array<AmendTermRow & { input: string }> {
    const lastUnlocked = terms.reduce((last, term, index) => term.locked ? last : index, -1);
    return terms.map((term, index) => ({
        ...term,
        input: index === lastUnlocked && !(term.amount > 0) ? "-"
            : term.locked || index === lastUnlocked ? formatCurrencyAmount(term.amount, currency)
            : term.input ?? String(term.amount),
    }));
}

/** A thrown Zod error carries the issues as JSON in `message`; the sheet shows the first issue text. */
export const payloadErrorMessage = (error: unknown): string =>
    error instanceof ZodError ? error.issues[0]?.message ?? "Periksa data amend" : error instanceof Error ? error.message : "Periksa data amend";

const SPLIT_QTY_TEXT = /^\d+([.,]\d+)?$/;

/**
 * The message of a typed "Qty ke PO B" (AC33), or null. Empty and 0 mean nothing moves. `maxQty` is the movable quantity of the
 * detail; null means the detail does not say, so the server checks the maximum.
 */
export function amendLineSplitError(text: string, maxQty: number | null): string | null {
    const trimmed = text.trim();
    if (trimmed === "") return null;
    if (!SPLIT_QTY_TEXT.test(trimmed)) return "Qty tidak valid";
    if ((trimmed.split(/[.,]/)[1] ?? "").length > 2) return "Maksimal 2 angka desimal";
    const value = Number(trimmed.replace(",", "."));
    if (maxQty !== null && value > maxQty) return `Maksimal ${maxQty.toLocaleString("id-ID")} dapat dipindah`;
    return null;
}

/** BR24: any "Qty ke PO B" above 0 makes the request a split (U8). */
export const isSplitState = (lines: ReadonlyArray<Pick<AmendLine, "splitQty">>): boolean =>
    lines.some((line) => SPLIT_QTY_TEXT.test(line.splitQty.trim()) && Number(line.splitQty.trim().replace(",", ".")) > 0);

const day = (value: Date | string | null | undefined): string => (value ? new Date(value).toISOString().slice(0, 10) : "");

export type PoNumberChange = { from: string; to: string; automatic: boolean } | null;

export function poNumberChange(state: Pick<AmendState, "poDate" | "storedPoDate" | "poNumber" | "numberMode" | "sequence" | "numberSeries" | "retiredPoNumbers">): PoNumberChange {
    const series = state.numberSeries;
    if (!series) return null;
    const prefix = purchaseOrderNumberPreview(series, state.poDate);
    if (state.numberMode === "MANUAL") {
        if (!PurchaseOrderNumberSequenceSchema.safeParse(state.sequence).success) return { from: state.poNumber, to: `${prefix}${state.sequence}`, automatic: false };
        const to = buildPurchaseOrderNumber(series, state.poDate, Number(state.sequence));
        return to === state.poNumber ? null : { from: state.poNumber, to, automatic: false };
    }
    if (state.numberMode === "KEEP" && state.poDate === state.storedPoDate) return null;
    const parsed = parsePurchaseOrderNumber(state.poNumber);
    if (state.numberMode === "KEEP" && series.format === "FRAGRANCE" && state.poDate.slice(0, 4) === state.storedPoDate.slice(0, 4)
        && parsed?.prefix === series.prefix && parsed.format === "FRAGRANCE") {
        const candidate = buildPurchaseOrderNumber(series, state.poDate, parsed.sequenceValue);
        if (!state.retiredPoNumbers.includes(candidate)) return { from: state.poNumber, to: `${candidate} (urutan tetap bila belum dipakai PO lain)`, automatic: true };
    }
    return { from: state.poNumber, to: `${prefix}… (nomor baru otomatis saat disimpan)`, automatic: true };
}

export function amendStateFromDetail(po: ResponsePurchaseOrderDTO): AmendState {
    return {
        expectedDeliveryDate: day(po.expected_delivery_date),
        poDate: day(po.po_date),
        poNumber: po.po_number ?? "",
        storedPoDate: day(po.po_date),
        numberSeries: po.number_series,
        retiredPoNumbers: po.retired_po_numbers ?? [],
        numberMode: "KEEP",
        sequence: "",
        currency: po.currency,
        exchangeRate: String(po.exchange_rate),
        lines: (po.items ?? []).map((item) => ({
            slug: item.slug, label: item.item ? `${item.item.sku} ${item.item.name}`.trim() : item.slug,
            itemId: item.item?.id ?? null, sku: item.item?.sku ?? null, unitId: item.unit?.id ?? 0, initialUnitId: item.unit?.id ?? 0,
            unitName: item.unit?.name ?? "", itemUnitId: item.item_unit?.id ?? null, unitLocked: item.unit_locked ?? false,
            effectiveQty: item.ordered_qty - item.cancelled_qty, initialPrice: item.unit_price, price: String(item.unit_price), syncMasterPrice: false,
            cancelledQty: item.cancelled_qty, initialQty: item.ordered_qty, qty: String(item.ordered_qty), minQty: amendLineMinQty(item),
            splitQty: "", splittableQty: item.splittable_qty == null ? null : Number(item.splittable_qty),
        })),
        charges: (po.charges ?? []).map((charge) => ({
            slug: charge.slug, label: charge.label, charge_type: charge.charge_type, category_slug: charge.category.slug, billed_by: charge.billed_by, treatment: charge.treatment,
            value: String(charge.charge_type === "PERCENT" ? charge.percent_value ?? 0 : charge.amount),
        })),
        terms: (po.payment_terms ?? []).map((term) => {
            // BR13: a term with an allocated payment is locked, also when it is not closed. `paid_amount` is absent until the API fills it.
            const closed = term.status === "PAID";
            const partlyPaid = !closed && (term.paid_amount ?? 0) > 0;
            return { slug: term.slug, amount: term.amount, due_date: day(term.due_date), locked: closed || partlyPaid, ...(partlyPaid ? { partlyPaid } : {}) };
        }),
        flags: { noAdditionalCharges: po.no_additional_charges ?? false, vatExempt: po.vat_exempt ?? false },
        splitCharges: Object.fromEntries((po.charges ?? []).filter((charge) => charge.charge_type === "FIXED").map((charge) => [charge.slug, "KEEP_ON_A" as const])),
        termsB: { mode: "COPY_PATTERN", rows: [] },
    };
}

// `treatment` only drives the preview of a discount (po-discount N6); the payload builder never sends it.
export const chargesFromState = (charges: AmendState["charges"]): AmendCharge[] => charges.map((charge) => ({
    label: charge.label, charge_type: charge.charge_type, category_slug: charge.category_slug, billed_by: charge.billed_by,
    ...(charge.treatment ? { treatment: charge.treatment } : {}),
    ...(charge.charge_type === "PERCENT" ? { percent_value: Number(charge.value) } : { fixed_amount: Number(charge.value) }),
}));

// One row of the amend preview: its amount in the PO currency, and whether the row is a deduction (N6).
export type AmendChargeRow = { amount: number; amountIdr: number; discount: boolean };

const chargesKey = (charges: AmendState["charges"]): string =>
    JSON.stringify(charges.map((charge) => [charge.label.trim(), charge.charge_type, Number(charge.value), charge.category_slug]));

/**
 * Charges of the amend preview. The amend sends `charges` only when they changed (or the currency did); a write
 * with charges gives each row the master pair when the master or the snapshot treatment is DISCOUNT (po-discount
 * BR8). A write without charges keeps the stored snapshots (BR9, AC11).
 */
export function previewAmendCharges(initial: AmendState, current: AmendState, masters: ChargeMasterLookup): AmendCharge[] {
    const chargesSent = current.currency !== initial.currency || chargesKey(initial.charges) !== chargesKey(current.charges);
    const rows = chargesFromState(current.charges);
    if (!chargesSent) return rows;
    return rows.map((row) => {
        const pair = resolveChargePair(row, masters);
        return { ...row, ...(pair.billed_by ? { billed_by: pair.billed_by } : {}), ...(pair.treatment ? { treatment: pair.treatment } : {}) };
    });
}

export function snapshotFromState(state: AmendState, exchangeRateHistoryId: string | null): AmendSnapshot {
    return {
        expectedDeliveryDate: state.expectedDeliveryDate,
        poDate: state.poDate,
        numberMode: state.numberMode,
        sequence: state.sequence,
        currency: state.currency,
        exchangeRate: state.currency === "IDR" ? 1 : Number(state.exchangeRate),
        exchangeRateHistoryId,
        items: state.lines.map((line) => ({ slug: line.slug, unitPrice: Number(line.price), orderedQty: Number(line.qty), syncMasterPrice: line.syncMasterPrice, unitId: line.unitId, initialUnitId: line.initialUnitId })),
        charges: chargesFromState(state.charges),
        terms: state.terms.map((term) => ({ ...(term.slug === undefined ? {} : { slug: term.slug }), amount: term.amount, due_date: term.due_date })),
        flags: state.flags,
    };
}

// IDR never has a master snapshot (server resolves it as null); a foreign target uses the latest master snapshot.
export function amendSnapshotId(input: { currencyChanged: boolean; targetCurrency: SupplierCurrencyDTO; ratesId: string | null; poSnapshotId: string | null }): string | null {
    if (!input.currencyChanged) return input.poSnapshotId;
    return input.targetCurrency === "IDR" ? null : input.ratesId;
}

const RENDERED_FIELD = /^(reason|po_date|expected_delivery_date|po_number_change(?:\.sequence)?|items\.\d+\.(item_slug|unit_id|unit_price|ordered_qty|sync_master_price)|charges\.\d+\.(label|category_slug|percent_value|fixed_amount)|split_lines\.\d+\.quantity|terms_b\.payment_terms(?:\.\d+\.(?:amount|due_date))?)$/;

// Only paths the drawer renders become field errors; everything else must surface as a global message.
// The server reports `items.<payload index>`; the payload only carries changed rows, so map back by slug.
export function amendFieldPath(path: string | Array<string | number>, items?: { payload: readonly string[]; lines: readonly string[] }): string | null {
    const key = Array.isArray(path) ? path.join(".") : path;
    if (key === "exchange_rate") return "exchangeRate";
    if (!RENDERED_FIELD.test(key)) return null;
    const match = /^items\.(\d+)\.(.+)$/.exec(key);
    if (!match || !items) return key;
    const slug = items.payload[Number(match[1])];
    const line = slug === undefined ? -1 : items.lines.indexOf(slug);
    return line < 0 ? null : `items.${line}.${match[2]}`;
}
