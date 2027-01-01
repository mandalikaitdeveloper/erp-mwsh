import type { ReactNode } from "react";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { cn, CURRENCY_SYMBOL, formatCurrencyAmount, formatIdr, formatQuantity } from "@/lib/utils";
import { PURCHASE_ORDER_PRIORITY_SUMMARY_LABELS, PURCHASE_ORDER_SOURCE_LABELS } from "../po.labels";
import { poCreatedAt, poDetailDate } from "../po-detail-date";
import { poProcessDeadline, poProcessDeadlineText } from "../po-process-deadline";
import { PoProcessDeadlineValue } from "./po-process-deadline";
import { PurchaseOrderPaymentStatusBadge } from "./po-payment-status-badge";

function Fact({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
    return <div className={cn("min-w-0", className)}>
        <dt className="text-xs text-muted-foreground xl:text-[13px]">{label}</dt>
        <dd className="mt-1 font-semibold [overflow-wrap:anywhere]">{children}</dd>
    </div>;
}

export function PurchaseOrderDetailSummary({ po, more, draftPreview }: { po: ResponsePurchaseOrderDTO; more: boolean; draftPreview?: { total: string; date: string } }) {
    const date = (value: Date | string) => new Date(value).toLocaleDateString("id-ID", { timeZone: "UTC" });
    const deadline = poProcessDeadline(po, new Date());
    return (
        <section id="po-facts" aria-label="Fakta utama" className="pb-4 text-sm md:pb-5">
            <div className="flex flex-wrap items-start justify-between gap-3 md:gap-x-6 xl:gap-x-10">
                <dl role="group" aria-label="Dokumen" className="flex min-w-0 flex-1 flex-wrap gap-3 md:flex-none md:gap-x-6 xl:gap-x-10">
                    <Fact label="Supplier">
                        {po.supplier.name}
                        <span className="block text-xs font-normal text-muted-foreground xl:ml-2 xl:inline">{po.supplier.code}</span>
                    </Fact>
                    <Fact label="Tanggal PO" className={more ? undefined : "hidden md:block"}>{poDetailDate(draftPreview?.date ?? po.po_date)}</Fact>
                    <Fact label="Tanggal Dibuat" className={more ? undefined : "hidden md:block"}>{poCreatedAt(po.created_at)}</Fact>
                    {deadline && (
                        // A deadline that is near or past stays visible on mobile without the toggle.
                        <Fact label={poProcessDeadlineText(deadline).label} className={more || deadline.tone !== "normal" ? undefined : "hidden md:block"}>
                            <PoProcessDeadlineValue result={deadline} />
                        </Fact>
                    )}
                </dl>
                <div role="group" aria-label="Sumber dan versi" className={more ? "contents" : "hidden md:contents"}>
                    <dl className="flex flex-wrap gap-3 md:gap-x-6 xl:gap-x-10">
                        <Fact label="Sumber">{PURCHASE_ORDER_SOURCE_LABELS[po.source]}</Fact>
                        {po.priority_summary && <Fact label="Prioritas">{PURCHASE_ORDER_PRIORITY_SUMMARY_LABELS[po.priority_summary]}</Fact>}
                        <Fact label="Pembayaran" className={more ? undefined : "hidden xl:block"}>
                            <PurchaseOrderPaymentStatusBadge status={po.payment_status} plain />
                        </Fact>
                    </dl>
                </div>
                <dl role="group" aria-label="Angka utama" className="ml-auto min-w-0 text-right tabular-nums">
                    <dt className="text-xs text-muted-foreground xl:text-[13px]">Total PO</dt>
                    <dd className="text-lg font-semibold tracking-tight [overflow-wrap:anywhere] md:text-2xl">{draftPreview?.total ?? formatCurrencyAmount(po.total_amount, po.currency)}</dd>
                    {!draftPreview && po.currency !== "IDR" && <>
                        <dt className="sr-only">Total IDR</dt>
                        <dd className="text-xs font-semibold">{formatIdr(po.total_amount_idr)}</dd>
                        <dd className="text-xs text-muted-foreground">{po.rate_locked
                            ? `Kurs dikunci${po.exchange_rate_date ? ` · ${date(po.exchange_rate_date)}` : ""}`
                            : "Kurs kesepakatan · dikunci saat approve"}</dd>
                    </>}
                </dl>
            </div>
            <dl hidden={!more} className="mt-3 grid grid-cols-2 gap-3 border-t pt-3 text-xs md:grid-cols-5">
                <Fact label="Open Qty">{formatQuantity(po.open_qty)}</Fact>
                <Fact label="Currency">{CURRENCY_SYMBOL[po.currency]}</Fact>
                <Fact label="Kurs ke IDR">{po.currency === "IDR" ? "1" : `Rp${formatQuantity(Number(po.exchange_rate))}`}</Fact>
                <Fact label="Tanggal Kurs">{po.exchange_rate_date ? date(po.exchange_rate_date) : "-"}</Fact>
                <Fact label="Versi Data">{po.version}</Fact>
            </dl>
        </section>
    );
}
