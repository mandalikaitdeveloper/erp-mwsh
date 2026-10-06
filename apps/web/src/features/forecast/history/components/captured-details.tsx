import type { ForecastHistoryStoredRowDTO } from "@erp/shared/forecast/history/history.schema";
import type { ForecastHistoryContextDTO } from "@erp/shared/forecast/history/history-meta.schema";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { formatQty } from "../../components/period-label";

export function CapturedDetails({ row, context, onClose }: { row: ForecastHistoryStoredRowDTO | null; context: ForecastHistoryContextDTO; onClose: () => void }) {
    if (!row || context.state !== "COMPLETE") return null;
    const { provenance } = row;
    return <Dialog open onOpenChange={(open) => !open && onClose()}><DialogContent className="max-w-2xl"><DialogHeader>
        <DialogTitle>Rincian pada finalisasi</DialogTitle>
        <DialogDescription>{row.name ?? row.entity_key} · Dicapture {new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "short" }).format(context.finalized_at)}. Angka ini merupakan arsip periode.</DialogDescription>
    </DialogHeader>
        <div className="max-h-[65vh] overflow-auto space-y-4">
            <div className="rounded-md border border-border p-3"><p className="text-xs font-bold">Work Order saat capture</p><p className="text-sm">{provenance.work_order ? `${provenance.work_order.status}: ${formatQty(provenance.work_order.quantity)} · ${provenance.work_order.hidden ? "Tersembunyi" : "Terlihat"}` : "Tidak ada Work Order tersimpan"}</p></div>
            <div><p className="mb-2 text-xs font-bold">Open PO saat capture</p>{provenance.po_details === undefined ? <p className="text-sm text-muted-foreground">Rincian tidak tersedia.</p> : provenance.po_details.length === 0 ? <p className="text-sm text-muted-foreground">Tidak ada Open PO.</p> : <div className="space-y-2">{provenance.po_details.map((po, index) => <div key={index} className="rounded-md border border-border p-3"><p className="text-sm font-bold">{po.po_number ?? "Tanpa nomor"} · {po.supplier_name}</p><p className="text-xs text-muted-foreground">{po.po_status} · Tgl PO {po.po_date.toLocaleDateString("id-ID")} · ETA {po.expected_delivery_date?.toLocaleDateString("id-ID") ?? "—"}</p><p className="text-xs">Ordered: {formatQty(po.ordered_qty)} · Diterima: {formatQty(po.received_qty)} · Open: {formatQty(po.open_qty)} {po.uom ?? ""}</p></div>)}</div>}</div>
        </div>
    </DialogContent></Dialog>;
}
