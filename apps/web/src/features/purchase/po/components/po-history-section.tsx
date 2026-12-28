import { format, parseISO } from "date-fns";
import { id } from "date-fns/locale";
import type { ResponsePurchaseOrderHistoryRowDTO } from "@erp/shared/purchase/po/po-draft.schema";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { formatExchangeRate, formatWib } from "@/lib/utils";
import { formatUnitPrice } from "@/lib/utils/currency";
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

function formatValue(field: string, value: Value, currency: Currency): string {
    if (value === null || value === "") return "—";
    if (typeof value === "boolean") return value ? "Ya" : "Tidak";
    if (field === "manual_priority" && (value === "PRIORITY" || value === "NON_PRIORITY")) return RM_WORK_ORDER_PRIORITY_LABELS[value];
    if (typeof value === "string" && field.endsWith("_date") && DAY.test(value)) return format(parseISO(value.slice(0, 10)), "dd MMM yyyy", { locale: id });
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

function HistoryRow({ row, currency, lineLabels }: { row: ResponsePurchaseOrderHistoryRowDTO; currency: Currency; lineLabels: Record<string, string> | undefined }) {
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
            {row.changes.length > 0 && (
                <div className="mt-1 flex flex-col gap-0.5 text-xs text-muted-foreground">
                    {row.changes.map((change, index) => <p key={`${change.line_slug ?? "po"}-${change.field}-${index}`}>{changeText(change, currency, lineLabels)}</p>)}
                </div>
            )}
            {row.reason ? <p className="mt-1 text-xs text-muted-foreground">{`Alasan: ${row.reason}`}</p> : null}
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
