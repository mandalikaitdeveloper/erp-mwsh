import { formatCurrencyAmount, formatIdr, formatUnitPrice } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { usePurchaseOrderProdevSources } from "../use.po";
import { isGeneralLine } from "../po-general-lines";
import { PurchaseOrderProdevNote } from "./po-prodev-note";
import { formatDeduction } from "../po-discount";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import type { PurchaseOrderChargeResponseDTO } from "@erp/shared/purchase/po/po.schema";

type PurchaseOrderLinesTableProps = {
    items: ResponsePurchaseOrderDTO["items"];
    currency: ResponsePurchaseOrderDTO["currency"];
    totals: {
        ordered_qty: number;
        net_received_qty: number;
        missing_qty: number;
        cancelled_qty: number;
        open_qty: number;
        total_amount: number;
        total_amount_idr: number;
        subtotal_amount: number;
        subtotal_amount_idr: number;
        supplier_payable_amount: number;
        supplier_payable_amount_idr: number;
    };
    charges?: PurchaseOrderChargeResponseDTO[];
    /** Rows carrying an active approver correction. */
    corrected?: { rmSlugs: string[]; chargeIndexes: number[] };
    /** Per-line extras keyed by item slug (manual-quantity reason). */
    itemExtras?: ResponsePurchaseOrderDTO["item_extras"];
    /** Terima action of a general line (IM25). Pass it only when the user may receive on this PO. */
    onReceiveGeneral?: (item: NonNullable<ResponsePurchaseOrderDTO["items"]>[number]) => void;
};

export function PurchaseOrderLinesTable({
    items,
    currency,
    totals, charges = [], corrected, itemExtras, onReceiveGeneral,
}: PurchaseOrderLinesTableProps) {
    // One lookup for all lines of the PO, by `items[].slug` (BR11).
    const prodevSources = usePurchaseOrderProdevSources([(items ?? []).map((item) => item.slug)]);
    const indexed = charges.map((charge, index) => ({ charge, index }));
    const supplierCharges = indexed.filter(({ charge }) => charge.billed_by !== "THIRD_PARTY");
    const thirdPartyCharges = indexed.filter(({ charge }) => charge.billed_by === "THIRD_PARTY");
    const chargeRow = (charge: PurchaseOrderChargeResponseDTO, chargeIndex: number) => {
        const thirdParty = charge.billed_by === "THIRD_PARTY";
        // The amount of a discount row is positive on the wire; the screen shows a deduction (po-discount BR2, N6).
        const discount = charge.treatment === "DISCOUNT";
        return <tr key={charge.slug} className="border-t border-border/60 bg-muted/10"><td colSpan={8} className={`px-3 py-2 text-right text-[10px] font-bold ${thirdParty ? "text-warning" : "text-muted-foreground"}`}><span className="mr-1 font-normal">{charge.category.name} ·</span>{charge.label}{charge.percent_value !== null ? ` (${charge.percent_value}%)` : ""}{thirdParty && <span className="ml-2 rounded-full border border-warning/25 bg-warning/10 px-2 py-0.5 text-[9px] font-black uppercase tracking-widest text-warning">Pihak ketiga</span>}{corrected?.chargeIndexes.includes(chargeIndex) && <span className="ml-2 rounded-full border border-warning/25 bg-warning/10 px-2 py-0.5 text-[9px] font-black uppercase tracking-widest text-warning">Dikoreksi</span>}</td><td className="px-3 py-2 text-right font-mono text-xs font-bold tabular-nums">{discount ? formatDeduction(charge.amount, currency) : formatCurrencyAmount(charge.amount, currency)}</td>{currency !== "IDR" && <td className="px-3 py-2 text-right font-mono text-xs font-bold tabular-nums">{discount ? formatDeduction(charge.amount_idr, "IDR") : formatIdr(charge.amount_idr)}</td>}<td /></tr>;
    };
    return (
        <div className="overflow-x-auto rounded-md border border-border">
            <table className="min-w-[980px] w-full table-fixed text-left text-sm">
                <caption className="sr-only">Rincian baris Pesanan Pembelian (PO)</caption>
                <colgroup>
                    <col className="w-[17%]" /><col className="w-[13%]" />
                    <col className="w-[6%]" /><col className="w-[7%]" /><col className="w-[7%]" />
                    <col className="w-[6%]" /><col className="w-[6%]" /><col className="w-[12%]" />
                    <col className="w-[12%]" />
                    {currency !== "IDR" && <col className="w-[12%]" />}
                    <col className="w-[8%]" />
                </colgroup>
                <thead className="bg-muted/50">
                    <tr className="border-b border-border text-[10px] uppercase tracking-wide text-muted-foreground">
                        <th className="px-3 py-2.5 font-semibold">Bahan Baku</th>
                        <th className="px-3 py-2.5 font-semibold">Estimasi Tiba</th>
                        <th className="px-3 py-2.5 text-right font-semibold">Pesan</th>
                        <th className="px-3 py-2.5 text-right font-semibold">Diterima</th>
                        <th className="px-3 py-2.5 text-right font-semibold">Qty Kurang</th>
                        <th className="px-3 py-2.5 text-right font-semibold">Dibatalkan</th>
                        <th className="px-3 py-2.5 text-right font-semibold">Open</th>
                        <th className="px-3 py-2.5 text-right font-semibold">Harga</th>
                        <th className="px-3 py-2.5 text-right font-semibold">Subtotal</th>
                        {currency !== "IDR" && (
                            <th className="px-3 py-2.5 text-right font-semibold">Subtotal IDR</th>
                        )}
                        <th className="px-3 py-2.5 text-right font-semibold">Manual</th>
                    </tr>
                </thead>
                <tbody>
                    {(items ?? []).map((item) => {
                        const missingQty = item.missing_qty;
                        const extraReason = itemExtras?.[item.slug]?.manual_reason;

                        return <tr key={item.slug} className="border-b border-border/60 last:border-b-0">
                            <td className="px-3 py-3 align-top">
                                <span className="text-sm font-bold text-foreground">{item.rm.name}</span>{corrected?.rmSlugs.includes(item.rm.slug) && <span className="ml-2 rounded-full border border-warning/25 bg-warning/10 px-2 py-0.5 text-[9px] font-black uppercase tracking-widest text-warning">Dikoreksi</span>}
                                <span className="block text-[10px] text-muted-foreground">{item.rm.code}{item.rm.uom && ` · ${item.rm.uom}`}</span>
                                <PurchaseOrderProdevNote projections={prodevSources.get(item.slug)} />
                                {isGeneralLine(item) && (
                                    <span className="mt-1 flex flex-wrap items-center gap-2">
                                        <span className="rounded-full border border-border bg-muted px-2 py-0.5 text-[9px] font-black uppercase tracking-widest text-muted-foreground">Tanpa QC</span>
                                        {onReceiveGeneral && item.open_qty > 0 && (
                                            <Button type="button" size="sm" variant="outline" className="h-6 px-2 text-[10px]" aria-label={`Terima ${item.rm.name}`} onClick={() => onReceiveGeneral(item)}>
                                                Terima
                                            </Button>
                                        )}
                                    </span>
                                )}
                            </td>
                            <td className="px-3 py-3 align-top text-xs text-muted-foreground">{item.estimated_arrival_date ? new Date(item.estimated_arrival_date).toLocaleDateString("id-ID") : "-"}</td>
                            <td className="px-3 py-3 text-right align-top font-mono text-xs tabular-nums">{item.ordered_qty}</td>
                            <td className="px-3 py-3 text-right align-top font-mono text-xs tabular-nums">{item.net_received_qty}</td>
                            <td className={`px-3 py-3 text-right align-top font-mono text-xs tabular-nums${missingQty > 0 ? " font-semibold text-warning" : " text-muted-foreground"}`}>{missingQty}</td>
                            <td className="px-3 py-3 text-right align-top font-mono text-xs tabular-nums">{item.cancelled_qty}</td>
                            <td className="px-3 py-3 text-right align-top font-mono text-xs font-semibold tabular-nums">{item.open_qty}</td>
                            <td className="px-3 py-3 text-right align-top font-mono text-xs tabular-nums">{formatUnitPrice(item.unit_price, currency)}</td>
                            <td className="px-3 py-3 text-right align-top font-mono text-xs tabular-nums">{formatCurrencyAmount(item.line_total, currency)}</td>
                            {currency !== "IDR" && (
                                <td className="px-3 py-3 text-right align-top font-mono text-xs tabular-nums">{formatIdr(item.line_total_idr)}</td>
                            )}
                            <td className="px-3 py-3 text-right align-top font-mono text-xs tabular-nums">
                                <span>{item.manual_qty}</span>
                                {extraReason ? (
                                    <span className="block text-[10px] text-muted-foreground">
                                        {`Alasan: ${extraReason}`}
                                    </span>
                                ) : item.manual_qty > 0 && item.manual_reason && (
                                    <span className="block text-[10px] text-muted-foreground">
                                        {item.manual_reason}
                                    </span>
                                )}
                            </td>
                        </tr>
                    })}
                </tbody>
                <tfoot>
                    <tr className="border-t border-border bg-muted/30">
                        <td colSpan={8} className="px-3 py-2.5 text-right text-[10px] font-black uppercase tracking-widest text-muted-foreground">Subtotal</td>
                        <td className="px-3 py-2.5 text-right font-mono text-xs font-bold tabular-nums">{formatCurrencyAmount(totals.subtotal_amount, currency)}</td>
                        {currency !== "IDR" && (
                            <td className="px-3 py-2.5 text-right font-mono text-xs font-bold tabular-nums">{formatIdr(totals.subtotal_amount_idr)}</td>
                        )}
                        <td className="px-3 py-2.5" />
                    </tr>
                    {supplierCharges.map(({ charge, index }) => chargeRow(charge, index))}
                    <tr className="border-t border-border bg-muted/30"><td colSpan={8} className="px-3 py-2.5 text-right text-[10px] font-black uppercase tracking-widest text-muted-foreground">Tagihan supplier</td><td className="px-3 py-2.5 text-right font-mono text-xs font-bold tabular-nums">{formatCurrencyAmount(totals.supplier_payable_amount, currency)}</td>{currency !== "IDR" && <td className="px-3 py-2.5 text-right font-mono text-xs font-bold tabular-nums">{formatIdr(totals.supplier_payable_amount_idr)}</td>}<td /></tr>
                    {thirdPartyCharges.map(({ charge, index }) => chargeRow(charge, index))}
                    <tr className="border-t-2 border-border bg-muted/40"><td colSpan={2} className="px-3 py-2.5 text-[10px] font-black uppercase tracking-widest text-muted-foreground">Total kas keluar</td><td className="px-3 py-2.5 text-right font-mono text-xs font-bold tabular-nums">{totals.ordered_qty}</td><td className="px-3 py-2.5 text-right font-mono text-xs font-bold tabular-nums">{totals.net_received_qty}</td><td className="px-3 py-2.5 text-right font-mono text-xs font-bold tabular-nums">{totals.missing_qty}</td><td className="px-3 py-2.5 text-right font-mono text-xs font-bold tabular-nums">{totals.cancelled_qty}</td><td className="px-3 py-2.5 text-right font-mono text-xs font-bold tabular-nums">{totals.open_qty}</td><td /><td className="px-3 py-2.5 text-right font-mono text-xs font-bold tabular-nums">{formatCurrencyAmount(totals.total_amount, currency)}</td>{currency !== "IDR" && <td className="px-3 py-2.5 text-right font-mono text-xs font-bold tabular-nums">{formatIdr(totals.total_amount_idr)}</td>}<td /></tr>
                </tfoot>
            </table>
        </div>
    );
}
