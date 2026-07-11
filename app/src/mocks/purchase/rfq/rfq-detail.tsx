import { useNavigate } from "@tanstack/react-router";
import { Building2, Calendar, Package, FileText, Send, CheckCircle2, XCircle, ShoppingCart, Hash } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { RFQ_STATUS_CLS, RFQ_STATUS_LBL, fmtDate, type RFQ, type RFQStatus } from "../_types";

type Props = {
    rfq: RFQ | null;
    onClose: () => void;
    onSend: (id: number) => void;
    onQuote: (id: number) => void;
    onCancel: (id: number) => void;
    onDelete: (id: number) => void;
};

function StatusPill({ s }: { s: RFQStatus }) {
    return (
        <span className={cn(
            "inline-flex items-center rounded-full px-2.5 py-0.5 text-[9px] font-black uppercase tracking-widest border",
            RFQ_STATUS_CLS[s]
        )}>
            {RFQ_STATUS_LBL[s]}
        </span>
    );
}

function InfoTile({ icon, label, children }: { icon: React.ReactNode; label: string; children: React.ReactNode }) {
    return (
        <div className="border border-slate-200 rounded-xl p-3.5 bg-white">
            <div className="flex items-center gap-1.5 mb-2">
                {icon}
                <span className="text-[9px] font-black uppercase tracking-widest text-slate-400">{label}</span>
            </div>
            <div className="font-bold text-slate-800 text-sm leading-snug">{children}</div>
        </div>
    );
}

export function RFQDetailDialog({ rfq, onClose, onSend, onQuote, onCancel, onDelete }: Props) {
    const navigate = useNavigate();

    if (!rfq) return null;

    function handleCreatePO() {
        if (!rfq) return;
        try {
            sessionStorage.setItem(
                "mock_create_po_from_rfq",
                JSON.stringify({ rfq_id: rfq.id, rfq_ref: rfq.ref_no, supplier: rfq.supplier }),
            );
        } catch { /* ignore */ }
        navigate({ to: "/purchase/po" });
        onClose();
    }

    const canSend = rfq.status === "DRAFT";
    const canQuote = rfq.status === "SENT";
    const canCancel = rfq.status === "DRAFT" || rfq.status === "SENT";
    const canDelete = rfq.status === "DRAFT";
    const canCreatePO = rfq.status === "QUOTED";

    const totalItems = rfq.items.length;

    return (
        <Dialog open={!!rfq} onOpenChange={(v) => !v && onClose()}>
            <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto p-0 gap-0">
                {/* Header */}
                <DialogHeader className="px-6 py-5 border-b border-slate-100 bg-slate-50/50 shrink-0">
                    <div className="flex items-start justify-between gap-4">
                        <div>
                            <DialogTitle className="text-base font-black text-slate-800 font-mono tracking-tight">
                                {rfq.ref_no}
                            </DialogTitle>
                            <p className="text-[10px] text-slate-400 font-medium mt-0.5">
                                Dibuat {new Date(rfq.created_at).toLocaleDateString("id-ID", { day: "2-digit", month: "short", year: "numeric" })}
                            </p>
                        </div>
                        <StatusPill s={rfq.status} />
                    </div>
                </DialogHeader>

                <div className="px-6 py-5 space-y-5">
                    {/* Info tiles */}
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                        <InfoTile icon={<Building2 className="h-3.5 w-3.5 text-primary" />} label="Supplier">
                            {rfq.supplier}
                        </InfoTile>
                        <InfoTile icon={<Calendar className="h-3.5 w-3.5 text-blue-500" />} label="Batas Penawaran">
                            {fmtDate(rfq.due_date)}
                        </InfoTile>
                        <InfoTile icon={<Hash className="h-3.5 w-3.5 text-indigo-500" />} label="Total Item">
                            <span className="text-xl font-black text-slate-900">{totalItems}</span>
                            <span className="text-[10px] text-slate-400 font-medium ml-1">item</span>
                        </InfoTile>
                        <InfoTile icon={<FileText className="h-3.5 w-3.5 text-slate-400" />} label="Catatan">
                            <span className="text-xs text-slate-500 font-medium leading-relaxed">
                                {rfq.notes || <span className="italic text-slate-300">Tidak ada catatan</span>}
                            </span>
                        </InfoTile>
                    </div>

                    {/* Items table */}
                    <div className="border border-slate-200 rounded-xl overflow-hidden">
                        <div className="flex items-center gap-3 px-4 py-3 bg-slate-50 border-b border-slate-100">
                            <div className="p-1.5 bg-indigo-50 rounded-lg">
                                <Package className="h-3.5 w-3.5 text-indigo-600" />
                            </div>
                            <span className="text-xs font-bold text-slate-800">Item Permintaan</span>
                            <span className="ml-auto text-[10px] font-black text-slate-400 uppercase tracking-widest">
                                {totalItems} item
                            </span>
                        </div>

                        {rfq.items.length === 0 ? (
                            <p className="text-sm text-slate-400 italic text-center py-8">Belum ada item.</p>
                        ) : (
                            <div className="overflow-x-auto">
                                <table className="w-full text-sm min-w-[500px]">
                                    <thead>
                                        <tr className="border-b border-slate-100 bg-white">
                                            <th className="py-2.5 pl-4 pr-3 text-left text-[10px] font-black uppercase tracking-widest text-slate-400">#</th>
                                            <th className="py-2.5 px-3 text-left text-[10px] font-black uppercase tracking-widest text-slate-400">Bahan Baku</th>
                                            <th className="py-2.5 px-3 text-right text-[10px] font-black uppercase tracking-widest text-slate-400">Qty</th>
                                            <th className="py-2.5 pr-4 pl-3 text-left text-[10px] font-black uppercase tracking-widest text-slate-400">Catatan</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-50">
                                        {rfq.items.map((item, idx) => (
                                            <tr key={item.id} className="hover:bg-slate-50/50 transition-colors">
                                                <td className="py-3 pl-4 pr-3 text-slate-400 text-xs font-bold">{idx + 1}</td>
                                                <td className="py-3 px-3">
                                                    <div className="font-semibold text-slate-800">{item.rm_name}</div>
                                                </td>
                                                <td className="py-3 px-3 text-right">
                                                    <span className="font-black text-slate-800 font-mono">
                                                        {item.qty.toLocaleString("id-ID")}
                                                    </span>
                                                    <span className="text-[10px] text-slate-400 ml-1 uppercase">{item.uom}</span>
                                                </td>
                                                <td className="py-3 pr-4 pl-3 text-xs text-slate-400 italic">
                                                    {item.notes || "-"}
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </div>
                </div>

                <DialogFooter className="px-6 py-4 border-t border-slate-100 bg-slate-50/30 flex-col sm:flex-row gap-2">
                    <div className="flex-1 flex gap-2">
                        {canDelete && (
                            <Button size="sm" variant="outline" className="text-red-500 border-red-200 hover:bg-red-50 rounded-lg" onClick={() => { onDelete(rfq.id); onClose(); }}>
                                Hapus
                            </Button>
                        )}
                    </div>
                    <div className="flex gap-2">
                        <Button size="sm" variant="outline" className="rounded-lg" onClick={onClose}>Tutup</Button>
                        {canCancel && (
                            <Button size="sm" variant="outline" className="text-orange-600 border-orange-200 hover:bg-orange-50 rounded-lg" onClick={() => { onCancel(rfq.id); onClose(); }}>
                                <XCircle className="h-3.5 w-3.5 mr-1.5" />Batalkan
                            </Button>
                        )}
                        {canSend && (
                            <Button size="sm" className="bg-blue-600 hover:bg-blue-700 text-white rounded-lg" onClick={() => { onSend(rfq.id); onClose(); }}>
                                <Send className="h-3.5 w-3.5 mr-1.5" />Kirim RFQ
                            </Button>
                        )}
                        {canQuote && (
                            <Button size="sm" className="bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg" onClick={() => { onQuote(rfq.id); onClose(); }}>
                                <CheckCircle2 className="h-3.5 w-3.5 mr-1.5" />Tandai Quoted
                            </Button>
                        )}
                        {canCreatePO && (
                            <Button size="sm" className="bg-primary text-primary-foreground rounded-lg" onClick={handleCreatePO}>
                                <ShoppingCart className="h-3.5 w-3.5 mr-1.5" />
                                Buat PO
                            </Button>
                        )}
                    </div>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
