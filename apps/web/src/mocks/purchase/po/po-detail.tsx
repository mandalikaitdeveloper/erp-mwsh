import { useNavigate } from "@tanstack/react-router";
import { Building2, Package, FileText, CheckCircle2, XCircle, ClipboardList, Truck } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { PO_STATUS_CLS, PO_STATUS_LBL, fmtDate, fmtCurrency, poTotal, type PO, type POStatus } from "../_types";

type Props = {
    po: PO | null;
    onClose: () => void;
    onConfirm: (id: number) => void;
    onCancel: (id: number) => void;
    onDelete: (id: number) => void;
};

function StatusPill({ s }: { s: POStatus }) {
    return (
        <span className={cn(
            "inline-flex items-center rounded-full px-2.5 py-0.5 text-[9px] font-black uppercase tracking-widest border",
            PO_STATUS_CLS[s]
        )}>
            {PO_STATUS_LBL[s]}
        </span>
    );
}

function InfoCard({ icon, label, accent, children }: { icon: React.ReactNode; label: string; accent: string; children: React.ReactNode }) {
    return (
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm space-y-3">
            <div className={cn("flex items-center gap-2 font-bold mb-1 border-b border-slate-100 pb-2 text-sm", accent)}>
                {icon} {label}
            </div>
            <div className="space-y-2.5">{children}</div>
        </div>
    );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
    return (
        <div>
            <div className="text-[10px] text-slate-400 font-black uppercase tracking-widest mb-0.5">{label}</div>
            <div className="font-bold text-slate-800 text-sm">{children}</div>
        </div>
    );
}

export function PODetailDialog({ po, onClose, onConfirm, onCancel, onDelete }: Props) {
    const navigate = useNavigate();

    if (!po) return null;

    function handleCreateReceipt() {
        if (!po) return;
        try {
            sessionStorage.setItem(
                "mock_create_receipt_from_po",
                JSON.stringify({ po_id: po.id, po_ref: po.ref_no, supplier: po.supplier }),
            );
        } catch { /* ignore */ }
        navigate({ to: "/purchase/receipt" });
        onClose();
    }

    const canConfirm = po.status === "DRAFT";
    const canCancel = po.status === "DRAFT" || po.status === "CONFIRMED";
    const canDelete = po.status === "DRAFT";
    const canReceipt = po.status === "CONFIRMED" || po.status === "PARTIAL";
    const total = poTotal(po.items);

    const totalReceived = po.items.reduce((s, i) => s + i.received_qty, 0);
    const totalOrdered = po.items.reduce((s, i) => s + i.qty, 0);

    return (
        <Dialog open={!!po} onOpenChange={(v) => !v && onClose()}>
            <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto p-0 gap-0">
                {/* Header */}
                <DialogHeader className="px-6 py-5 border-b border-slate-100 bg-slate-50/50 shrink-0">
                    <div className="flex items-start justify-between gap-4">
                        <div>
                            <DialogTitle className="text-base font-black text-slate-800 font-mono tracking-tight">
                                {po.ref_no}
                            </DialogTitle>
                            <p className="text-[10px] text-slate-400 font-medium mt-0.5">
                                Dibuat {new Date(po.created_at).toLocaleDateString("id-ID", { day: "2-digit", month: "short", year: "numeric" })}
                                {po.rfq_ref && <span className="ml-2">· Ref RFQ: <span className="font-mono">{po.rfq_ref}</span></span>}
                            </p>
                        </div>
                        <StatusPill s={po.status} />
                    </div>
                </DialogHeader>

                <div className="px-6 py-5 space-y-5">
                    {/* 3-column info cards */}
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                        <InfoCard icon={<FileText className="w-3.5 h-3.5" />} label="Informasi Dokumen" accent="text-primary">
                            <Field label="No. PO">{po.ref_no}</Field>
                            <Field label="Tanggal">{fmtDate(po.created_at)}</Field>
                            <Field label="Status"><StatusPill s={po.status} /></Field>
                        </InfoCard>

                        <InfoCard icon={<Building2 className="w-3.5 h-3.5" />} label="Informasi Supplier" accent="text-amber-600">
                            <Field label="Nama Supplier">{po.supplier}</Field>
                        </InfoCard>

                        <InfoCard icon={<Truck className="w-3.5 h-3.5" />} label="Informasi Pengiriman" accent="text-emerald-600">
                            <Field label="Target Tiba">{fmtDate(po.delivery_date)}</Field>
                            <Field label="Total Nilai">
                                <span className="font-mono font-black text-slate-900">{fmtCurrency(total)}</span>
                            </Field>
                        </InfoCard>
                    </div>

                    {/* Delivery progress (when not DRAFT/CANCELLED) */}
                    {(po.status === "CONFIRMED" || po.status === "PARTIAL" || po.status === "RECEIVED") && (
                        <div className="bg-white rounded-xl border border-primary/20 shadow-sm overflow-hidden">
                            <div className="bg-primary/5 px-5 py-3 border-b border-primary/10 flex items-center gap-2 font-bold text-primary text-sm">
                                <Truck className="w-4 h-4" /> Status Penerimaan
                            </div>
                            <div className="p-5">
                                <div className="grid grid-cols-3 gap-6">
                                    {[
                                        { label: "Total Dipesan", value: totalOrdered, color: "text-slate-800" },
                                        { label: "Sudah Diterima", value: totalReceived, color: "text-emerald-600" },
                                        { label: "Sisa", value: totalOrdered - totalReceived, color: totalOrdered - totalReceived > 0 ? "text-orange-600" : "text-slate-400 line-through" },
                                    ].map((s) => (
                                        <div key={s.label} className="relative pl-5 border-l-2 border-slate-200">
                                            <div className="absolute -left-[7px] top-0 w-3 h-3 rounded-full bg-slate-300 border-2 border-white shadow-sm" />
                                            <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">{s.label}</div>
                                            <div className={cn("font-black text-lg", s.color)}>{s.value} <span className="text-xs font-bold text-slate-400">item</span></div>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        </div>
                    )}

                    {/* Items table */}
                    <div className="border border-slate-200 rounded-xl overflow-hidden">
                        <div className="flex items-center gap-3 px-4 py-3 bg-slate-50 border-b border-slate-100">
                            <div className="p-1.5 bg-indigo-50 rounded-lg">
                                <Package className="h-3.5 w-3.5 text-indigo-600" />
                            </div>
                            <span className="text-xs font-bold text-slate-800">Rincian Material</span>
                            <span className="ml-auto text-[10px] font-black text-slate-400 uppercase tracking-widest">
                                {po.items.length} item
                            </span>
                            {total > 0 && (
                                <span className="text-sm font-black text-slate-900 font-mono">{fmtCurrency(total)}</span>
                            )}
                        </div>

                        {po.items.length === 0 ? (
                            <p className="text-sm text-slate-400 italic text-center py-8">Belum ada item.</p>
                        ) : (
                            <div className="overflow-x-auto">
                                <table className="w-full text-sm min-w-[600px]">
                                    <thead>
                                        <tr className="border-b border-slate-100 bg-white">
                                            <th className="py-2.5 pl-4 pr-3 text-left text-[10px] font-black uppercase tracking-widest text-slate-400">#</th>
                                            <th className="py-2.5 px-3 text-left text-[10px] font-black uppercase tracking-widest text-slate-400">Bahan Baku</th>
                                            <th className="py-2.5 px-3 text-right text-[10px] font-black uppercase tracking-widest text-slate-400">Qty PO</th>
                                            <th className="py-2.5 px-3 text-right text-[10px] font-black uppercase tracking-widest text-slate-400">Diterima</th>
                                            <th className="py-2.5 px-3 text-right text-[10px] font-black uppercase tracking-widest text-slate-400">Harga/Unit</th>
                                            <th className="py-2.5 pr-4 pl-3 text-right text-[10px] font-black uppercase tracking-widest text-slate-400">Subtotal</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-50">
                                        {po.items.map((item, idx) => {
                                            const subtotal = item.qty * item.unit_price;
                                            const remaining = item.qty - item.received_qty;
                                            return (
                                                <tr key={item.id} className="hover:bg-slate-50/50 transition-colors">
                                                    <td className="py-3 pl-4 pr-3 text-slate-400 text-xs font-bold">{idx + 1}</td>
                                                    <td className="py-3 px-3">
                                                        <div className="font-semibold text-slate-800">{item.rm_name}</div>
                                                        <div className="text-[10px] text-slate-400 uppercase">{item.uom}</div>
                                                    </td>
                                                    <td className="py-3 px-3 text-right">
                                                        <span className="font-black text-slate-800 font-mono">{item.qty.toLocaleString("id-ID")}</span>
                                                    </td>
                                                    <td className="py-3 px-3 text-right">
                                                        <span className={cn("font-bold font-mono", item.received_qty > 0 ? "text-emerald-600" : "text-slate-300")}>
                                                            {item.received_qty.toLocaleString("id-ID")}
                                                        </span>
                                                        {remaining > 0 && (
                                                            <div className="text-[10px] text-orange-500 font-bold">sisa {remaining}</div>
                                                        )}
                                                    </td>
                                                    <td className="py-3 px-3 text-right font-mono text-slate-600 text-xs">
                                                        {fmtCurrency(item.unit_price)}
                                                    </td>
                                                    <td className="py-3 pr-4 pl-3 text-right font-mono font-black text-slate-800">
                                                        {fmtCurrency(subtotal)}
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                    <tfoot>
                                        <tr className="border-t border-slate-200 bg-slate-50">
                                            <td colSpan={5} className="py-3 pl-4 pr-3 text-right text-[10px] font-black uppercase tracking-widest text-slate-500">Total Nilai</td>
                                            <td className="py-3 pr-4 pl-3 text-right font-black text-emerald-600 font-mono">{fmtCurrency(total)}</td>
                                        </tr>
                                    </tfoot>
                                </table>
                            </div>
                        )}
                    </div>

                    {/* Notes */}
                    {po.notes && (
                        <div className="p-4 bg-amber-50/60 rounded-xl border border-amber-100 flex items-start gap-3">
                            <FileText className="w-4 h-4 text-amber-500 mt-0.5 shrink-0" />
                            <div>
                                <div className="text-[10px] font-black text-amber-600 uppercase tracking-widest mb-1">Catatan Internal</div>
                                <div className="text-sm text-slate-700 italic">{po.notes}</div>
                            </div>
                        </div>
                    )}
                </div>

                <DialogFooter className="px-6 py-4 border-t border-slate-100 bg-slate-50/30 flex-col sm:flex-row gap-2">
                    <div className="flex-1 flex gap-2">
                        {canDelete && (
                            <Button size="sm" variant="outline" className="text-red-500 border-red-200 hover:bg-red-50 rounded-lg" onClick={() => { onDelete(po.id); onClose(); }}>
                                Hapus
                            </Button>
                        )}
                    </div>
                    <div className="flex gap-2">
                        <Button size="sm" variant="outline" className="rounded-lg" onClick={onClose}>Tutup</Button>
                        {canCancel && (
                            <Button size="sm" variant="outline" className="text-orange-600 border-orange-200 hover:bg-orange-50 rounded-lg" onClick={() => { onCancel(po.id); onClose(); }}>
                                <XCircle className="h-3.5 w-3.5 mr-1.5" />Batalkan
                            </Button>
                        )}
                        {canConfirm && (
                            <Button size="sm" className="bg-blue-600 hover:bg-blue-700 text-white rounded-lg" onClick={() => { onConfirm(po.id); onClose(); }}>
                                <CheckCircle2 className="h-3.5 w-3.5 mr-1.5" />Konfirmasi PO
                            </Button>
                        )}
                        {canReceipt && (
                            <Button size="sm" className="bg-primary text-primary-foreground rounded-lg" onClick={handleCreateReceipt}>
                                <ClipboardList className="h-3.5 w-3.5 mr-1.5" />
                                Catat Penerimaan
                            </Button>
                        )}
                    </div>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
