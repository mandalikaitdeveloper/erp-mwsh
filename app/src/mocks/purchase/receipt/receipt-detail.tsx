import { Building2, Calendar, Package, CheckCircle2, Trash2, Warehouse, Hash } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { RECEIPT_STATUS_CLS, RECEIPT_STATUS_LBL, fmtDate, type Receipt, type ReceiptStatus } from "../_types";

type Props = {
    receipt: Receipt | null;
    onClose: () => void;
    onConfirm: (id: number) => void;
    onDelete: (id: number) => void;
};

function StatusPill({ s }: { s: ReceiptStatus }) {
    return (
        <span className={cn(
            "inline-flex items-center rounded-full px-2.5 py-0.5 text-[9px] font-black uppercase tracking-widest border",
            RECEIPT_STATUS_CLS[s]
        )}>
            {RECEIPT_STATUS_LBL[s]}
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

export function ReceiptDetailDialog({ receipt, onClose, onConfirm, onDelete }: Props) {
    if (!receipt) return null;

    const canConfirm = receipt.status === "DRAFT";
    const canDelete = receipt.status === "DRAFT";
    const totalReceived = receipt.items.reduce((s, i) => s + i.received_qty, 0);
    const totalExpected = receipt.items.reduce((s, i) => s + i.expected_qty, 0);

    return (
        <Dialog open={!!receipt} onOpenChange={(v) => !v && onClose()}>
            <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto p-0 gap-0">
                {/* Header */}
                <DialogHeader className="px-6 py-5 border-b border-slate-100 bg-slate-50/50 shrink-0">
                    <div className="flex items-start justify-between gap-4">
                        <div>
                            <DialogTitle className="text-base font-black text-slate-800 font-mono tracking-tight">
                                {receipt.ref_no}
                            </DialogTitle>
                            <p className="text-[10px] text-slate-400 font-medium mt-0.5">
                                Dibuat {new Date(receipt.created_at).toLocaleDateString("id-ID", { day: "2-digit", month: "short", year: "numeric" })}
                                {receipt.po_ref && <span className="ml-2">· Ref PO: <span className="font-mono">{receipt.po_ref}</span></span>}
                            </p>
                        </div>
                        <StatusPill s={receipt.status} />
                    </div>
                </DialogHeader>

                <div className="px-6 py-5 space-y-5">
                    {/* Info tiles */}
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                        <InfoTile icon={<Building2 className="h-3.5 w-3.5 text-amber-500" />} label="Supplier">
                            {receipt.supplier}
                        </InfoTile>
                        <InfoTile icon={<Calendar className="h-3.5 w-3.5 text-blue-500" />} label="Tgl Penerimaan">
                            {fmtDate(receipt.received_date)}
                        </InfoTile>
                        <InfoTile icon={<Hash className="h-3.5 w-3.5 text-indigo-500" />} label="Qty Diterima">
                            <span className="text-xl font-black text-emerald-600">{totalReceived}</span>
                            <span className="text-[10px] text-slate-400 ml-1">/ {totalExpected} exp.</span>
                        </InfoTile>
                        <InfoTile icon={<Warehouse className="h-3.5 w-3.5 text-slate-400" />} label="Catatan">
                            <span className="text-xs text-slate-500 font-medium">
                                {receipt.notes || <span className="italic text-slate-300">Tidak ada catatan</span>}
                            </span>
                        </InfoTile>
                    </div>

                    {/* Items table */}
                    <div className="border border-slate-200 rounded-xl overflow-hidden">
                        <div className="flex items-center gap-3 px-4 py-3 bg-slate-50 border-b border-slate-100">
                            <div className="p-1.5 bg-indigo-50 rounded-lg">
                                <Package className="h-3.5 w-3.5 text-indigo-600" />
                            </div>
                            <span className="text-xs font-bold text-slate-800">Item Penerimaan</span>
                            <span className="ml-auto text-[10px] font-black text-slate-400 uppercase tracking-widest">
                                {receipt.items.length} item
                            </span>
                        </div>

                        {receipt.items.length === 0 ? (
                            <p className="text-sm text-slate-400 italic text-center py-8">Belum ada item.</p>
                        ) : (
                            <div className="overflow-x-auto">
                                <table className="w-full text-sm min-w-[560px]">
                                    <thead>
                                        <tr className="border-b border-slate-100 bg-white">
                                            <th className="py-2.5 pl-4 pr-3 text-left text-[10px] font-black uppercase tracking-widest text-slate-400">#</th>
                                            <th className="py-2.5 px-3 text-left text-[10px] font-black uppercase tracking-widest text-slate-400">Bahan Baku</th>
                                            <th className="py-2.5 px-3 text-right text-[10px] font-black uppercase tracking-widest text-slate-400">Exp. Qty</th>
                                            <th className="py-2.5 px-3 text-right text-[10px] font-black uppercase tracking-widest text-slate-400">Qty Terima</th>
                                            <th className="py-2.5 px-3 text-left text-[10px] font-black uppercase tracking-widest text-slate-400">Batch</th>
                                            <th className="py-2.5 pr-4 pl-3 text-left text-[10px] font-black uppercase tracking-widest text-slate-400">Keterangan</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-50">
                                        {receipt.items.map((item, idx) => {
                                            const over = item.received_qty > item.expected_qty;
                                            const partial = item.received_qty < item.expected_qty && item.received_qty > 0;
                                            return (
                                                <tr key={item.id} className="hover:bg-slate-50/50 transition-colors">
                                                    <td className="py-3 pl-4 pr-3 text-slate-400 text-xs font-bold">{idx + 1}</td>
                                                    <td className="py-3 px-3">
                                                        <div className="font-semibold text-slate-800">{item.rm_name}</div>
                                                        <div className="text-[10px] text-slate-400 uppercase">{item.rm_unit}</div>
                                                    </td>
                                                    <td className="py-3 px-3 text-right font-mono text-slate-500 text-xs">{item.expected_qty}</td>
                                                    <td className={cn("py-3 px-3 text-right font-mono font-black", over ? "text-amber-600" : partial ? "text-blue-600" : "text-emerald-600")}>
                                                        {item.received_qty}
                                                        {over && <div className="text-[9px] font-bold text-amber-500">Lebih</div>}
                                                        {partial && <div className="text-[9px] font-bold text-blue-500">Kurang</div>}
                                                    </td>
                                                    <td className="py-3 px-3 font-mono text-xs text-slate-500">{item.batch_no || "-"}</td>
                                                    <td className="py-3 pr-4 pl-3 text-xs text-slate-400 italic">{item.notes || "-"}</td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </div>
                </div>

                <DialogFooter className="px-6 py-4 border-t border-slate-100 bg-slate-50/30 flex-col sm:flex-row gap-2">
                    <div className="flex-1 flex gap-2">
                        {canDelete && (
                            <Button size="sm" variant="outline" className="text-red-500 border-red-200 hover:bg-red-50 rounded-lg" onClick={() => { onDelete(receipt.id); onClose(); }}>
                                <Trash2 className="h-3.5 w-3.5 mr-1.5" />Hapus
                            </Button>
                        )}
                    </div>
                    <div className="flex gap-2">
                        <Button size="sm" variant="outline" className="rounded-lg" onClick={onClose}>Tutup</Button>
                        {canConfirm && (
                            <Button size="sm" className="bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg" onClick={() => { onConfirm(receipt.id); onClose(); }}>
                                <CheckCircle2 className="h-3.5 w-3.5 mr-1.5" />Konfirmasi Penerimaan
                            </Button>
                        )}
                    </div>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
