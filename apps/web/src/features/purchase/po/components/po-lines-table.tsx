import { formatCurrencyAmount, formatIdr } from "@/lib/utils";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";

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
    };
};

export function PurchaseOrderLinesTable({
    items,
    currency,
    totals,
}: PurchaseOrderLinesTableProps) {
    return (
        <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
                <thead>
                    <tr className="border-b border-border text-[10px] uppercase tracking-wide text-muted-foreground">
                        <th className="py-2 pr-2 font-semibold">RM</th>
                        <th className="py-2 pr-2 font-semibold">Estimasi Tiba</th>
                        <th className="py-2 pr-2 font-semibold">Order</th>
                        <th className="py-2 pr-2 font-semibold">Terima</th>
                        <th className="py-2 pr-2 font-semibold">Missing</th>
                        <th className="py-2 pr-2 font-semibold">Batal</th>
                        <th className="py-2 pr-2 font-semibold">Open</th>
                        <th className="py-2 pr-2 font-semibold">Harga</th>
                        <th className="py-2 pr-2 font-semibold">Subtotal</th>
                        {currency !== "IDR" && (
                            <th className="py-2 pr-2 font-semibold">Subtotal IDR</th>
                        )}
                        <th className="py-2 pr-2 font-semibold">Manual</th>
                    </tr>
                </thead>
                <tbody>
                    {(items ?? []).map((item) => {
                        const missingQty = item.missing_qty;

                        return <tr key={item.slug} className="border-b border-border/60">
                            <td className="py-2 pr-2">
                                <span className="text-xs font-medium">{item.rm.name}</span>
                                <span className="block text-[10px] text-muted-foreground">{item.rm.code}</span>
                            </td>
                            <td className="py-2 pr-2 font-mono text-xs">{item.estimated_arrival_date ? new Date(item.estimated_arrival_date).toLocaleDateString("id-ID") : "-"}</td>
                            <td className="py-2 pr-2 font-mono text-xs">{item.ordered_qty}</td>
                            <td className="py-2 pr-2 font-mono text-xs">{item.net_received_qty}</td>
                            <td className={`py-2 pr-2 font-mono text-xs${missingQty > 0 ? " font-semibold text-warning" : " text-muted-foreground"}`}>{missingQty}</td>
                            <td className="py-2 pr-2 font-mono text-xs">{item.cancelled_qty}</td>
                            <td className="py-2 pr-2 font-mono text-xs font-semibold">{item.open_qty}</td>
                            <td className="py-2 pr-2 font-mono text-xs">{formatCurrencyAmount(item.unit_price, currency)}</td>
                            <td className="py-2 pr-2 font-mono text-xs">{formatCurrencyAmount(item.line_total, currency)}</td>
                            {currency !== "IDR" && (
                                <td className="py-2 pr-2 font-mono text-xs">{formatIdr(item.line_total_idr)}</td>
                            )}
                            <td className="py-2 pr-2 font-mono text-xs">{item.manual_qty}</td>
                        </tr>
                    })}
                </tbody>
                <tfoot>
                    <tr className="border-t-2 border-border bg-muted/40">
                        <td className="py-2 pr-2 text-[10px] font-black uppercase tracking-widest text-muted-foreground">
                            Total
                        </td>
                        <td className="py-2 pr-2" />
                        <td className="py-2 pr-2 font-mono text-xs font-bold">{totals.ordered_qty}</td>
                        <td className="py-2 pr-2 font-mono text-xs font-bold">{totals.net_received_qty}</td>
                        <td className={`py-2 pr-2 font-mono text-xs font-bold${totals.missing_qty > 0 ? " text-warning" : " text-muted-foreground"}`}>{totals.missing_qty}</td>
                        <td className="py-2 pr-2 font-mono text-xs font-bold">{totals.cancelled_qty}</td>
                        <td className="py-2 pr-2 font-mono text-xs font-bold">{totals.open_qty}</td>
                        <td className="py-2 pr-2" />
                        <td className="py-2 pr-2 font-mono text-xs font-bold">{formatCurrencyAmount(totals.total_amount, currency)}</td>
                        {currency !== "IDR" && (
                            <td className="py-2 pr-2 font-mono text-xs font-bold">{formatIdr(totals.total_amount_idr)}</td>
                        )}
                        <td className="py-2 pr-2" />
                    </tr>
                </tfoot>
            </table>
        </div>
    );
}
