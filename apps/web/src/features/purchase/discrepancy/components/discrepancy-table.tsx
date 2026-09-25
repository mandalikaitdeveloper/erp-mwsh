import type { ResponsePurchaseOrderDiscrepancyDTO } from "@erp/shared/purchase/discrepancy/discrepancy.schema";
import { Link } from "@tanstack/react-router";

type DiscrepancyTableItem = Omit<ResponsePurchaseOrderDiscrepancyDTO, "po_date" | "last_receipt_date"> & {
  po_date: Date | string;
  last_receipt_date: Date | string;
};

const money = new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 2 });
const qty = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 2 });

export function PurchaseOrderDiscrepancyTable({ items, isLoading, page, pageCount, onPageChange }: { items: DiscrepancyTableItem[]; isLoading: boolean; page: number; pageCount: number; onPageChange: (page: number) => void }) {
  if (isLoading) return <div className="rounded-lg border p-8 text-center text-sm text-muted-foreground">Memuat laporan...</div>;
  const pager = <div className="flex items-center justify-between gap-3 border-t bg-muted/20 px-3 py-2 text-xs text-muted-foreground"><span>Halaman {page} dari {pageCount}</span><div className="flex gap-2"><button type="button" className="rounded border px-2 py-1 disabled:cursor-not-allowed disabled:opacity-50" disabled={page <= 1} onClick={() => onPageChange(page - 1)}>Sebelumnya</button><button type="button" className="rounded border px-2 py-1 disabled:cursor-not-allowed disabled:opacity-50" disabled={page >= pageCount} onClick={() => onPageChange(page + 1)}>Berikutnya</button></div></div>;
  if (items.length === 0) return <div className="overflow-hidden rounded-lg border"><div className="p-8 text-center text-sm text-muted-foreground">Tidak ada selisih penerimaan.</div>{page > 1 || pageCount > 1 ? pager : null}</div>;
  return <div className="overflow-x-auto rounded-lg border"><table className="w-full text-sm"><thead className="bg-muted/50"><tr>{["PO", "Supplier", "RM", "Gudang", "Dipesan", "Diterima", "Selisih", "Nilai Selisih", "Penerimaan Terakhir"].map((label) => <th key={label} className="whitespace-nowrap px-3 py-3 text-left font-semibold">{label}</th>)}</tr></thead><tbody>{items.map((item) => <tr key={item.po_item_slug} className="border-t"><td className="px-3 py-3"><Link className="font-medium text-primary underline-offset-4 hover:underline" to="/purchase/po/$slug" params={{ slug: item.po_slug }}>{item.po_number}</Link><div className="text-xs text-muted-foreground">{new Date(item.po_date).toLocaleDateString("id-ID")}</div></td><td className="px-3 py-3">{item.supplier.name}<div className="text-xs text-muted-foreground">{item.category}</div></td><td className="px-3 py-3">{item.rm.name}<div className="text-xs text-muted-foreground">{item.rm.code ?? "-"}</div></td><td className="px-3 py-3">{item.destination_warehouse?.name ?? "-"}</td><td className="px-3 py-3 text-right">{qty.format(item.ordered_qty)} {item.rm.uom ?? ""}</td><td className="px-3 py-3 text-right">{qty.format(item.net_received_qty)}</td><td className="px-3 py-3 text-right font-semibold text-destructive">{qty.format(item.missing_qty)}</td><td className="px-3 py-3 text-right">{money.format(item.missing_value_idr)}</td><td className="whitespace-nowrap px-3 py-3">{new Date(item.last_receipt_date).toLocaleDateString("id-ID")}</td></tr>)}</tbody></table>{pager}</div>;
}
