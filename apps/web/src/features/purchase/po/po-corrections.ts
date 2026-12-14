import { PurchaseApprovalCorrectionFieldEnumSchema } from "@erp/shared/enums";
import type {
    PurchaseApprovalCorrectionFieldDTO,
    PurchaseApprovalCorrectionOutcomeDTO,
    PurchaseApprovalCorrectionScopeDTO,
} from "@erp/shared/enums";
import {
    correctionAnchorKey,
    RequestPurchaseOrderCorrectionSchema,
    type PurchaseOrderCorrectionInputDTO,
    type RequestPurchaseOrderCorrectionDTO,
    type ResponsePurchaseApprovalCorrectionDTO,
} from "@erp/shared/purchase/approval/approval.schema";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import {
    correctionValuesEqual,
    resolveCorrectionOutcome,
    toCorrectionDay,
    type CorrectionRowsSnapshot,
    type CorrectionTarget,
    type CorrectionValue,
} from "@erp/shared/purchase/approval/correction-outcome";
import { formatCurrencyAmount, formatUnitPrice } from "@/lib/utils";

// The parts of a PO form this module reads. Main editor forms hold all three; the subform
// drawers hold only `charges` or `payment_terms`, so every helper works on a slice merged
// over the saved PO and only applies suggestions to scopes the slice owns.
type FormItemSlice = { item_slug?: string | undefined; ordered_qty: string; unit_price: string; override_reason?: string | null };
type FormTermSlice = { percent_of_total: string; due_date: string };
type FormChargeSlice = { charge_type: "PERCENT" | "FIXED"; percent_value?: string; fixed_amount?: string };
export type CorrectionFormSlice = {
    items?: ReadonlyArray<FormItemSlice>;
    payment_terms?: ReadonlyArray<FormTermSlice>;
    charges?: ReadonlyArray<FormChargeSlice>;
};
export type CorrectionFormScope = "PO_ITEM" | "PAYMENT_TERM" | "CHARGE";
export type CorrectionFormPatch = Array<{ path: string; value: string }>;
export type ActiveCorrections = {
    submissionNo: number;
    decidedBy: string | null;
    reason: string | null;
    corrections: ResponsePurchaseApprovalCorrectionDTO[];
};

export const CORRECTION_SCOPE_LABELS: Record<PurchaseApprovalCorrectionScopeDTO, string> = {
    PO_HEADER: "Header PO",
    PO_ITEM: "Baris Item",
    PAYMENT_TERM: "Termin Pembayaran",
    CHARGE: "Biaya Tambahan",
};
export const CORRECTION_FIELD_LABELS: Record<PurchaseApprovalCorrectionFieldDTO, string> = {
    ordered_qty: "Qty",
    unit_price: "Harga Satuan",
    percent_of_total: "Persentase",
    due_date: "Jatuh Tempo",
    fixed_amount: "Nominal",
    percent_value: "Persentase Biaya",
};
export const CORRECTION_OUTCOME_LABELS: Record<PurchaseApprovalCorrectionOutcomeDTO, string> = {
    APPLIED: "Diterapkan",
    CHANGED: "Diubah berbeda",
    UNCHANGED: "Tidak diubah",
    REMOVED: "Baris dihapus",
};

export const correctionFieldLabel = (field: string | null): string => {
    const parsed = PurchaseApprovalCorrectionFieldEnumSchema.safeParse(field);
    return parsed.success ? CORRECTION_FIELD_LABELS[parsed.data] : "Seluruh bagian";
};

export const scopesOfSlice = (slice: CorrectionFormSlice): CorrectionFormScope[] => [
    ...(slice.items ? (["PO_ITEM"] as const) : []),
    ...(slice.payment_terms ? (["PAYMENT_TERM"] as const) : []),
    ...(slice.charges ? (["CHARGE"] as const) : []),
];

const toActive = (approval: NonNullable<ResponsePurchaseOrderDTO["approvals"]>[number]): ActiveCorrections => ({
    submissionNo: approval.submission_no,
    decidedBy: approval.decided_by,
    reason: approval.reason,
    corrections: approval.corrections,
});
const latestFirst = (po: ResponsePurchaseOrderDTO) => [...(po.approvals ?? [])].sort((a, b) => b.submission_no - a.submission_no);

/** Corrections the creator still has to act on: latest round, only while the PO is DRAFT. */
export function getActiveCorrections(po: ResponsePurchaseOrderDTO): ActiveCorrections | null {
    if (po.status !== "DRAFT") return null;
    const latest = latestFirst(po)[0];
    return latest && latest.decision === "CORRECTION_REQUESTED" ? toActive(latest) : null;
}

/**
 * Outcomes of the most recent correction round (shown to approvers). Only that round counts:
 * a newer reason-only round means there is nothing structured to report, not an older round's result.
 */
export function getPreviousOutcomes(po: ResponsePurchaseOrderDTO): ActiveCorrections | null {
    const round = latestFirst(po).find((approval) => approval.decision === "CORRECTION_REQUESTED");
    return round && round.corrections.some((c) => c.outcome != null) ? toActive(round) : null;
}

const scalar = (value: unknown): CorrectionValue | null =>
    typeof value === "number" || typeof value === "string" ? value : null;

export function toCorrectionTargetFromResponse(c: ResponsePurchaseApprovalCorrectionDTO): CorrectionTarget | null {
    if (c.is_legacy) return null;
    const parsed = PurchaseApprovalCorrectionFieldEnumSchema.safeParse(c.field);
    if (!parsed.success) return null;
    const field = parsed.data;
    // An item line has no RM anchor: the response names the line by `anchor_po_item_slug` (BR21).
    if (c.scope === "PO_ITEM" && c.anchor_po_item_slug && (field === "ordered_qty" || field === "unit_price")) {
        return { scope: "PO_ITEM", po_item_slug: c.anchor_po_item_slug, field };
    }
    if (c.anchor_sort_order == null) return null;
    if (c.scope === "PAYMENT_TERM" && (field === "percent_of_total" || field === "due_date")) {
        return { scope: "PAYMENT_TERM", sort_order: c.anchor_sort_order, field };
    }
    if (c.scope === "CHARGE" && (field === "fixed_amount" || field === "percent_value")) {
        return { scope: "CHARGE", sort_order: c.anchor_sort_order, field };
    }
    return null;
}

export function savedRowsSnapshot(po: ResponsePurchaseOrderDTO): CorrectionRowsSnapshot {
    return {
        items: (po.items ?? []).map((item) => ({ po_item_slug: item.slug, ordered_qty: item.ordered_qty, unit_price: item.unit_price })),
        payment_terms: (po.payment_terms ?? []).map((term) => ({ percent_of_total: term.percent_of_total, due_date: toCorrectionDay(term.due_date) })),
        charges: (po.charges ?? []).map((charge) => ({
            charge_type: charge.charge_type,
            percent_value: charge.percent_value,
            fixed_amount: charge.charge_type === "FIXED" ? charge.amount : null,
        })),
    };
}

/** Saved PO with the collections the current form owns replaced by the form's (string) values. */
export function mergedRowsSnapshot(po: ResponsePurchaseOrderDTO, slice: CorrectionFormSlice): CorrectionRowsSnapshot {
    const saved = savedRowsSnapshot(po);
    return {
        items: slice.items
            // A row added in the form has no line slug yet, so no correction can name it.
            ? slice.items.flatMap((item) => item.item_slug ? [{ po_item_slug: item.item_slug, ordered_qty: Number(item.ordered_qty), unit_price: Number(item.unit_price) }] : [])
            : saved.items,
        payment_terms: slice.payment_terms
            ? slice.payment_terms.map((term) => ({ percent_of_total: Number(term.percent_of_total), due_date: term.due_date }))
            : saved.payment_terms,
        charges: slice.charges
            ? slice.charges.map((charge) => ({
                charge_type: charge.charge_type,
                percent_value: charge.charge_type === "PERCENT" ? Number(charge.percent_value) : null,
                fixed_amount: charge.charge_type === "FIXED" ? Number(charge.fixed_amount) : null,
            }))
            : saved.charges,
    };
}

export function liveCorrectionState(c: ResponsePurchaseApprovalCorrectionDTO, rows: CorrectionRowsSnapshot): PurchaseApprovalCorrectionOutcomeDTO | null {
    const target = toCorrectionTargetFromResponse(c);
    const previous = scalar(c.previous_value);
    const suggested = scalar(c.suggested_value);
    if (!target || previous === null || suggested === null) return null;
    return resolveCorrectionOutcome({ target, previous_value: previous, suggested_value: suggested }, rows).outcome;
}

/** Form writes for `Terapkan`; empty when the scope is not owned by this form or the anchor no longer fits. */
export function applyCorrectionPatch(c: ResponsePurchaseApprovalCorrectionDTO, slice: CorrectionFormSlice, submissionNo: number): CorrectionFormPatch {
    const target = toCorrectionTargetFromResponse(c);
    const suggested = scalar(c.suggested_value);
    if (!target || suggested === null || !scopesOfSlice(slice).includes(target.scope)) return [];
    const value = String(suggested);
    if (target.scope === "PO_ITEM") {
        const index = (slice.items ?? []).findIndex((item) => item.item_slug === target.po_item_slug);
        const item = slice.items?.[index];
        if (!item) return [];
        const patch: CorrectionFormPatch = [{ path: `items.${index}.${target.field}`, value }];
        if (target.field === "unit_price" && !(item.override_reason ?? "").trim()) {
            patch.push({ path: `items.${index}.override_reason`, value: `Sesuai koreksi approval #${submissionNo}` });
        }
        return patch;
    }
    if (target.scope === "PAYMENT_TERM") {
        return slice.payment_terms?.[target.sort_order] ? [{ path: `payment_terms.${target.sort_order}.${target.field}`, value }] : [];
    }
    const charge = slice.charges?.[target.sort_order];
    const fits = charge && (target.field === "fixed_amount" ? charge.charge_type === "FIXED" : charge.charge_type === "PERCENT");
    return fits ? [{ path: `charges.${target.sort_order}.${target.field}`, value }] : [];
}

export function formatCorrectionValue(field: string | null, value: unknown, currency: ResponsePurchaseOrderDTO["currency"]): string {
    const v = scalar(value);
    if (v === null) return "—";
    if (field === "due_date") return new Date(`${toCorrectionDay(String(v))}T00:00:00.000Z`).toLocaleDateString("id-ID", { timeZone: "UTC" });
    const number = Number(v);
    if (field === "unit_price") return formatUnitPrice(number, currency);
    if (field === "fixed_amount") return formatCurrencyAmount(number, currency);
    const text = number.toLocaleString("id-ID", { maximumFractionDigits: 2 });
    return field === "percent_of_total" || field === "percent_value" ? `${text}%` : text;
}

/** Mirrors `corrections.max(100)` in RequestPurchaseOrderCorrectionSchema. */
const MAX_CORRECTIONS = 100;

export type SuggestionDraft = { value: string; reason: string };
export type SuggestionDrafts = Record<string, SuggestionDraft>;
type Candidate = { key: string; correction: PurchaseOrderCorrectionInputDTO; current: CorrectionValue };

/**
 * Turns the approver's per-row drafts into the wire request. Errors are keyed by the
 * draft key (`correctionAnchorKey`) so the dialog can show them under the right input.
 */
export function buildCorrectionRequest(
    po: ResponsePurchaseOrderDTO,
    drafts: SuggestionDrafts,
    reason: string,
    expectedVersion: number,
): { body?: Omit<RequestPurchaseOrderCorrectionDTO, "idempotency_key">; errors: Record<string, string>; reasonError?: string; formError?: string } {
    const errors: Record<string, string> = {};
    const candidates: Candidate[] = [];
    const note = (noteKey: string): string | null => drafts[noteKey]?.reason.trim() || null;
    const numberOf = (key: string): number | null => {
        const raw = drafts[key]?.value.trim() ?? "";
        if (raw === "") return null;
        const value = Number(raw);
        if (!Number.isFinite(value)) { errors[key] = "Angka tidak valid"; return null; }
        return value;
    };

    for (const item of po.items ?? []) {
        const noteKey = correctionAnchorKey({ scope: "PO_ITEM", po_item_slug: item.slug, field: "unit_price" });
        for (const [field, current] of [["ordered_qty", item.ordered_qty], ["unit_price", item.unit_price]] as const) {
            const key = correctionAnchorKey({ scope: "PO_ITEM", po_item_slug: item.slug, field });
            const value = numberOf(key);
            if (value !== null) candidates.push({ key, current, correction: { scope: "PO_ITEM", po_item_slug: item.slug, field, suggested_value: value, reason: note(noteKey) } });
        }
    }
    (po.payment_terms ?? []).forEach((term, sortOrder) => {
        const noteKey = correctionAnchorKey({ scope: "PAYMENT_TERM", sort_order: sortOrder, field: "due_date" });
        const pctKey = correctionAnchorKey({ scope: "PAYMENT_TERM", sort_order: sortOrder, field: "percent_of_total" });
        const pct = numberOf(pctKey);
        if (pct !== null) candidates.push({ key: pctKey, current: term.percent_of_total, correction: { scope: "PAYMENT_TERM", sort_order: sortOrder, field: "percent_of_total", suggested_value: pct, reason: note(noteKey) } });
        const due = drafts[noteKey]?.value.trim() ?? "";
        if (due !== "") candidates.push({ key: noteKey, current: toCorrectionDay(term.due_date), correction: { scope: "PAYMENT_TERM", sort_order: sortOrder, field: "due_date", suggested_value: due, reason: note(noteKey) } });
    });
    (po.charges ?? []).forEach((charge, sortOrder) => {
        const field = charge.charge_type === "FIXED" ? "fixed_amount" : "percent_value";
        const key = correctionAnchorKey({ scope: "CHARGE", sort_order: sortOrder, field });
        const value = numberOf(key);
        const current = charge.charge_type === "FIXED" ? charge.amount : (charge.percent_value ?? 0);
        if (value !== null) candidates.push({ key, current, correction: { scope: "CHARGE", sort_order: sortOrder, field, suggested_value: value, reason: note(key) } });
    });

    for (const candidate of candidates) {
        if (correctionValuesEqual(candidate.correction.field, candidate.correction.suggested_value, candidate.current)) {
            errors[candidate.key] = "Usulan sama dengan nilai saat ini";
        }
    }
    const trimmedReason = reason.trim();
    const body: Omit<RequestPurchaseOrderCorrectionDTO, "idempotency_key"> = {
        expected_version: expectedVersion,
        reason: trimmedReason,
        ...(candidates.length > 0 ? { corrections: candidates.map((candidate) => candidate.correction) } : {}),
    };
    const parsed = RequestPurchaseOrderCorrectionSchema.safeParse({ ...body, idempotency_key: crypto.randomUUID() }); // the dialog adds the real key
    let reasonError: string | undefined;
    let formError: string | undefined;
    if (!parsed.success) {
        for (const issue of parsed.error.issues) {
            const [root, index] = issue.path;
            if (root === "reason") { reasonError = "Catatan umum wajib diisi"; continue; }
            const candidate = root === "corrections" && typeof index === "number" ? candidates[index] : undefined;
            if (candidate) { if (!errors[candidate.key]) errors[candidate.key] = issue.message; continue; }
            // Issues without a row (e.g. the 100-suggestion cap) must still reach the user.
            formError ??= issue.message;
        }
    }
    if (candidates.length > MAX_CORRECTIONS) formError = `Maksimal ${MAX_CORRECTIONS} usulan per pengajuan (saat ini ${candidates.length})`;
    if (!trimmedReason) reasonError = "Catatan umum wajib diisi";
    if (reasonError || formError || Object.keys(errors).length > 0 || !parsed.success) {
        return { errors, ...(reasonError ? { reasonError } : {}), ...(formError ? { formError } : {}) };
    }
    return { body, errors };
}

/** Rows of the saved PO that carry an active correction (detail tables mark them). */
export function correctedAnchors(po: ResponsePurchaseOrderDTO): { lineSlugs: string[]; termIndexes: number[]; chargeIndexes: number[] } {
    const targets = (getActiveCorrections(po)?.corrections ?? []).flatMap((c) => {
        const target = toCorrectionTargetFromResponse(c);
        return target ? [target] : [];
    });
    const unique = <T,>(values: T[]): T[] => [...new Set(values)];
    return {
        lineSlugs: unique(targets.flatMap((t) => (t.scope === "PO_ITEM" ? [t.po_item_slug] : []))),
        termIndexes: unique(targets.flatMap((t) => (t.scope === "PAYMENT_TERM" ? [t.sort_order] : []))),
        chargeIndexes: unique(targets.flatMap((t) => (t.scope === "CHARGE" ? [t.sort_order] : []))),
    };
}
