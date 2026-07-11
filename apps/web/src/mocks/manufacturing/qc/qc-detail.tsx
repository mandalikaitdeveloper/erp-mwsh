import { CheckCircle2, XCircle, MinusCircle, FlaskConical, Package, Calendar, Hash, User, FileText } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { QC_STATUS_CLS, QC_STATUS_LBL, fmtDate, fmtQty, type QCRecord, type QCStatus } from "../_types";

type Props = {
    qc: QCRecord | null;
    onClose: () => void;
    onPass: (id: number) => void;
    onFail: (id: number) => void;
    onPartial: (id: number) => void;
    onDelete: (id: number) => void;
};

function StatusPill({ s }: { s: QCStatus }) {
    return (
        <span className={cn("inline-flex items-center rounded-full px-2.5 py-0.5 text-[9px] font-black uppercase tracking-widest border", QC_STATUS_CLS[s])}>
            {QC_STATUS_LBL[s]}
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

export function QCDetailDialog({ qc, onClose, onPass, onFail, onPartial, onDelete }: Props) {
    if (!qc) return null;

    const canJudge = qc.status === "PENDING";
    const canDelete = qc.status === "PENDING";
    const passPct = qc.qty_check > 0 ? (qc.qty_pass / qc.qty_check) * 100 : 0;

    return (
        <Dialog open={!!qc} onOpenChange={(v) => !v && onClose()}>
            <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto p-0 gap-0">
                <DialogHeader className="px-6 py-5 border-b border-slate-100 bg-slate-50/50 shrink-0">
                    <div className="flex items-start justify-between gap-4">
                        <div className="flex items-center gap-3">
                            <div className="p-2.5 bg-violet-50 rounded-xl">
                                <FlaskConical className="h-4 w-4 text-violet-600" />
                            </div>
                            <div>
                                <DialogTitle className="text-base font-black text-slate-800 font-mono">{qc.ref_no}</DialogTitle>
                                <p className="text-[10px] text-slate-400 mt-0.5">
                                    Cek {fmtDate(qc.check_date)}
                                    {qc.hasil_ref && <span className="ml-2 font-mono">· {qc.hasil_ref}</span>}
                                </p>
                            </div>
                        </div>
                        <StatusPill s={qc.status} />
                    </div>
                </DialogHeader>

                <div className="px-6 py-5 space-y-5">
                    {/* Info tiles */}
                    <div className="grid grid-cols-2 gap-3">
                        <div className="col-span-2">
                            <InfoTile icon={<Package className="h-3.5 w-3.5 text-primary" />} label="Produk Jadi">
                                <span className="text-base">{qc.fg_name}</span>
                                <span className="font-mono text-xs text-slate-400 ml-2">{qc.fg_code}</span>
                            </InfoTile>
                        </div>
                        <InfoTile icon={<Hash className="h-3.5 w-3.5 text-indigo-500" />} label="Batch No.">
                            <span className="font-mono">{qc.batch_no || <span className="text-slate-300 italic font-normal">—</span>}</span>
                        </InfoTile>
                        <InfoTile icon={<User className="h-3.5 w-3.5 text-blue-500" />} label="Diperiksa Oleh">
                            {qc.checked_by || <span className="text-slate-300 italic font-normal">—</span>}
                        </InfoTile>
                        <InfoTile icon={<Calendar className="h-3.5 w-3.5 text-slate-400" />} label="Tanggal Cek">
                            {fmtDate(qc.check_date)}
                        </InfoTile>
                        {qc.wo_ref && (
                            <InfoTile icon={<Hash className="h-3.5 w-3.5 text-slate-400" />} label="Ref WO">
                                <span className="font-mono">{qc.wo_ref}</span>
                            </InfoTile>
                        )}
                    </div>

                    {/* QC result cards */}
                    <div className="grid grid-cols-3 gap-3">
                        <div className="border border-slate-200 rounded-xl p-4 text-center bg-white">
                            <p className="text-[9px] uppercase font-black text-slate-400 tracking-widest mb-2">Total Cek</p>
                            <p className="text-2xl font-black font-mono text-slate-800">{fmtQty(qc.qty_check)}</p>
                        </div>
                        <div className="border border-emerald-200 bg-emerald-50/40 rounded-xl p-4 text-center">
                            <p className="text-[9px] uppercase font-black text-slate-400 tracking-widest mb-2">Lolos</p>
                            <p className="text-2xl font-black font-mono text-emerald-600">{fmtQty(qc.qty_pass)}</p>
                        </div>
                        <div className={cn("border rounded-xl p-4 text-center", qc.qty_fail > 0 ? "border-red-200 bg-red-50/40" : "border-slate-200 bg-white")}>
                            <p className="text-[9px] uppercase font-black text-slate-400 tracking-widest mb-2">Gagal</p>
                            <p className={cn("text-2xl font-black font-mono", qc.qty_fail > 0 ? "text-red-600" : "text-slate-300")}>{fmtQty(qc.qty_fail)}</p>
                        </div>
                    </div>

                    {/* Pass rate */}
                    {qc.qty_check > 0 && (
                        <div className={cn("rounded-xl px-5 py-3 flex items-center justify-between border", passPct >= 95 ? "bg-emerald-50 border-emerald-200" : passPct >= 80 ? "bg-amber-50 border-amber-200" : "bg-red-50 border-red-200")}>
                            <span className="text-[10px] font-black uppercase tracking-widest text-slate-500">Pass Rate</span>
                            <span className={cn("text-lg font-black font-mono", passPct >= 95 ? "text-emerald-700" : passPct >= 80 ? "text-amber-700" : "text-red-600")}>
                                {passPct.toFixed(1)}%
                            </span>
                        </div>
                    )}

                    {qc.notes && (
                        <div className="p-4 bg-amber-50/60 rounded-xl border border-amber-100 flex items-start gap-3">
                            <FileText className="w-4 h-4 text-amber-500 mt-0.5 shrink-0" />
                            <div>
                                <div className="text-[10px] font-black text-amber-600 uppercase tracking-widest mb-1">Catatan</div>
                                <div className="text-sm text-slate-700 italic">{qc.notes}</div>
                            </div>
                        </div>
                    )}
                </div>

                <DialogFooter className="px-6 py-4 border-t border-slate-100 bg-slate-50/30 flex-col sm:flex-row gap-2">
                    <div className="flex-1 flex gap-2">
                        {canDelete && (
                            <Button size="sm" variant="outline" className="text-red-500 border-red-200 hover:bg-red-50 rounded-lg" onClick={() => { onDelete(qc.id); onClose(); }}>
                                Hapus
                            </Button>
                        )}
                    </div>
                    <div className="flex gap-2 flex-wrap justify-end">
                        <Button size="sm" variant="outline" className="rounded-lg" onClick={onClose}>Tutup</Button>
                        {canJudge && (
                            <>
                                <Button size="sm" variant="outline" className="text-red-600 border-red-200 hover:bg-red-50 rounded-lg" onClick={() => { onFail(qc.id); onClose(); }}>
                                    <XCircle className="h-3.5 w-3.5 mr-1.5" />Gagal
                                </Button>
                                <Button size="sm" variant="outline" className="text-amber-600 border-amber-200 hover:bg-amber-50 rounded-lg" onClick={() => { onPartial(qc.id); onClose(); }}>
                                    <MinusCircle className="h-3.5 w-3.5 mr-1.5" />Sebagian
                                </Button>
                                <Button size="sm" className="bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg" onClick={() => { onPass(qc.id); onClose(); }}>
                                    <CheckCircle2 className="h-3.5 w-3.5 mr-1.5" />Lolos
                                </Button>
                            </>
                        )}
                    </div>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
