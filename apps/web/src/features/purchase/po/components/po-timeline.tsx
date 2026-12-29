import { format, parseISO } from "date-fns";
import { id } from "date-fns/locale";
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
    DRAFT_CREATED: "Draft dibuat",
    DRAFT_UPDATED: "Draft diubah",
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
    rows && rows.length > 0 ? rows.map((row) => `${row.category_name ? `${row.category_name}: ` : ""}${row.label} ${money(row.amount, currency)}`).join(", ") : "—";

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

export function PurchaseOrderTimeline({ timeline, legacySkipped = false, currency = "IDR", publishedWithoutApproval = false }: { timeline: ResponsePurchaseOrderDTO["timeline"]; legacySkipped?: boolean; currency?: ResponsePurchaseOrderDTO["currency"]; publishedWithoutApproval?: boolean }) {
    if ((timeline ?? []).length === 0) {
        return <p className="text-xs text-muted-foreground">{legacySkipped ? "Riwayat lama tidak ditampilkan." : "Belum ada riwayat perubahan."}</p>;
    }
    return (
        <>{legacySkipped && <p className="mb-2 text-xs text-muted-foreground">Sebagian riwayat lama tidak ditampilkan.</p>}<ol className="flex flex-col gap-3">
            {(timeline ?? []).map((entry, index) => (
                <li key={index} className="rounded-md border border-border p-3">
                    <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-bold uppercase">{titleOf(entry, publishedWithoutApproval)}</span>
                        <span className="text-xs text-muted-foreground">
                            {new Date(entry.created_at).toLocaleString("id-ID")}
                        </span>
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">
                        Oleh {entry.actor}
                        {entry.reason ? ` · ${entry.reason}` : ""}
                    </p>
                    {!DOCUMENT_EVENT_TYPES.has(entry.type) && entry.before.version !== undefined && entry.after.version !== undefined && (
                        <p className="mt-1 font-mono text-[11px] text-muted-foreground">
                            v{entry.before.version} → v{entry.after.version}
                        </p>
                    )}
                    {entry.type === "APPROVED" && entry.after.signed_document_name && (
                        <p className="mt-1 text-xs text-muted-foreground">{`Dokumen TTD: ${entry.after.signed_document_name}`}</p>
                    )}
                    {(entry.type === "PAYMENT_TERM_DOCUMENT_ADDED" || entry.type === "PAYMENT_TERM_DOCUMENT_REMOVED") && (
                        <p className="mt-1 text-xs text-muted-foreground">{`${TERM_DOCUMENT_TYPE_LABELS[entry.after.document_type]} — ${entry.after.title}`}</p>
                    )}
                    {entry.type === "AMENDED" && (
                        <div className="mt-1 flex flex-col gap-0.5 text-xs text-muted-foreground">
                            {formatEta(entry.before.expected_delivery_date) !== formatEta(entry.after.expected_delivery_date) && <p>Estimasi Tiba: {formatEta(entry.before.expected_delivery_date)} → {formatEta(entry.after.expected_delivery_date)}</p>}
                            {entry.before.po_date !== undefined && entry.after.po_date !== undefined && poDay(entry.before.po_date) !== poDay(entry.after.po_date) && <p>{`Tanggal PO: ${formatPoDay(entry.before.po_date)} → ${formatPoDay(entry.after.po_date)}`}</p>}
                            {entry.after.po_number !== undefined && entry.before.po_number !== entry.after.po_number && <p>{`Nomor PO: ${entry.before.po_number ?? "—"} → ${entry.after.po_number}`}</p>}
                            {entry.after.currency !== undefined && entry.before.currency !== entry.after.currency && <p>Mata uang: {entry.before.currency} → {entry.after.currency} (kurs {entry.before.exchange_rate === undefined ? "—" : formatExchangeRate(entry.before.exchange_rate)} → {entry.after.exchange_rate === undefined ? "—" : formatExchangeRate(entry.after.exchange_rate)})</p>}
                            {entry.after.exchange_rate !== undefined && entry.before.currency === entry.after.currency && entry.before.exchange_rate !== entry.after.exchange_rate && <p>{`Kurs: ${entry.before.exchange_rate === undefined ? "—" : formatExchangeRate(entry.before.exchange_rate)} → ${formatExchangeRate(entry.after.exchange_rate)}`}</p>}
                            {(entry.after.items ?? []).map((item) => {
                                const old = entry.before.items?.find((row) => row.item_slug === item.item_slug);
                                const qty = item.ordered_qty !== undefined ? ` · qty ${old?.ordered_qty?.toLocaleString("id-ID") ?? "—"} → ${item.ordered_qty.toLocaleString("id-ID")}` : "";
                                return <p key={item.item_slug}>{`${[item.sku, item.item_name].filter(Boolean).join(" · ") || "—"}${item.unit_name ? ` (${item.unit_name})` : ""}: ${old ? formatUnitPrice(old.unit_price, entry.before.currency ?? currency) : "—"} → ${formatUnitPrice(item.unit_price, entry.after.currency ?? currency)}${qty}`}</p>;
                            })}
                            {entry.after.charges && <p>{`Biaya: ${charges(entry.before.charges, entry.before.currency ?? currency)} → ${charges(entry.after.charges, entry.after.currency ?? currency)}`}</p>}
                            {entry.after.supplier_payable_amount !== undefined && entry.before.supplier_payable_amount !== entry.after.supplier_payable_amount && <p>{`Tagihan supplier: ${entry.before.supplier_payable_amount === undefined ? "—" : money(entry.before.supplier_payable_amount, entry.before.currency ?? currency)} → ${money(entry.after.supplier_payable_amount, entry.after.currency ?? currency)}`}</p>}
                            {entry.after.total_amount !== undefined && <p>{`Total: ${entry.before.total_amount === undefined ? "—" : money(entry.before.total_amount, entry.before.currency ?? currency)} → ${money(entry.after.total_amount, entry.after.currency ?? currency)}`}</p>}
                        </div>
                    )}
                </li>
            ))}
        </ol></>
    );
}
