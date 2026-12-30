import { ChevronDown } from "lucide-react";
import { PurchaseOrderPaymentStatus, PurchaseOrderSource, PurchaseOrderStatus } from "@erp/shared/enums";
import type { ResponsePurchaseOrderDeletionAuditDTO } from "@erp/shared/purchase/po/po-deletion-audit.schema";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { formatCalendarDate, formatNumber } from "@/lib/utils";
import { PURCHASE_ORDER_SOURCE_LABELS, PURCHASE_ORDER_STATUS_LABELS } from "../po.labels";
import { PurchaseOrderPaymentStatusBadge } from "./po-payment-status-badge";

type AuditSnapshotValue = ResponsePurchaseOrderDeletionAuditDTO["snapshot"];
type Snapshot = Exclude<AuditSnapshotValue, undefined>;

const timestamp = new Intl.DateTimeFormat("id-ID", {
    day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit",
    fractionalSecondDigits: 3, timeZone: "Asia/Jakarta",
});

const labels: Record<string, string> = {
    po: "Dokumen PO", items: "Item PO", charges: "Biaya tambahan", payment_terms: "Termin pembayaran",
    changes: "Riwayat perubahan", approvals: "Riwayat persetujuan", corrections: "Koreksi", allocations: "Alokasi",
    category: "Kategori", supplier_name: "Supplier", slug: "Kode", po_number: "Nomor PO", po_number_sort: "Urutan nomor PO",
    po_date: "Tanggal PO", source: "Sumber", status: "Status", version: "Versi", po_version: "Versi PO",
    currency: "Mata uang", exchange_rate: "Kurs", exchange_rate_date: "Tanggal kurs", notes: "Catatan",
    expected_delivery_date: "Perkiraan pengiriman", total_amount: "Total", total_amount_idr: "Total (IDR)",
    subtotal_amount: "Subtotal", subtotal_amount_idr: "Subtotal (IDR)", supplier_payable_amount: "Tagihan supplier",
    supplier_payable_amount_idr: "Tagihan supplier (IDR)", payment_status: "Status pembayaran",
    no_additional_charges: "Tanpa biaya tambahan", vat_exempt: "Non-PPN", revision_no: "Nomor revisi",
    split_base_number: "Nomor asal pemisahan", split_suffix: "Akhiran nomor pemisahan",
    created_by: "Dibuat oleh", created_at: "Waktu dibuat", updated_by: "Diubah oleh", updated_at: "Waktu diubah",
    ordered_by: "Dipesan oleh", ordered_at: "Waktu dipesan", cancelled_by: "Dibatalkan oleh", cancelled_at: "Waktu pembatalan",
    rm_code_snapshot: "Kode item", rm_name_snapshot: "Nama item", rm_uom_snapshot: "Satuan",
    ordered_qty: "Jumlah pesanan", cancelled_qty: "Jumlah dibatalkan", manual_qty: "Jumlah manual", manual_reason: "Alasan manual",
    unit_price: "Harga satuan", unit_price_idr: "Harga satuan (IDR)", line_total: "Subtotal item", line_total_idr: "Subtotal item (IDR)",
    override_reason: "Alasan penyesuaian", item_unit_ratio_n: "Pembilang rasio satuan", item_unit_ratio_d: "Penyebut rasio satuan",
    amount: "Nominal", amount_idr: "Nominal (IDR)", label: "Nama biaya", charge_type: "Jenis biaya",
    percent_value: "Persentase", sort_order: "Urutan", treatment: "Perlakuan", billed_by: "Penagih",
    percent_of_total: "Persentase dari total", due_date: "Jatuh tempo", paid_at: "Waktu pembayaran", paid_by: "Dibayar oleh",
    planned_amount: "Rencana pembayaran", planned_amount_idr: "Rencana pembayaran (IDR)",
    paid_amount: "Dibayar", paid_amount_idr: "Dibayar (IDR)", type: "Jenis", reason: "Alasan", before: "Sebelum", after: "Sesudah",
    submission_no: "Nomor pengajuan", submitted_by: "Diajukan oleh", submitted_at: "Waktu pengajuan", decision: "Keputusan",
    decided_by: "Diputuskan oleh", decided_at: "Waktu keputusan", auto_published: "Diterbitkan otomatis",
};

function fieldLabel(key: string) {
    if (Object.hasOwn(labels, key)) return labels[key];
    return key.replaceAll("_", " ").replace(/^./, (letter) => letter.toUpperCase());
}

function SnapshotValue({ value, field }: { value: Snapshot; field?: string }) {
    if (value === null) return <span className="text-muted-foreground">—</span>;
    if (typeof value === "boolean") return value ? "Ya" : "Tidak";
    if (typeof value !== "object") {
        if (typeof value === "string" && field?.endsWith("_at") && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(value)) {
            const instant = new Date(value);
            if (!Number.isNaN(instant.getTime()) && instant.toISOString() === value) {
                return <time dateTime={value}>{timestamp.format(instant)} WIB</time>;
            }
        }
        // Only format known business days. Preserve unfamiliar values verbatim.
        if (field && ["po_date", "exchange_rate_date", "expected_delivery_date", "due_date"].includes(field)
            && typeof value === "string" && /^\d{4}-\d\d-\d\d(T00:00:00(\.000)?Z)?$/.test(value)) {
            const date = new Date(value);
            if (!Number.isNaN(date.getTime()) && date.toISOString().startsWith(value.slice(0, 10))) return formatCalendarDate(date);
        }
        return <span className="whitespace-pre-wrap">{String(value)}</span>;
    }
    if (!Object.keys(value).length) return <span className="text-muted-foreground">Tidak ada data</span>;
    if (Array.isArray(value)) {
        return (
            <ol className="divide-y">
                {value.map((entry, index) => (
                    <li key={index} className="py-3 first:pt-0 last:pb-0">
                        <p className="mb-2 text-xs font-semibold text-primary">{field ? fieldLabel(field) : "Catatan"} {index + 1}</p>
                        <SnapshotValue value={entry} />
                    </li>
                ))}
            </ol>
        );
    }
    return (
        <dl className="grid min-w-0 grid-cols-1 gap-x-5 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
            {Object.entries(value).map(([key, entry]) => {
                const wide = (typeof entry === "object" && entry !== null) || ((key === "notes" || key === "reason") && Boolean(entry));
                return (
                    <div key={key} className={wide ? "col-span-full" : "min-w-0"}>
                        <dt className="text-xs text-muted-foreground">{fieldLabel(key)}</dt>
                        <dd className="mt-0.5 font-medium">{field === "po" ? <DocumentField name={key} value={entry} /> : <SnapshotValue field={key} value={entry} />}</dd>
                    </div>
                );
            })}
        </dl>
    );
}

function DocumentField({ name, value }: { name: string; value: Snapshot }) {
    if (name === "status") {
        const status = PurchaseOrderStatus.find((key) => key === value);
        if (status) return PURCHASE_ORDER_STATUS_LABELS[status];
    }
    if (name === "source") {
        const source = PurchaseOrderSource.find((key) => key === value);
        if (source && source !== "MIXED") return PURCHASE_ORDER_SOURCE_LABELS[source];
    }
    if (name === "payment_status") {
        const payment = PurchaseOrderPaymentStatus.find((key) => key === value);
        if (payment) return <PurchaseOrderPaymentStatusBadge status={payment} plain />;
    }
    return <SnapshotValue field={name} value={value} />;
}

const primaryFields = ["po_date", "source", "status", "currency", "total_amount", "payment_status"];

function DocumentFields({ value }: { value: Snapshot }) {
    if (!value || typeof value !== "object" || Array.isArray(value) || Object.keys(value).length <= primaryFields.length) {
        return <SnapshotValue field="po" value={value} />;
    }
    const main = primaryFields.filter((key) => Object.hasOwn(value, key)).map((key) => [key, value[key]] as const);
    const rest = Object.entries(value).filter(([key]) => !primaryFields.includes(key));
    if (!main.length) return <SnapshotValue field="po" value={value} />;
    return (
        <>
            <SnapshotValue field="po" value={Object.fromEntries(main)} />
            <Collapsible className="mt-3 border-t">
                <CollapsibleTrigger asChild>
                    <Button variant="ghost" className="group mt-1 h-11 px-1 text-xs text-primary lg:h-9">
                        Rincian dokumen ({rest.length})<ChevronDown aria-hidden="true" className="group-aria-expanded:rotate-180" />
                    </Button>
                </CollapsibleTrigger>
                <CollapsibleContent className="pt-2"><SnapshotValue field="po" value={Object.fromEntries(rest)} /></CollapsibleContent>
            </Collapsible>
        </>
    );
}

export function AuditSnapshot({ snapshot }: { snapshot: AuditSnapshotValue }) {
    if (snapshot == null || (typeof snapshot === "object" && !Object.keys(snapshot).length)) {
        return <p className="rounded-md border bg-card p-4 text-sm text-muted-foreground">Isi draf tidak tercatat.</p>;
    }
    const entries = typeof snapshot === "object" && !Array.isArray(snapshot) ? Object.entries(snapshot) : [["po", snapshot] as const];
    const fields = entries.filter(([, value]) => value === null || typeof value !== "object");
    const order = ["po", "items", "charges", "payment_terms", "changes", "approvals"];
    const rank = (key: string) => order.includes(key) ? order.indexOf(key) : order.length;
    const sections = entries.filter(([, value]) => value !== null && typeof value === "object")
        .sort(([a], [b]) => rank(a) - rank(b));
    return (
        <div className="space-y-3 text-[13px] [overflow-wrap:anywhere]">
            {sections.map(([key, value]) => (
                <Collapsible key={key} defaultOpen={key === "po"} className="rounded-md border bg-card">
                    <h3>
                        <CollapsibleTrigger asChild>
                            <Button variant="ghost" className="group h-auto min-h-12 w-full justify-start gap-2 whitespace-normal px-4 text-left text-sm font-semibold">
                                {fieldLabel(key)}
                                {Array.isArray(value) && <span className="text-xs text-muted-foreground">({formatNumber(value.length)})</span>}
                                <ChevronDown aria-hidden="true" className="ml-auto shrink-0 text-primary group-aria-expanded:rotate-180" />
                            </Button>
                        </CollapsibleTrigger>
                    </h3>
                    <CollapsibleContent className="border-t p-4">
                        {key === "po" ? <DocumentFields value={value} /> : <SnapshotValue field={key} value={value} />}
                    </CollapsibleContent>
                </Collapsible>
            ))}
            {fields.length > 0 && (
                <div className="rounded-md border bg-card p-4">
                    <h3 className="mb-3 text-sm font-semibold">Informasi lain</h3>
                    <SnapshotValue value={Object.fromEntries(fields)} />
                </div>
            )}
        </div>
    );
}
