import { useNavigate } from "@tanstack/react-router";
import { Package, Calendar, ClipboardList, FileText, CheckCircle2, XCircle, PlayCircle, Factory } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { WO_STATUS_CLS, WO_STATUS_LBL, fmtDate, fmtQty, type WO, type WOStatus } from "../_types";

type Props = {
    wo: WO | null;
    onClose: () => void;
    onRelease: (id: number) => void;
    onComplete: (id: number) => void;
    onCancel: (id: number) => void;
    onDelete: (id: number) => void;
};

function StatusPill({ s }: { s: WOStatus }) {
    return (
        <span className={cn("inline-flex items-center rounded-full px-2.5 py-0.5 text-[9px] font-black uppercase tracking-widest border", WO_STATUS_CLS[s])}>
            {WO_STATUS_LBL[s]}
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

export function WODetailDialog({ wo, onClose, onRelease, onComplete, onCancel, onDelete }: Props) {
    const navigate = useNavigate();
    if (!wo) return null;

    function handleCatatHasil() {
        if (!wo) return;
        try {
            sessionStorage.setItem("mock_create_result_from_wo", JSON.stringify({
                wo_id: wo.id, wo_ref: wo.ref_no,
                fg_id: wo.fg_id, fg_name: wo.fg_name, fg_code: wo.fg_code, qty_plan: wo.qty_order,
            }));
        } catch { /* ignore */ }
        navigate({ to: "/manufacturing-v2/results" });
        onClose();
    }

    const canRelease = wo.status === "DRAFT";
    const canComplete = wo.status === "IN_PROGRESS" || wo.status === "RELEASED";
    const canCancel = wo.status === "DRAFT" || wo.status === "RELEASED";
    const canDelete = wo.status === "DRAFT";
    const canCatatHasil = wo.status === "RELEASED" || wo.status === "IN_PROGRESS";

    return (
        <Dialog open={!!wo} onOpenChange={(v) => !v && onClose()}>
            <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto p-0 gap-0">
                <DialogHeader className="px-6 py-5 border-b border-slate-100 bg-slate-50/50 shrink-0">
                    <div className="flex items-start justify-between gap-4">
                        <div className="flex items-center gap-3">
                            <div className="p-2.5 bg-primary/10 rounded-xl">
                                <Factory className="h-4 w-4 text-primary" />
                            </div>
                            <div>
                                <DialogTitle className="text-base font-black text-slate-800 font-mono">{wo.ref_no}</DialogTitle>
                                <p className="text-[10px] text-slate-400 mt-0.5">
                                    Dibuat {new Date(wo.created_at).toLocaleDateString("id-ID", { day: "2-digit", month: "short", year: "numeric" })}
                                </p>
                            </div>
                        </div>
                        <StatusPill s={wo.status} />
                    </div>
                </DialogHeader>

                <div className="px-6 py-5 space-y-5">
                    {/* Info tiles */}
                    <div className="grid grid-cols-2 gap-3">
                        <div className="col-span-2">
                            <InfoTile icon={<Package className="h-3.5 w-3.5 text-primary" />} label="Produk Jadi">
                                <span className="text-base">{wo.fg_name}</span>
                                <span className="font-mono text-xs text-slate-400 ml-2">{wo.fg_code}</span>
                            </InfoTile>
                        </div>
                        <InfoTile icon={<ClipboardList className="h-3.5 w-3.5 text-indigo-500" />} label="Qty Order">
                            <span className="text-2xl font-black text-slate-900 font-mono">{fmtQty(wo.qty_order)}</span>
                            <span className="text-xs text-slate-400 ml-1">unit</span>
                        </InfoTile>
                        <InfoTile icon={<Calendar className="h-3.5 w-3.5 text-blue-500" />} label="Timeline Produksi">
                            <div className="space-y-1">
                                <div className="text-xs"><span className="text-slate-400">Mulai:</span> {fmtDate(wo.start_date)}</div>
                                <div className="text-xs"><span className="text-slate-400">Batas:</span> {fmtDate(wo.due_date)}</div>
                            </div>
                        </InfoTile>
                    </div>

                    {/* Status progress (non-DRAFT) */}
                    {wo.status !== "DRAFT" && wo.status !== "CANCELLED" && (
                        <div className="bg-white rounded-xl border border-primary/20 shadow-sm overflow-hidden">
                            <div className="bg-primary/5 px-4 py-2.5 border-b border-primary/10 flex items-center gap-2 font-bold text-primary text-xs">
                                <Factory className="w-3.5 h-3.5" /> Status Produksi
                            </div>
                            <div className="p-4 grid grid-cols-3 gap-4">
                                {(["RELEASED","IN_PROGRESS","COMPLETED"] as WOStatus[]).map((s) => {
                                    const statusOrder = { RELEASED: 1, IN_PROGRESS: 2, COMPLETED: 3 } as Record<string, number>;
                                    const currentOrder = statusOrder[wo.status] ?? 0;
                                    const stepOrder = statusOrder[s] ?? 0;
                                    const done = currentOrder >= stepOrder;
                                    return (
                                        <div key={s} className={cn("relative pl-5 border-l-2", done ? "border-primary" : "border-slate-200")}>
                                            <div className={cn("absolute -left-[7px] top-0 w-3 h-3 rounded-full border-2 border-white shadow-sm", done ? "bg-primary" : "bg-slate-200")} />
                                            <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-0.5">{WO_STATUS_LBL[s]}</div>
                                            <div className={cn("text-xs font-bold", done ? "text-primary" : "text-slate-300")}>
                                                {done ? "✓" : "—"}
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    )}

                    {wo.notes && (
                        <div className="p-4 bg-amber-50/60 rounded-xl border border-amber-100 flex items-start gap-3">
                            <FileText className="w-4 h-4 text-amber-500 mt-0.5 shrink-0" />
                            <div>
                                <div className="text-[10px] font-black text-amber-600 uppercase tracking-widest mb-1">Catatan</div>
                                <div className="text-sm text-slate-700 italic">{wo.notes}</div>
                            </div>
                        </div>
                    )}
                </div>

                <DialogFooter className="px-6 py-4 border-t border-slate-100 bg-slate-50/30 flex-col sm:flex-row gap-2">
                    <div className="flex-1 flex gap-2">
                        {canDelete && (
                            <Button size="sm" variant="outline" className="text-red-500 border-red-200 hover:bg-red-50 rounded-lg" onClick={() => { onDelete(wo.id); onClose(); }}>
                                Hapus
                            </Button>
                        )}
                    </div>
                    <div className="flex gap-2 flex-wrap justify-end">
                        <Button size="sm" variant="outline" className="rounded-lg" onClick={onClose}>Tutup</Button>
                        {canCancel && (
                            <Button size="sm" variant="outline" className="text-orange-600 border-orange-200 hover:bg-orange-50 rounded-lg" onClick={() => { onCancel(wo.id); onClose(); }}>
                                <XCircle className="h-3.5 w-3.5 mr-1.5" />Batalkan
                            </Button>
                        )}
                        {canRelease && (
                            <Button size="sm" className="bg-blue-600 hover:bg-blue-700 text-white rounded-lg" onClick={() => { onRelease(wo.id); onClose(); }}>
                                <PlayCircle className="h-3.5 w-3.5 mr-1.5" />Rilis WO
                            </Button>
                        )}
                        {canComplete && (
                            <Button size="sm" className="bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg" onClick={() => { onComplete(wo.id); onClose(); }}>
                                <CheckCircle2 className="h-3.5 w-3.5 mr-1.5" />Selesaikan
                            </Button>
                        )}
                        {canCatatHasil && (
                            <Button size="sm" className="bg-primary text-primary-foreground rounded-lg" onClick={handleCatatHasil}>
                                <ClipboardList className="h-3.5 w-3.5 mr-1.5" />Catat Hasil
                            </Button>
                        )}
                    </div>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
