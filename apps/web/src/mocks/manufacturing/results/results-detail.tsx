import { useNavigate } from "@tanstack/react-router";
import { CheckCircle2, FlaskConical, ExternalLink, Package, Calendar, Hash, FileText, ClipboardList } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { RESULT_STATUS_CLS, RESULT_STATUS_LBL, fmtDate, fmtQty, type ProductionResult, type ResultStatus } from "../_types";

type Props = {
    result: ProductionResult | null;
    onClose: () => void;
    onConfirm: (id: number) => void;
    onDelete: (id: number) => void;
};

function StatusPill({ s }: { s: ResultStatus }) {
    return (
        <span className={cn("inline-flex items-center rounded-full px-2.5 py-0.5 text-[9px] font-black uppercase tracking-widest border", RESULT_STATUS_CLS[s])}>
            {RESULT_STATUS_LBL[s]}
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

export function ResultsDetailDialog({ result, onClose, onConfirm, onDelete }: Props) {
    const navigate = useNavigate();

    if (!result) return null;

    function handleInputQC() {
        if (!result) return;
        try {
            sessionStorage.setItem(
                "mock_create_qc_from_result",
                JSON.stringify({
                    hasil_id: result.id, hasil_ref: result.ref_no,
                    wo_id: result.wo_id, wo_ref: result.wo_ref,
                    fg_id: result.fg_id, fg_name: result.fg_name, fg_code: result.fg_code,
                    batch_no: result.batch_no, qty_check: result.qty_actual - result.qty_reject,
                }),
            );
        } catch { /* ignore */ }
        navigate({ to: "/manufacturing-v2/qc" });
        onClose();
    }

    const canConfirm = result.status === "DRAFT";
    const canDelete = result.status === "DRAFT";
    const canInputQC = result.status === "CONFIRMED";

    const varPct = result.qty_plan > 0 ? ((result.qty_actual - result.qty_plan) / result.qty_plan) * 100 : null;

    return (
        <Dialog open={!!result} onOpenChange={(v) => !v && onClose()}>
            <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto p-0 gap-0">
                <DialogHeader className="px-6 py-5 border-b border-slate-100 bg-slate-50/50 shrink-0">
                    <div className="flex items-start justify-between gap-4">
                        <div className="flex items-center gap-3">
                            <div className="p-2.5 bg-emerald-50 rounded-xl">
                                <ClipboardList className="h-4 w-4 text-emerald-600" />
                            </div>
                            <div>
                                <DialogTitle className="text-base font-black text-slate-800 font-mono">{result.ref_no}</DialogTitle>
                                <p className="text-[10px] text-slate-400 mt-0.5">
                                    Produksi {fmtDate(result.production_date)}
                                    {result.wo_ref && <span className="ml-2 font-mono">· {result.wo_ref}</span>}
                                </p>
                            </div>
                        </div>
                        <StatusPill s={result.status} />
                    </div>
                </DialogHeader>

                <div className="px-6 py-5 space-y-5">
                    {/* Info tiles */}
                    <div className="grid grid-cols-2 gap-3">
                        <div className="col-span-2">
                            <InfoTile icon={<Package className="h-3.5 w-3.5 text-primary" />} label="Produk Jadi">
                                <span className="text-base">{result.fg_name}</span>
                                <span className="font-mono text-xs text-slate-400 ml-2">{result.fg_code}</span>
                            </InfoTile>
                        </div>
                        <InfoTile icon={<Hash className="h-3.5 w-3.5 text-indigo-500" />} label="Batch No.">
                            <span className="font-mono">{result.batch_no || <span className="text-slate-300 italic font-normal">—</span>}</span>
                        </InfoTile>
                        <InfoTile icon={<Calendar className="h-3.5 w-3.5 text-blue-500" />} label="Tanggal Produksi">
                            {fmtDate(result.production_date)}
                        </InfoTile>
                    </div>

                    {/* Qty stat cards */}
                    <div className="grid grid-cols-3 gap-3">
                        <div className="border border-slate-200 rounded-xl p-4 text-center bg-white">
                            <p className="text-[9px] uppercase font-black text-slate-400 tracking-widest mb-2">Qty Aktual</p>
                            <p className="text-2xl font-black font-mono text-emerald-600">{fmtQty(result.qty_actual)}</p>
                            <p className="text-[10px] text-slate-400 mt-0.5">dari plan {fmtQty(result.qty_plan)}</p>
                        </div>
                        <div className={cn("border rounded-xl p-4 text-center", result.qty_reject > 0 ? "border-red-200 bg-red-50/40" : "border-slate-200 bg-white")}>
                            <p className="text-[9px] uppercase font-black text-slate-400 tracking-widest mb-2">Reject</p>
                            <p className={cn("text-2xl font-black font-mono", result.qty_reject > 0 ? "text-red-600" : "text-slate-300")}>{fmtQty(result.qty_reject)}</p>
                        </div>
                        <div className={cn("border rounded-xl p-4 text-center", varPct !== null && varPct < 0 ? "border-orange-200 bg-orange-50/40" : "border-slate-200 bg-white")}>
                            <p className="text-[9px] uppercase font-black text-slate-400 tracking-widest mb-2">Variasi</p>
                            {varPct !== null ? (
                                <p className={cn("text-2xl font-black font-mono", varPct >= 0 ? "text-emerald-600" : "text-orange-600")}>
                                    {varPct >= 0 ? "+" : ""}{varPct.toFixed(1)}%
                                </p>
                            ) : (
                                <p className="text-2xl font-black font-mono text-slate-300">—</p>
                            )}
                        </div>
                    </div>

                    {result.notes && (
                        <div className="p-4 bg-amber-50/60 rounded-xl border border-amber-100 flex items-start gap-3">
                            <FileText className="w-4 h-4 text-amber-500 mt-0.5 shrink-0" />
                            <div>
                                <div className="text-[10px] font-black text-amber-600 uppercase tracking-widest mb-1">Catatan</div>
                                <div className="text-sm text-slate-700 italic">{result.notes}</div>
                            </div>
                        </div>
                    )}
                </div>

                <DialogFooter className="px-6 py-4 border-t border-slate-100 bg-slate-50/30 flex-col sm:flex-row gap-2">
                    <div className="flex-1 flex gap-2">
                        {canDelete && (
                            <Button size="sm" variant="outline" className="text-red-500 border-red-200 hover:bg-red-50 rounded-lg" onClick={() => { onDelete(result.id); onClose(); }}>
                                Hapus
                            </Button>
                        )}
                    </div>
                    <div className="flex gap-2 flex-wrap justify-end">
                        <Button size="sm" variant="outline" className="rounded-lg" onClick={onClose}>Tutup</Button>
                        {canConfirm && (
                            <Button size="sm" className="bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg" onClick={() => { onConfirm(result.id); onClose(); }}>
                                <CheckCircle2 className="h-3.5 w-3.5 mr-1.5" />Konfirmasi
                            </Button>
                        )}
                        {canInputQC && (
                            <Button size="sm" className="bg-primary text-primary-foreground rounded-lg" onClick={handleInputQC}>
                                <FlaskConical className="h-3.5 w-3.5 mr-1.5" />Input QC
                                <ExternalLink className="h-3 w-3 ml-1.5 opacity-70" />
                            </Button>
                        )}
                    </div>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
