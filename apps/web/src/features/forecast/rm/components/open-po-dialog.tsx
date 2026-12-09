import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { PackageSearch } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { formatForecastPeriod, formatQty } from "@/features/forecast/components/period-label";
import { forecastRmQueries } from "../rm.queries";

const TAKE = 25;
export type OpenPoTarget = { item_id: string; sku: string; name: string; month: number; year: number };
const formatDate = (value: Date | null): string => value === null ? "-" : value.toLocaleDateString("id-ID", { day: "2-digit", month: "short", year: "numeric" });

export function OpenPoDialog({ target, onOpenChange }: { target: OpenPoTarget | null; onOpenChange: (open: boolean) => void }) {
    const [page, setPage] = useState(1);
    useEffect(() => setPage(1), [target?.item_id, target?.month, target?.year]);
    const query = useQuery({ ...forecastRmQueries.openPo(target?.item_id ?? "", { month: target?.month ?? 1, year: target?.year ?? 2000, page, take: TAKE }), enabled: target !== null });
    if (!target) return null;
    const total = query.data?.total ?? 0;
    const lastPage = Math.max(1, Math.ceil(total / TAKE));
    return <Dialog open onOpenChange={onOpenChange}><DialogContent className="max-w-3xl"><DialogHeader className="flex flex-row items-center gap-3"><div className="rounded-md bg-primary/10 p-2.5"><PackageSearch className="size-5 text-primary" /></div><div><DialogTitle>Open PO — {target.name}</DialogTitle><DialogDescription>SKU {target.sku} · Periode {formatForecastPeriod(target.month, target.year)} · {total} PO</DialogDescription></div></DialogHeader>
        {query.isLoading ? <p className="py-8 text-center text-sm text-muted-foreground">Memuat…</p> : query.isError ? <p className="py-8 text-center text-sm text-destructive">Gagal memuat Open PO.</p> : total === 0 ? <p className="py-8 text-center text-sm text-muted-foreground">Tidak ada Open PO pada periode ini.</p> : <div className="overflow-x-auto"><table className="w-full text-xs"><thead className="text-[9px] uppercase text-muted-foreground"><tr className="border-b border-border"><th className="p-2 text-left">No. PO</th><th className="p-2 text-left">Supplier</th><th className="p-2 text-left">Tgl PO</th><th className="p-2 text-left">ETA</th><th className="p-2 text-left">Status</th><th className="p-2 text-right">Ordered</th><th className="p-2 text-right">Diterima</th><th className="p-2 text-right">Open</th><th className="p-2 text-left">UOM</th></tr></thead><tbody>{(query.data?.items ?? []).map((line) => <tr key={line.po_slug} className="border-b border-border/60"><td className="p-2 font-semibold">{line.po_number ?? "-"}</td><td className="p-2">{line.supplier_name}</td><td className="p-2 tabular-nums">{formatDate(line.po_date)}</td><td className="p-2 tabular-nums">{formatDate(line.expected_delivery_date)}</td><td className="p-2">{line.po_status}</td><td className="p-2 text-right tabular-nums">{formatQty(line.ordered_qty)}</td><td className="p-2 text-right tabular-nums">{formatQty(line.received_qty)}</td><td className="p-2 text-right font-bold tabular-nums text-primary">{formatQty(line.open_qty)}</td><td className="p-2">{line.uom ?? "-"}</td></tr>)}</tbody></table></div>}
        {lastPage > 1 && <div className="flex items-center justify-end gap-2"><span className="text-[10px] font-semibold text-muted-foreground">Halaman {page} / {lastPage}</span><Button type="button" size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage((current) => Math.max(1, current - 1))}>Sebelumnya</Button><Button type="button" size="sm" variant="outline" disabled={page >= lastPage} onClick={() => setPage((current) => Math.min(lastPage, current + 1))}>Berikutnya</Button></div>}</DialogContent></Dialog>;
}
