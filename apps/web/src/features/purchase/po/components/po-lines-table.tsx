import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";

type PurchaseOrderLinesTableProps = {
    items: ResponsePurchaseOrderDTO["items"];
    currency: ResponsePurchaseOrderDTO["currency"];
};

const formatAmount = (
    amount: number,
    currency: ResponsePurchaseOrderDTO["currency"],
): string =>
    currency === "IDR"
        ? `Rp${amount.toLocaleString("id-ID", { maximumFractionDigits: 0 })}`
        : `${currency} ${amount.toLocaleString("id-ID", { maximumFractionDigits: 2 })}`;

const formatIdr = (amount: number): string =>
    `Rp${amount.toLocaleString("id-ID", { maximumFractionDigits: 0 })}`;

export function PurchaseOrderLinesTable({
    items,
    currency,
}: PurchaseOrderLinesTableProps) {
    return (
        <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
                <thead>
                    <tr className="border-b border-border text-[10px] uppercase tracking-wide text-muted-foreground">
                        <th className="py-2 pr-2 font-semibold">RM</th>
                        <th className="py-2 pr-2 font-semibold">Order</th>
                        <th className="py-2 pr-2 font-semibold">Terima</th>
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
                    {(items ?? []).map((item) => (
                        <tr key={item.slug} className="border-b border-border/60">
                            <td className="py-2 pr-2">
                                <span className="text-xs font-medium">{item.rm.name}</span>
                                <span className="block text-[10px] text-muted-foreground">{item.rm.code}</span>
                            </td>
                            <td className="py-2 pr-2 font-mono text-xs">{item.ordered_qty}</td>
                            <td className="py-2 pr-2 font-mono text-xs">{item.net_received_qty}</td>
                            <td className="py-2 pr-2 font-mono text-xs">{item.cancelled_qty}</td>
                            <td className="py-2 pr-2 font-mono text-xs font-semibold">{item.open_qty}</td>
                            <td className="py-2 pr-2 font-mono text-xs">{formatAmount(item.unit_price, currency)}</td>
                            <td className="py-2 pr-2 font-mono text-xs">{formatAmount(item.line_total, currency)}</td>
                            {currency !== "IDR" && (
                                <td className="py-2 pr-2 font-mono text-xs">{formatIdr(item.line_total_idr)}</td>
                            )}
                            <td className="py-2 pr-2 font-mono text-xs">{item.manual_qty}</td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}
