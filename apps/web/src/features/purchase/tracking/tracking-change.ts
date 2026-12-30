import { format, isValid, parseISO } from "date-fns";
import { id } from "date-fns/locale";
import type { ResponsePurchaseTrackingChangeDTO } from "@erp/shared/purchase/tracking/tracking.schema";
import { formatQuantity } from "@/lib/utils";
import { TRACKING_STAGE_LABELS } from "./tracking.labels";

const EMPTY = "—";

// BR15: only production rows get this operation; the title stays the same for every target so the record is total.
const AUTO_START_TITLE = "Produksi dimulai otomatis dari pembayaran";

const TITLES: Record<ResponsePurchaseTrackingChangeDTO["target"], Record<ResponsePurchaseTrackingChangeDTO["operation"], string>> = {
    PRODUCTION: { SET: "Progres produksi diatur", CREATE: "Progres produksi dibuat", UPDATE: "Progres produksi diubah", DELETE: "Progres produksi dihapus", AUTO_START: AUTO_START_TITLE },
    SHIPMENT: { SET: "Pengiriman diatur", CREATE: "Pengiriman dibuat", UPDATE: "Pengiriman diubah", DELETE: "Pengiriman dihapus", AUTO_START: AUTO_START_TITLE },
    REMARK: { SET: "Keterangan diubah", CREATE: "Keterangan dibuat", UPDATE: "Keterangan diubah", DELETE: "Keterangan dihapus", AUTO_START: AUTO_START_TITLE },
    // Production batches: one title per command, so the journal tells a new batch, a progress save, and a removal apart.
    PRODUCTION_BATCH: { SET: "Progres batch diatur", CREATE: "Batch produksi ditambahkan", UPDATE: "Progres batch diubah", DELETE: "Batch produksi dihapus", AUTO_START: AUTO_START_TITLE },
    // PU4 BR8: the first PO ETA is a set (SET), every later one is a revision (UPDATE).
    PO_ETA: { SET: "ETA PO diatur", CREATE: "ETA PO dibuat", UPDATE: "ETA PO diubah", DELETE: "ETA PO dihapus", AUTO_START: AUTO_START_TITLE },
};

// The ETA of a PO is not the ETA of a shipment: the journal row of target PO_ETA says which one changed.
const PO_ETA_FIELD_LABELS: Record<string, string> = { eta_date: "ETA PO" };

const FIELD_LABELS: Record<string, string> = {
    stage: "Tahap",
    planned_start_date: "Tanggal mulai rencana",
    planned_finish_date: "Tanggal selesai rencana",
    production_days: "Lama produksi (hari)",
    actual_start_date: "Tanggal mulai aktual",
    actual_finish_date: "Tanggal selesai aktual",
    blocker_note: "Kendala",
    transport_method: "Metode",
    reference: "Referensi",
    shipped_on: "Tanggal kirim",
    eta_date: "ETA",
    transit_days: "Lama pengiriman (hari)",
    arrived_on: "Tanggal tiba",
    items: "Item",
    qc_incoming_slug: "Dokumen QC",
    remark: "Keterangan",
    batch_no: "Nomor batch",
    quantity: "Kuantitas",
    deleted: "Dihapus",
    check_required: "Perlu cek produksi",
};

// Only these fields hold calendar days. Any other text, such as a reference or a note, is shown as written.
const DATE_FIELDS: ReadonlySet<string> = new Set([
    "planned_start_date", "planned_finish_date", "actual_start_date", "actual_finish_date", "shipped_on", "eta_date", "arrived_on",
]);
// The event subject. A snapshot carries these when the API knows them; they identify the event and are not changes.
const SUBJECT_KEYS: ReadonlySet<string> = new Set(["po_item_slug", "shipment_slug"]);

/** Names for the slugs in a snapshot. Items come from the PO detail; a missing label falls back to the slug. */
export type TrackingChangeLabels = {
    items: Record<string, { label: string; unit: string | null }>;
    shipments?: Record<string, string>;
    /** QC incoming codes by slug. A missing code falls back to the slug. */
    incomings?: Record<string, string>;
};

export type TrackingChangeDescription = { title: string; subject: string | null; lines: string[] };

type ChangeField = { label: string; before: string; after: string };

type Snapshot = Record<string, unknown> | null;

function slugOf(snapshot: Snapshot, key: string): string | null {
    const value = snapshot?.[key];
    return typeof value === "string" && value !== "" ? value : null;
}

function subjectOf(change: ResponsePurchaseTrackingChangeDTO, labels: TrackingChangeLabels | undefined): string | null {
    if (change.target === "PRODUCTION" || change.target === "PRODUCTION_BATCH") {
        const slug = slugOf(change.after, "po_item_slug") ?? slugOf(change.before, "po_item_slug");
        if (slug === null) return null;
        const item = `Item: ${labels?.items[slug]?.label ?? slug}`;
        const batchNo = change.target === "PRODUCTION_BATCH" ? (change.after?.["batch_no"] ?? change.before?.["batch_no"]) : undefined;
        return typeof batchNo === "number" ? `${item} · Batch ${batchNo}` : item;
    }
    const slug = slugOf(change.after, "shipment_slug") ?? slugOf(change.before, "shipment_slug");
    return slug === null ? null : `Pengiriman: ${labels?.shipments?.[slug] ?? slug}`;
}

function formatValue(field: string, value: unknown, labels?: TrackingChangeLabels): string {
    if (value === null || value === undefined) return EMPTY;
    if (field === "qc_incoming_slug" && typeof value === "string") return labels?.incomings?.[value] ?? value;
    if (field === "stage" && typeof value === "string") return (TRACKING_STAGE_LABELS as Record<string, string>)[value] ?? value;
    if (typeof value === "string" && DATE_FIELDS.has(field)) {
        const date = parseISO(value.slice(0, 10));
        return isValid(date) ? format(date, "d MMM yyyy", { locale: id }) : value;
    }
    if (typeof value === "string") return value;
    if (typeof value === "boolean") return value ? "Ya" : "Tidak";
    return String(value);
}

function allocationsOf(value: unknown): Map<string, number> {
    const result = new Map<string, number>();
    if (!Array.isArray(value)) return result;
    for (const entry of value) {
        if (typeof entry !== "object" || entry === null || !("po_item_slug" in entry) || !("quantity" in entry)) continue;
        const slug = entry.po_item_slug;
        const quantity = Number(entry.quantity);
        if (typeof slug === "string" && !Number.isNaN(quantity)) result.set(slug, quantity);
    }
    return result;
}

/** One line per item whose quantity changed, with the unit of that item. Quantities of different units never add up. */
function allocationFields(before: unknown, after: unknown, firstSave: boolean, labels: TrackingChangeLabels | undefined): ChangeField[] {
    const previous = allocationsOf(before);
    const next = allocationsOf(after);
    const slugs = [...next.keys(), ...[...previous.keys()].filter((slug) => !next.has(slug))];
    const fields: ChangeField[] = [];
    for (const slug of slugs) {
        const item = labels?.items[slug];
        const show = (quantity: number | undefined): string =>
            quantity === undefined ? EMPTY : `${formatQuantity(quantity)}${item?.unit ? ` ${item.unit}` : ""}`;
        const label = item?.label ?? slug;
        if (firstSave || previous.get(slug) !== next.get(slug)) {
            fields.push({ label, before: show(previous.get(slug)), after: show(next.get(slug)) });
        }
    }
    return fields;
}

/**
 * The title of a batch save tells the finish apart from a plain progress save: the same command writes both, so the journal row
 * is read for the actual finish date (`Tandai Selesai` sets it, `Batalkan Selesai` clears it).
 */
function titleOf(change: ResponsePurchaseTrackingChangeDTO): string {
    if (change.target === "PRODUCTION_BATCH" && change.operation === "SET" && change.before !== null) {
        const wasFinished = change.before["actual_finish_date"] != null;
        const isFinished = change.after["actual_finish_date"] != null;
        if (!wasFinished && isFinished) return "Batch ditandai selesai";
        if (wasFinished && !isFinished) return "Selesai batch dibatalkan";
    }
    return TITLES[change.target][change.operation];
}

/** Keep display fields separate. A note or shipment reference may itself contain an arrow or a colon. */
export function trackingChangeDetails(change: ResponsePurchaseTrackingChangeDTO, labels?: TrackingChangeLabels) {
    const before = change.before;
    const fields: ChangeField[] = [];
    for (const [field, next] of Object.entries(change.after)) {
        if (SUBJECT_KEYS.has(field) || field === "revision") continue;
        if (field === "items") {
            fields.push(...allocationFields(before?.items, next, before === null, labels));
            continue;
        }
        const label = (change.target === "PO_ETA" ? PO_ETA_FIELD_LABELS[field] : undefined) ?? FIELD_LABELS[field] ?? field;
        const previous = before?.[field];
        if (before === null ? next == null : JSON.stringify(previous) === JSON.stringify(next)) continue;
        fields.push({ label, before: formatValue(field, previous, labels), after: formatValue(field, next, labels) });
    }
    return { title: titleOf(change), subject: subjectOf(change, labels), fields };
}

/** PO Delivery keeps the existing single-line format, including initial values without a previous value. */
export function describeTrackingChange(change: ResponsePurchaseTrackingChangeDTO, labels?: TrackingChangeLabels): TrackingChangeDescription {
    const { title, subject, fields } = trackingChangeDetails(change, labels);
    const lines = fields.map(({ label, before, after }) => label + ": " + (change.before === null ? after : before + " → " + after));
    return { title, subject, lines };
}
