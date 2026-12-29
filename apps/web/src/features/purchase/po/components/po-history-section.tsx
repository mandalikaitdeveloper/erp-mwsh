import { format, parseISO } from "date-fns";
import { id } from "date-fns/locale";
import type { ResponsePurchaseOrderHistoryRowDTO } from "@erp/shared/purchase/po/po-draft.schema";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { formatExchangeRate, formatWib } from "@/lib/utils";
import { formatCurrencyAmount, formatUnitPrice } from "@/lib/utils/currency";
import { RM_WORK_ORDER_PRIORITY_LABELS } from "../po.labels";
import { usePurchaseOrderHistory } from "../use.po";
import { PO_HISTORY_TYPE_LABELS } from "./po-timeline";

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
    return typeof term.due_date === "string" && DAY.test(term.due_date) ? `${percent} jatuh tempo ${dayText(term.due_date)}` : percent;
}

/** `item`, `charges`, and `payment_terms` come as JSON text: show readable text, never JSON. Null when the field has no such shape. */
function formatStructured(field: string, value: Value, currency: Currency): string | null {
    const parsed = readJson(value);
    if (field === "item" && isRecord(parsed)) return [parsed.sku, parsed.name].filter((part) => typeof part === "string" && part !== "").join(" · ") || "—";
    if ((field === "charges" || field === "payment_terms") && Array.isArray(parsed)) {
        return parsed.filter(isRecord).map((entry) => (field === "charges" ? chargeText(entry, currency) : termText(entry))).join(", ");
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

function changeText(change: Change, currency: Currency, lineLabels: Record<string, string> | undefined): string {
    const isLine = change.line_slug !== null;
    const label = (isLine ? LINE_FIELD_LABELS : HEADER_FIELD_LABELS)[change.field] ?? change.field;
    const prefix = isLine && lineLabels?.[change.line_slug!] ? `${lineLabels[change.line_slug!]} · ` : "";
    return `${prefix}${label}: ${formatValue(change.field, change.before, currency)} → ${formatValue(change.field, change.after, currency)}`;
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

function HistoryRow({ row, currency, lineLabels }: { row: ResponsePurchaseOrderHistoryRowDTO; currency: Currency; lineLabels: Record<string, string> | undefined }) {
    // A change with no value on either side is no change to show (also for an old row that stored empty values).
    const nonEmpty = row.changes.filter((change) => !(isEmptyValue(change.before) && isEmptyValue(change.after)));
    // A `supplier` change stays a plain value when it holds a slug (a draft saved before PU2 stores the slug as text).
    const isAction = (change: Change): boolean => ACTION_FIELDS.has(change.field) && (change.field !== "supplier" || isRecord(readJson(change.before)) || isRecord(readJson(change.after)));
    const shown = nonEmpty.filter((change) => !isAction(change));
    const actions = nonEmpty.filter(isAction).map((change) => actionText(change, row, lineLabels)).filter((text): text is string => text !== null);
    return (
        <li className="rounded-md border border-border p-3">
            <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold">{PO_HISTORY_TYPE_LABELS[row.type] ?? row.type}</span>
                <span className="text-xs text-muted-foreground">{formatWib(row.created_at)}</span>
            </div>
            <p className="mt-1 text-xs text-muted-foreground">Oleh {row.actor_name ?? row.actor}</p>
            {row.type === "DRAFT_GENERATED" && (row.approver_name || row.unit_label) && (
                <p className="mt-1 text-xs text-muted-foreground">
                    {[row.approver_name ? `Disetujui oleh ${row.approver_name}` : null, row.unit_label ? `Unit ${row.unit_label}` : null].filter(Boolean).join(" · ")}
                </p>
            )}
            {(actions.length > 0 || shown.length > 0) && (
                <div className="mt-1 flex flex-col gap-0.5 text-xs text-muted-foreground">
                    {actions.map((text, index) => <p key={`action-${index}`}>{text}</p>)}
                    {shown.map((change, index) => <p key={`${change.line_slug ?? "po"}-${change.field}-${index}`}>{changeText(change, currency, lineLabels)}</p>)}
                </div>
            )}
            {/* A supplier change holds a required note (BR21); the other types hold an optional reason. */}
            {row.reason ? <p className="mt-1 text-xs text-muted-foreground">{`${row.type === "SUPPLIER_CHANGED" ? "Catatan" : "Alasan"}: ${row.reason}`}</p> : null}
        </li>
    );
}

/**
 * The detail section "Riwayat": the change rows of the PO from the paged history read, newest first, 20 rows a page (BR13, BR20).
 * `lineLabels` maps a line slug to "SKU · name" so a line change names its line.
 */
export function PoHistorySection({ slug, currency, lineLabels }: { slug: string; currency: Currency; lineLabels?: Record<string, string> | undefined }) {
    const query = usePurchaseOrderHistory(slug);

    if (query.isLoading) {
        return (
            <div aria-label="Memuat riwayat" aria-busy="true" className="flex flex-col gap-2">
                <Skeleton className="h-12 w-full" />
                <Skeleton className="h-12 w-full" />
            </div>
        );
    }
    if (query.isError || !query.data) {
        return (
            <Alert variant="destructive">
                <AlertDescription className="flex items-center justify-between gap-3">
                    <span>Riwayat tidak dapat dimuat</span>
                    <Button type="button" variant="outline" size="sm" onClick={() => void query.refetch()}>Coba Lagi</Button>
                </AlertDescription>
            </Alert>
        );
    }
    const rows = query.data.pages.flatMap((page) => page.items);
    if (rows.length === 0) return <p className="py-4 text-center text-sm font-medium text-foreground">Belum ada riwayat</p>;
    return (
        <div className="flex flex-col gap-3">
            <ol className="flex flex-col gap-3">
                {rows.map((row) => <HistoryRow key={row.id} row={row} currency={currency} lineLabels={lineLabels} />)}
            </ol>
            {query.hasNextPage && (
                <Button type="button" variant="outline" size="sm" className="self-center" disabled={query.isFetchingNextPage} onClick={() => void query.fetchNextPage()}>
                    Muat lebih banyak
                </Button>
            )}
        </div>
    );
}
