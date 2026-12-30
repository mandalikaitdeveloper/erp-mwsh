import { BadgePercent, FilePlus, Package, Pencil, Tag } from "lucide-react";
import { ApiClientError } from "@/lib/api";
import { PoHistoryCard, type HistoryContext } from "./po-history-card";
import { fieldSummary, type HistoryActivity, type HistoryField } from "./po-history-list";
import { format, parseISO } from "date-fns";
import { id } from "date-fns/locale";
import type { ResponsePurchaseOrderHistoryRowDTO } from "@erp/shared/purchase/po/po-draft.schema";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { formatExchangeRate } from "@/lib/utils";
import { formatCurrencyAmount, formatUnitPrice } from "@/lib/utils/currency";
import { RM_WORK_ORDER_PRIORITY_LABELS } from "../po.labels";
import { usePurchaseOrderHistory } from "../use.po";
import { PO_HISTORY_TYPE_LABELS, splitTitle } from "./po-timeline";

type Currency = ResponsePurchaseOrderDTO["currency"];
type Change = ResponsePurchaseOrderHistoryRowDTO["changes"][number];
type Value = Change["before"];

// The closed field lists of data.md → History row shape. An unknown code shows as it is.
const HEADER_FIELD_LABELS: Record<string, string> = {
    supplier: "Supplier",
    po_date: "Tanggal PO",
    currency: "Mata Uang",
    exchange_rate: "Kurs",
    exchange_rate_date: "Tanggal Kurs",
    expected_delivery_date: "Estimasi Tiba",
    notes: "Catatan",
    no_additional_charges: "Tanpa Biaya Tambahan",
    vat_exempt: "Non-PPN",
    charges: "Biaya Tambahan",
    payment_terms: "Termin Pembayaran",
};
const LINE_FIELD_LABELS: Record<string, string> = {
    item: "Item",
    unit: "Satuan",
    ordered_qty: "Jumlah",
    unit_price: "Harga",
    manual_priority: "Priority",
    manual_reason: "Alasan Priority",
    override_reason: "Catatan Qty",
    notes: "Catatan Baris",
    expected_delivery_date: "Estimasi Tiba",
};

const DAY = /^\d{4}-\d{2}-\d{2}/;

const dayText = (value: string): string => format(parseISO(value.slice(0, 10)), "dd MMM yyyy", { locale: id });

/** The wire sends an array or an object as JSON text (api.md → History read). Text that is not JSON stays as it is. */
function readJson(value: Value): unknown {
    if (typeof value !== "string") return value;
    try {
        return JSON.parse(value);
    } catch {
        return value;
    }
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

/** A value with nothing to show: null, empty text, or an empty array (also as JSON text). */
function isEmptyValue(value: Value): boolean {
    if (value === null || value === "") return true;
    const parsed = readJson(value);
    return Array.isArray(parsed) && parsed.length === 0;
}

function chargeText(charge: Record<string, unknown>, currency: Currency): string {
    const label = String(charge.label ?? "");
    if (charge.charge_type === "PERCENT" && charge.percent_value != null) return `${label} ${Number(charge.percent_value).toLocaleString("id-ID", { maximumFractionDigits: 2 })}%`;
    return `${label} ${formatCurrencyAmount(Number(charge.amount), currency)}`;
}

function termText(term: Record<string, unknown>): string {
    const percent = `${Number(term.percent_of_total).toLocaleString("id-ID", { maximumFractionDigits: 2 })}%`;
    return typeof term.due_date === "string" && DAY.test(term.due_date) ? `${percent} · ${dayText(term.due_date)}` : percent;
}

/** `item`, `charges`, and `payment_terms` come as JSON text: show readable text, never JSON. Null when the field has no such shape. */
function formatStructured(field: string, value: Value, currency: Currency): string | null {
    const parsed = readJson(value);
    if (field === "item" && isRecord(parsed)) return [parsed.sku, parsed.name].filter((part) => typeof part === "string" && part !== "").join(" · ") || "—";
    if ((field === "charges" || field === "payment_terms") && Array.isArray(parsed)) {
        return parsed.filter(isRecord).map((entry) => (field === "charges" ? chargeText(entry, currency) : termText(entry))).join("\n");
    }
    return null;
}

function formatValue(field: string, value: Value, currency: Currency): string {
    if (isEmptyValue(value)) return "—";
    const structured = formatStructured(field, value, currency);
    if (structured !== null) return structured;
    if (typeof value === "boolean") return value ? "Ya" : "Tidak";
    if (field === "manual_priority" && (value === "PRIORITY" || value === "NON_PRIORITY")) return RM_WORK_ORDER_PRIORITY_LABELS[value];
    if (typeof value === "string" && field.endsWith("_date") && DAY.test(value)) return dayText(value);
    const amount = typeof value === "number" ? value : Number(value);
    if (Number.isNaN(amount)) return String(value);
    if (field === "unit_price") return formatUnitPrice(amount, currency);
    if (field === "exchange_rate") return formatExchangeRate(amount);
    return amount.toLocaleString("id-ID", { maximumFractionDigits: 4 });
}

function changeField(change: Change, currency: Currency, lineLabels: Record<string, string> | undefined, rowType: string): HistoryField {
    const { line_slug: slug, field } = change;
    const label = (slug === null ? HEADER_FIELD_LABELS : LINE_FIELD_LABELS)[field] ?? field;
    const item = slug ? lineLabels?.[slug] : undefined;
    const adjustment = rowType === "DRAFT_ADJUSTED" && slug !== null && field === "ordered_qty";
    return {
        label: adjustment ? item ?? slug : [item, label].filter(Boolean).join(" · "),
        before: formatValue(field, change.before, currency),
        after: formatValue(field, change.after, currency),
    };
}

// The draft-flexibility fields (api.md → History rows). They carry JSON text or a draft slug and show as one readable sentence each (BR15).
const ACTION_FIELDS = new Set(["supplier", "moved_lines", "moved_to", "moved_from", "merged_from", "split_to", "split_from", "origin_slug"]);

const textOf = (value: unknown): string | null => (typeof value === "string" && value !== "" ? value : null);
const recordsOf = (value: Value): Record<string, unknown>[] => {
    const parsed = readJson(value);
    return Array.isArray(parsed) ? parsed.filter(isRecord) : [];
};
/** The label of a draft entry of the wire: its `po_label`, else its slug. */
const draftLabel = (entry: Record<string, unknown>): string => textOf(entry.po_label) ?? textOf(entry.slug) ?? "—";

/** One sentence for each draft-flexibility change. Null when the change has no such field or nothing to show. */
function actionText(change: Change, row: ResponsePurchaseOrderHistoryRowDTO, lineLabels: Record<string, string> | undefined): string | null {
    const { field, line_slug: lineSlug } = change;
    if (field === "supplier" && lineSlug === null) {
        const name = (value: Value): string => { const parsed = readJson(value); return isRecord(parsed) ? textOf(parsed.name) ?? "—" : "—"; };
        return `Supplier: ${name(change.before)} → ${name(change.after)}`;
    }
    if (field === "moved_lines") return `Baris dipindah: ${recordsOf(change.after).map((line) => textOf(line.item_name) ?? textOf(line.line_slug) ?? "—").join(", ")}`;
    if (field === "moved_to" || field === "moved_from") return textOf(change.after) === null ? null : `Dipindah ${field === "moved_to" ? "ke" : "dari"} ${String(change.after)}`;
    if (field === "merged_from") return `Digabung dari: ${recordsOf(change.after).map(draftLabel).join(", ")}`;
    if (field === "split_to") return `Draft baru: ${recordsOf(change.after).map(draftLabel).join(", ")}`;
    if (field === "split_from") {
        const parsed = readJson(change.after);
        return isRecord(parsed) ? `Dipisah dari ${draftLabel(parsed)}` : null;
    }
    if (field === "origin_slug" && lineSlug !== null) {
        const origin = textOf(change.after);
        if (origin === null) return null;
        // The merge row names its source drafts: the slug of a line origin turns into the draft label.
        const merged = row.changes.filter((other) => other.field === "merged_from").flatMap((other) => recordsOf(other.after));
        const label = merged.find((entry) => entry.slug === origin);
        return `${lineLabels?.[lineSlug] ?? lineSlug} dari ${label === undefined ? origin : draftLabel(label)}`;
    }
    return null;
}

// transaction-control (ui.md → History type texts). These fields feed the title or one sentence below; they never show as a raw value.
const REVISION_KEYS = new Set(["revision_no", "revision_slug", "signed_document_slug", "signed_document_slug_b", "signed_document_name", "fields"]);
const PU3_SENTENCE_FIELDS = new Set(["type", "source", "work_orders"]);
const REVISION_TYPE_TEXT: Record<string, string> = { AMEND: "Revisi", SPLIT: "Split A/B", CANCEL_REMAINDER: "Cancel Sisa" };

const fieldAfter = (row: ResponsePurchaseOrderHistoryRowDTO, field: string): Value =>
    row.changes.find((change) => change.field === field && change.line_slug === null)?.after ?? null;
const poNumberOf = (value: Value): string | null => {
    const parsed = readJson(value);
    return isRecord(parsed) ? textOf(parsed.po_number) : null;
};

/** The title of a row: "Rev <n>" in front of an amend or a cancel only with `revision_no` (BR19); a split row names the other PO. */
function titleOf(row: ResponsePurchaseOrderHistoryRowDTO): string {
    const base = PO_HISTORY_TYPE_LABELS[row.type] ?? row.type;
    const revisionNo = fieldAfter(row, "revision_no");
    if ((row.type === "AMENDED" || row.type === "REMAINDER_CANCELLED") && revisionNo !== null && revisionNo !== "") return `Rev ${revisionNo} · ${base}`;
    if (row.type === "SPLIT_APPLIED") return splitTitle(row.type, poNumberOf(fieldAfter(row, "split_to"))) ?? base;
    if (row.type === "SPLIT_CREATED") return splitTitle(row.type, poNumberOf(fieldAfter(row, "split_from"))) ?? base;
    return base;
}

/** The sentences of the transaction-control types: the revision type, the WOs of a return, the source of an adjustment, the document of an approve. */
function revisionTexts(row: ResponsePurchaseOrderHistoryRowDTO): string[] {
    const texts: string[] = [];
    const type = textOf(fieldAfter(row, "type"));
    if (type !== null) texts.push(`Jenis: ${REVISION_TYPE_TEXT[type] ?? type}`);
    const orders = recordsOf(fieldAfter(row, "work_orders"));
    if (orders.length > 0) texts.push(orders.map((order) => `WO ${String(order.work_order_id)}: ${formatValue("quantity", order.quantity as Value, "IDR")}`).join(", "));
    if (textOf(fieldAfter(row, "source")) === "RECOMMENDATION_REVISION") texts.push("Sumber: Revisi Recommendation");
    if (row.type === "APPROVED" && textOf(fieldAfter(row, "signed_document_name")) !== null) texts.push(`Dokumen TTD: ${String(fieldAfter(row, "signed_document_name"))}`);
    return texts;
}

function toActivity(row: ResponsePurchaseOrderHistoryRowDTO, currency: Currency, lineLabels?: Record<string, string>): HistoryActivity {
    // A change with no value on either side is no change to show (also for an old row that stored empty values).
    // The PU3 keys of the title and sentences leave the generic list (`split_to` of a PU3 split row is an object, not the PU2 draft list).
    const isTransactionControlKey = (change: Change): boolean =>
        change.line_slug === null && (REVISION_KEYS.has(change.field) || PU3_SENTENCE_FIELDS.has(change.field)
            || (row.type === "SPLIT_APPLIED" && change.field === "split_to") || (row.type === "SPLIT_CREATED" && change.field === "split_from"));
    const nonEmpty = row.changes.filter((change) => !(isEmptyValue(change.before) && isEmptyValue(change.after)) && !isTransactionControlKey(change));
    // A `supplier` change stays a plain value when it holds a slug (a draft saved before PU2 stores the slug as text).
    const isAction = (change: Change): boolean => ACTION_FIELDS.has(change.field) && (change.field !== "supplier" || isRecord(readJson(change.before)) || isRecord(readJson(change.after)));
    const shown = nonEmpty.filter((change) => !isAction(change));
    const actions = [...revisionTexts(row), ...nonEmpty.filter(isAction).map((change) => actionText(change, row, lineLabels)).filter((text): text is string => text !== null)];
    const fields = shown.map((change) => changeField(change, currency, lineLabels, row.type));
    if (row.type === "DRAFT_GENERATED" && (row.approver_name || row.unit_label)) {
        actions.push([row.approver_name && `Disetujui oleh ${row.approver_name}`, row.unit_label && `Unit ${row.unit_label}`].filter(Boolean).join(" · "));
    }
    const activity: HistoryActivity = {
        id: row.id,
        title: titleOf(row),
        icon: row.type === "DRAFT_CREATED" || row.type === "DRAFT_GENERATED" ? FilePlus : Pencil,
        date: row.created_at,
        actor: row.actor_name ?? row.actor,
        fields,
        notes: actions,
        summary: fieldSummary(fields) || actions[0] || "",
        reason: row.reason,
        reasonLabel: row.type === "SUPPLIER_CHANGED" ? "Catatan" : "Alasan perubahan",
    };
    const change = shown[0];
    const field = fields[0];
    if (row.type !== "DRAFT_UPDATED" || fields.length !== 1 || !change || !field) return activity;
    if (change.field === "charges") {
        const before = field.before.split("\n");
        const after = field.after.split("\n");
        const added = after.filter((fee) => fee !== "—" && !before.includes(fee));
        const removed = before.filter((fee) => fee !== "—" && !after.includes(fee));
        const summary = added.length === 1 && !removed.length ? added[0] + " ditambahkan"
            : removed.length === 1 && !added.length ? removed[0] + " dihapus" : "Rincian biaya diperbarui";
        return { ...activity, title: "Biaya tambahan diubah", icon: BadgePercent, summary };
    }
    if (change.field === "unit_price" || change.field === "ordered_qty") {
        const price = change.field === "unit_price";
        const item = change.line_slug && lineLabels?.[change.line_slug];
        return { ...activity, title: price ? "Harga satuan diubah" : "Jumlah pesanan diubah", icon: price ? Tag : Package,
            summary: item || `${field.before} → ${field.after}` };
    }
    return activity;
}

type HistoryProps = HistoryContext & { slug: string; currency: Currency; lineLabels?: Record<string, string> | undefined };

export function PoHistorySection({ slug, currency, lineLabels, ...context }: HistoryProps) {
    const query = usePurchaseOrderHistory(slug);
    const unavailable = query.error instanceof ApiClientError && [401, 403, 404].includes(query.error.status);
    const failed = !query.isLoading && (!query.data || unavailable || (query.isError && !query.isFetchNextPageError));
    const pages = failed ? [] : query.data?.pages ?? [];
    const total = pages[0]?.total ?? 0;
    return (
        <PoHistoryCard {...context} total={total} loadedPages={pages.length} busy={query.isFetching}
            rows={(index, limit) => (pages[index]?.items ?? []).slice(0, limit).map((row) => toActivity(row, currency, lineLabels))}
            fetchMore={async () => !(await query.fetchNextPage({ cancelRefetch: false })).isError}>
            {query.isLoading ? (
                <div aria-label="Memuat riwayat" aria-busy="true" className="flex flex-col gap-2">
                    <Skeleton className="h-12 w-full" />
                    <Skeleton className="h-12 w-full" />
                </div>
            ) : failed ? (
                <Alert variant="destructive">
                    <AlertDescription className="flex items-center justify-between gap-3">
                        <span>Riwayat tidak dapat dimuat</span>
                        <Button type="button" variant="outline" size="sm" onClick={() => void query.refetch()}>Coba Lagi</Button>
                    </AlertDescription>
                </Alert>
            ) : total === 0 && <p>Belum ada riwayat</p>}
        </PoHistoryCard>
    );
}
