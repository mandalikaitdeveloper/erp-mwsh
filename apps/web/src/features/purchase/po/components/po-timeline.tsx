import { format, parseISO } from "date-fns";
import { id } from "date-fns/locale";
import { FileCheck, FileText, Pencil } from "lucide-react";
import { PoHistoryCard, type HistoryContext } from "./po-history-card";
import { fieldSummary, type HistoryActivity, type HistoryField } from "./po-history-list";
import { PO_HISTORY_PAGE_SIZE } from "../po.queries";
import { formatExchangeRate } from "@/lib/utils";
import { formatCurrencyAmount, formatUnitPrice } from "@/lib/utils/currency";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { TERM_DOCUMENT_TYPE_LABELS } from "../term-document-files";

const TIMELINE_LABELS: Record<string, string> = {
    SUBMITTED: "Draf Diajukan",
    APPROVED: "Disetujui",
    CORRECTION_REQUESTED: "Koreksi Diminta",
    AMENDED: "PO Diubah",
    REMAINDER_CANCELLED: "Sisa PO Dibatalkan",
    PAYMENT_TERMS_AMENDED: "Termin Pembayaran Diubah",
    PAYMENT_TERM_PAID: "Termin Dibayar",
    PAYMENT_TERM_UNPAID: "Pembayaran Termin Dibatalkan",
    PAYMENT_RECORDED: "Pembayaran Dicatat",
    PAYMENT_CANCELLED: "Pembayaran Dibatalkan",
    PAYMENT_TERM_DOCUMENT_ADDED: "Dokumen Termin Ditambahkan",
    PAYMENT_TERM_DOCUMENT_REMOVED: "Dokumen Termin Dihapus",
    // transaction-control (ui.md → History type texts): the types that an Ordered PO can hold.
    REVISION_REQUESTED: "Revisi diajukan",
    REVISION_RETURNED: "Revisi dikembalikan",
    REVISION_WITHDRAWN: "Revisi ditarik",
    SPLIT_APPLIED: "PO dipisah",
    SPLIT_CREATED: "Dibuat dari split",
};

/** "PO dipisah ke <nomor PO B>" and "Dibuat dari split <nomor PO A>"; the base text when the number is unknown. Other types: null. */
export function splitTitle(type: string, poNumber: string | null): string | null {
    if (type === "SPLIT_APPLIED") return poNumber ? `PO dipisah ke ${poNumber}` : TIMELINE_LABELS.SPLIT_APPLIED ?? null;
    if (type === "SPLIT_CREATED") return poNumber ? `Dibuat dari split ${poNumber}` : TIMELINE_LABELS.SPLIT_CREATED ?? null;
    return null;
}

/**
 * The type texts of the history read (draft-po-management ui.md → PO detail): the timeline texts, the draft types, and
 * "Diajukan" for the submit row. The timeline keeps "Draf Diajukan" for its own rows.
 */
export const PO_HISTORY_TYPE_LABELS: Record<string, string> = {
    ...TIMELINE_LABELS,
    SUBMITTED: "Diajukan",
    ORDERED: "PO Diterbitkan",
    DRAFT_CREATED: "Draf dibuat",
    DRAFT_UPDATED: "Draf diubah",
    DRAFT_GENERATED: "Dibuat otomatis dari Rekomendasi",
    // draft-flexibility (BR15): the detail timeline leaves these types out, so only the history read meets them.
    SUPPLIER_CHANGED: "Supplier diganti",
    DRAFT_MERGED: "Draft digabung",
    DRAFT_SPLIT: "Draft dipisah",
    CORRECTION_REQUESTED: "Koreksi diminta",
    // transaction-control: draft rows, so only the history read meets them (the timeline leaves them out).
    WORK_ORDERS_RETURNED: "WO dikembalikan ke PPIC",
    DRAFT_ADJUSTED: "Disesuaikan oleh revisi Rekomendasi",
};

// Document events do not bump the PO version (spec D9), so before and after versions are equal and not shown.
const DOCUMENT_EVENT_TYPES = new Set<string>(["PAYMENT_TERM_DOCUMENT_ADDED", "PAYMENT_TERM_DOCUMENT_REMOVED"]);

type Currency = ResponsePurchaseOrderDTO["currency"];
const money = (amount: number, currency: Currency): string => formatCurrencyAmount(amount, currency);
const charges = (rows: ReadonlyArray<{ label: string; amount: number; category_name?: string }> | undefined, currency: Currency): string =>
    rows && rows.length > 0 ? rows.map((row) => `${row.category_name ? `${row.category_name}: ` : ""}${row.label} ${money(row.amount, currency)}`).join("\n") : "—";

const formatEta = (value: Date | string | null): string =>
    value === null ? "Belum ditentukan" : new Date(value).toLocaleDateString("id-ID", { dateStyle: "medium" });

const PUBLISHED_WITHOUT_APPROVAL_LABEL = "Terbit tanpa approval";

// The calendar day of a PO date (YYYY-MM-DD), read by its UTC parts like the stored DATE (BR2).
const poDay = (value: Date | string): string => (typeof value === "string" ? value.slice(0, 10) : value.toISOString().slice(0, 10));
const formatPoDay = (value: Date | string): string => format(parseISO(poDay(value)), "dd MMM yyyy", { locale: id });

type TimelineEntry = NonNullable<ResponsePurchaseOrderDTO["timeline"]>[number];

/** The number of the other PO of a split row: PO B on `SPLIT_APPLIED`, PO A on `SPLIT_CREATED`. Null for every other type. */
const splitNumberOf = (entry: TimelineEntry): string | null =>
    entry.type === "SPLIT_APPLIED" ? entry.after.split_to.po_number : entry.type === "SPLIT_CREATED" ? entry.after.split_from.po_number : null;

/** BB25 (ui.md:179): the applied revision of an AMENDED or REMAINDER_CANCELLED row; absent on an immediate change. */
const revisionNoOf = (entry: TimelineEntry): number | null =>
    (entry.type === "AMENDED" || entry.type === "REMAINDER_CANCELLED") && typeof entry.after.revision_no === "number" ? entry.after.revision_no : null;

const titleOf = (entry: TimelineEntry, publishedWithoutApproval: boolean): string => {
    const base = publishedWithoutApproval && entry.type === "APPROVED" ? PUBLISHED_WITHOUT_APPROVAL_LABEL : splitTitle(entry.type, splitNumberOf(entry)) ?? TIMELINE_LABELS[entry.type] ?? entry.type;
    const revisionNo = revisionNoOf(entry);
    return revisionNo === null ? base : `Rev ${revisionNo} · ${base}`;
};

function amendmentFields(entry: TimelineEntry, currency: Currency): HistoryField[] {
    if (entry.type !== "AMENDED") return [];
    const { before, after } = entry;
    const from = before.currency ?? currency;
    const to = after.currency ?? currency;
    const fields: HistoryField[] = [];
    function add(label: string, before: string, after: string) {
        fields.push({ label, before, after });
    }

    const eta = formatEta(before.expected_delivery_date);
    const nextEta = formatEta(after.expected_delivery_date);
    if (eta !== nextEta) add("Estimasi Tiba", eta, nextEta);
    if (before.po_date !== undefined && after.po_date !== undefined && poDay(before.po_date) !== poDay(after.po_date)) {
        add("Tanggal PO", formatPoDay(before.po_date), formatPoDay(after.po_date));
    }
    if (after.po_number !== undefined && before.po_number !== after.po_number) add("Nomor PO", before.po_number ?? "—", after.po_number);
    const switched = after.currency !== undefined && before.currency !== after.currency;
    if (switched) add("Mata uang", before.currency ?? "—", to);
    if ((switched || before.exchange_rate !== after.exchange_rate) && (after.exchange_rate !== undefined || (switched && before.exchange_rate !== undefined))) {
        add("Kurs", before.exchange_rate === undefined ? "—" : formatExchangeRate(before.exchange_rate),
            after.exchange_rate === undefined ? "—" : formatExchangeRate(after.exchange_rate));
    }
    const previous = new Map(before.items?.map((item) => [item.item_slug, item]));
    for (const item of after.items ?? []) {
        const old = previous.get(item.item_slug);
        const name = [item.sku, item.item_name].filter(Boolean).join(" · ") || "—";
        const label = item.unit_name ? `${name} (${item.unit_name})` : name;
        add(label, old ? formatUnitPrice(old.unit_price, from) : "—", formatUnitPrice(item.unit_price, to));
        if (item.ordered_qty !== undefined) {
            add(`Jumlah · ${label}`, old?.ordered_qty?.toLocaleString("id-ID") ?? "—", item.ordered_qty.toLocaleString("id-ID"));
        }
    }
    if (after.charges) add("Biaya", charges(before.charges, from), charges(after.charges, to));
    if (after.supplier_payable_amount !== undefined && before.supplier_payable_amount !== after.supplier_payable_amount) {
        add("Tagihan supplier", before.supplier_payable_amount === undefined ? "—" : money(before.supplier_payable_amount, from), money(after.supplier_payable_amount, to));
    }
    if (after.total_amount !== undefined) add("Total", before.total_amount === undefined ? "—" : money(before.total_amount, from), money(after.total_amount, to));
    return fields;
}

function toActivity(entry: TimelineEntry, index: number, currency: Currency, publishedWithoutApproval: boolean): HistoryActivity {
    const fields = amendmentFields(entry, currency);
    const notes: string[] = [];
    if (!DOCUMENT_EVENT_TYPES.has(entry.type) && entry.before.version !== undefined && entry.after.version !== undefined) {
        notes.push(`v${entry.before.version} → v${entry.after.version}`);
    }
    if (entry.type === "APPROVED" && entry.after.signed_document_name) {
        notes.unshift(`Dokumen TTD: ${entry.after.signed_document_name}`);
    }
    if (entry.type === "PAYMENT_TERM_DOCUMENT_ADDED" || entry.type === "PAYMENT_TERM_DOCUMENT_REMOVED") {
        notes.push(`${TERM_DOCUMENT_TYPE_LABELS[entry.after.document_type]} — ${entry.after.title}`);
    }
    return {
        id: `${entry.created_at}-${index}`,
        icon: entry.type === "APPROVED" ? FileCheck : fields.length ? Pencil : FileText,
        title: titleOf(entry, publishedWithoutApproval),
        date: entry.created_at,
        actor: entry.actor,
        summary: fieldSummary(fields) || notes[0] || "",
        fields,
        notes,
        reason: entry.reason,
    };
}

type TimelineProps = HistoryContext & {
    timeline: ResponsePurchaseOrderDTO["timeline"];
    legacySkipped?: boolean;
    currency?: Currency;
    publishedWithoutApproval?: boolean;
};

export function PurchaseOrderTimeline({ timeline, legacySkipped, currency = "IDR", publishedWithoutApproval = false, ...context }: TimelineProps) {
    // The detail read returns oldest first. Leave the query cache intact.
    const entries = (timeline ?? []).slice().reverse();
    function rows(index: number, limit: number) {
        const start = index * PO_HISTORY_PAGE_SIZE;
        return entries.slice(start, start + limit).map((entry, i) => toActivity(entry, start + i, currency, publishedWithoutApproval));
    }
    return (
        <PoHistoryCard {...context} total={entries.length} rows={rows}>
            {entries.length === 0
                ? <p>{legacySkipped ? "Riwayat lama tidak ditampilkan." : "Belum ada riwayat perubahan."}</p>
                : legacySkipped && <p>Sebagian riwayat lama tidak ditampilkan.</p>}
        </PoHistoryCard>
    );
}
