import { useState, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { useSetAtom } from "jotai";
import { Upload, Send, RefreshCw, AlertTriangle, HelpCircle, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { errorAtom } from "@/shared/store";
import { outletCountQueries } from "../outlet-count.queries";
import { useActionOutletCount } from "../use.outlet-count";
import type { ResponseOutletCountDTO, ResponsePOSPreviewDTO, ResponsePOSApplyDTO } from "../outlet-count.schema";

type Props = {
    id: number;
    session: ResponseOutletCountDTO;
};

type WizardStep = "upload" | "preview" | "applied";

function SummaryCard({ label, value, accent }: { label: string; value: string | number; accent?: string }) {
    return (
        <div className="rounded-xl border border-slate-200 bg-white p-3.5">
            <p className="text-[9px] font-black uppercase tracking-widest text-slate-400">{label}</p>
            <p className={cn("font-mono text-lg font-black tabular-nums mt-1.5", accent ?? "text-slate-800")}>{value}</p>
        </div>
    );
}

export function OutletCountReconciling({ id, session }: Props) {
    const setError = useSetAtom(errorAtom);
    const actions = useActionOutletCount();

    const fileInputRef = useRef<HTMLInputElement>(null);
    const [step, setStep] = useState<WizardStep>(session.pos_import ? "applied" : "upload");
    const [preview, setPreview] = useState<ResponsePOSPreviewDTO | null>(null);
    const [applyResult, setApplyResult] = useState<ResponsePOSApplyDTO | null>(
        session.pos_import
            ? {
                  matched: session.pos_import.matched,
                  unmatched: session.pos_import.unmatched,
                  summary: [],
                  unmatched_skus: [],
              }
            : null,
    );
    const [reuploadConfirmOpen, setReuploadConfirmOpen] = useState(false);

    const posPreviewQuery = useQuery({
        ...outletCountQueries.posPreview(id, preview?.import_id ?? ""),
        enabled: !!preview?.import_id && preview.unmatched > 0,
    });

    const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        try {
            const result = await actions.previewPOS.mutateAsync({ id, file });
            setPreview(result);
            setStep("preview");
        } catch (err: unknown) {
            const msg = err instanceof Error ? err.message : "Gagal upload CSV";
            setError({ message: msg });
        }
        if (fileInputRef.current) fileInputRef.current.value = "";
    };

    const handleApply = async () => {
        if (!preview?.import_id) return;
        try {
            const result = await actions.applyPOS.mutateAsync({
                id,
                body: { import_id: preview.import_id },
            });
            setApplyResult(result);
            setStep("applied");
        } catch (err: unknown) {
            const msg = err instanceof Error ? err.message : "Gagal apply POS";
            setError({ message: msg });
        }
    };

    const handleSubmitToReview = () => {
        actions.submit.mutate(id, {
            onError: (err) => setError({ message: err.message || "Gagal submit ke review" }),
        });
    };

    const handleReupload = () => {
        setPreview(null);
        setApplyResult(null);
        setStep("upload");
        setReuploadConfirmOpen(false);
    };

    return (
        <div className="space-y-4">
            {/* MOKA help tooltip row */}
            <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/50 px-4 py-3">
                <HelpCircle className="h-4 w-4 shrink-0 text-muted-foreground" />
                <p className="text-xs text-muted-foreground">
                    Export CSV dari MOKA: <span className="font-semibold text-foreground">Laporan → Penjualan → Export</span>.
                    Header wajib: <span className="font-mono font-bold">SKU, QTY, SOLD_AT</span>.
                </p>
            </div>

            {/* Step: Upload */}
            {step === "upload" && (
                <div className="border border-slate-200 rounded-2xl overflow-hidden bg-white shadow-sm">
                    <div className="flex items-center gap-3 px-5 py-4 bg-slate-50 border-b border-slate-100">
                        <div className="p-2 bg-indigo-50 rounded-lg">
                            <Upload className="h-4 w-4 text-indigo-600" />
                        </div>
                        <span className="text-sm font-black text-slate-800 uppercase tracking-tight">Upload CSV POS MOKA</span>
                    </div>
                    <div className="p-5">
                        <div className="flex flex-col items-center gap-3 rounded-xl border-2 border-dashed border-slate-200 py-10">
                            <Upload className="h-8 w-8 text-muted-foreground" />
                            <p className="text-xs text-muted-foreground">
                                Pilih file CSV dari POS MOKA
                            </p>
                            <Button
                                size="sm"
                                variant="outline"
                                className="h-9 px-4 gap-2 font-bold rounded-lg bg-white border-slate-200"
                                onClick={() => fileInputRef.current?.click()}
                                disabled={actions.previewPOS.isPending}
                            >
                                {actions.previewPOS.isPending ? (
                                    <>
                                        <RefreshCw className="h-4 w-4 animate-spin" />
                                        Memproses...
                                    </>
                                ) : (
                                    <>
                                        <Upload className="h-4 w-4" />
                                        Pilih File CSV
                                    </>
                                )}
                            </Button>
                            <input
                                ref={fileInputRef}
                                type="file"
                                accept=".csv"
                                className="hidden"
                                onChange={handleFileUpload}
                            />
                        </div>
                    </div>
                </div>
            )}

            {/* Step: Preview */}
            {step === "preview" && preview && (
                <div className="space-y-4">
                    <div className="grid grid-cols-4 gap-3 sm:grid-cols-4">
                        <SummaryCard label="Total Baris" value={preview.total} />
                        <SummaryCard label="Valid" value={preview.valid} accent="text-green-600" />
                        <SummaryCard label="Invalid" value={preview.invalid} accent={preview.invalid > 0 ? "text-red-600" : undefined} />
                        <SummaryCard label="Matched" value={preview.matched} accent="text-primary" />
                        <SummaryCard label="Unmatched" value={preview.unmatched} accent={preview.unmatched > 0 ? "text-amber-600" : undefined} />
                        {preview.period_start && (
                            <SummaryCard label="Periode Mulai" value={preview.period_start} />
                        )}
                        {preview.period_end && (
                            <SummaryCard label="Periode Akhir" value={preview.period_end} />
                        )}
                    </div>

                    {preview.unmatched > 0 && (
                        <div className="flex items-center gap-3 rounded-xl border border-amber-200 bg-amber-50/50 p-4">
                            <div className="p-2 bg-amber-100 rounded-lg">
                                <AlertTriangle className="h-5 w-5 text-amber-600" />
                            </div>
                            <p className="text-sm font-bold text-amber-900">
                                {preview.unmatched} SKU tidak ditemukan di sistem
                                <span className="block text-xs font-medium text-amber-700 mt-0.5">Lihat detail di bawah.</span>
                            </p>
                        </div>
                    )}

                    {preview.unmatched > 0 && posPreviewQuery.data && (
                        <div className="border border-slate-200 rounded-2xl overflow-hidden bg-white shadow-sm">
                            <div className="flex items-center gap-3 px-5 py-4 bg-slate-50 border-b border-slate-100">
                                <div className="p-2 bg-indigo-50 rounded-lg">
                                    <AlertTriangle className="h-4 w-4 text-indigo-600" />
                                </div>
                                <span className="text-sm font-black text-slate-800 uppercase tracking-tight">Detail Baris (~50 pertama)</span>
                            </div>
                            <div className="overflow-x-auto">
                                <table className="w-full text-xs">
                                    <thead>
                                        <tr className="border-b border-slate-100 bg-slate-50/30">
                                            <th className="px-4 py-3 text-left font-black uppercase tracking-widest text-slate-400 text-[9px]">#</th>
                                            <th className="px-4 py-3 text-left font-black uppercase tracking-widest text-slate-400 text-[9px]">SKU</th>
                                            <th className="px-4 py-3 text-right font-black uppercase tracking-widest text-slate-400 text-[9px]">QTY</th>
                                            <th className="px-4 py-3 text-left font-black uppercase tracking-widest text-slate-400 text-[9px]">SOLD AT</th>
                                            <th className="px-4 py-3 text-center font-black uppercase tracking-widest text-slate-400 text-[9px]">STATUS</th>
                                            <th className="px-4 py-3 text-left font-black uppercase tracking-widest text-slate-400 text-[9px]">ERROR</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {posPreviewQuery.data.rows.slice(0, 50).map((row) => (
                                            <tr key={row.index} className="border-b border-slate-50 last:border-0 hover:bg-slate-50/50 transition-colors">
                                                <td className="px-4 py-2.5 font-mono text-slate-400">{row.index}</td>
                                                <td className="px-4 py-2.5 font-mono font-black text-slate-800">{row.sku}</td>
                                                <td className="px-4 py-2.5 text-right font-mono tabular-nums">{row.qty}</td>
                                                <td className="px-4 py-2.5 text-muted-foreground">{row.sold_at ?? "—"}</td>
                                                <td className="px-4 py-2.5 text-center">
                                                    <span
                                                        className={cn(
                                                            "inline-flex items-center rounded px-2 py-0.5 text-[9px] font-extrabold uppercase",
                                                            row.matched_fg_id
                                                                ? "bg-green-100 text-green-700"
                                                                : "bg-amber-100 text-amber-700",
                                                        )}
                                                    >
                                                        {row.matched_fg_id ? "MATCH" : "UNMATCHED"}
                                                    </span>
                                                </td>
                                                <td className="px-4 py-2.5 text-red-600">
                                                    {row.errors.join(", ") || "—"}
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    )}

                    <div className="flex items-center gap-2 flex-wrap justify-end">
                        <Button
                            size="sm"
                            variant="outline"
                            className="h-9 px-4 gap-2 font-bold rounded-lg bg-white border-slate-200"
                            onClick={() => {
                                setPreview(null);
                                setStep("upload");
                            }}
                        >
                            Upload Ulang
                        </Button>
                        <Button
                            size="sm"
                            className="h-9 px-4 gap-2 bg-primary text-primary-foreground font-bold rounded-lg shadow-sm"
                            onClick={handleApply}
                            disabled={actions.applyPOS.isPending || preview.invalid === preview.total}
                        >
                            {actions.applyPOS.isPending ? (
                                <>
                                    <RefreshCw className="h-4 w-4 animate-spin" />
                                    Mengaplikasikan...
                                </>
                            ) : (
                                <>
                                    <CheckCircle2 className="h-4 w-4" />
                                    Apply POS Data
                                </>
                            )}
                        </Button>
                    </div>
                </div>
            )}

            {/* Step: Applied / Reconciled */}
            {step === "applied" && (
                <div className="space-y-4">
                    {applyResult && (
                        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                            <SummaryCard label="Matched" value={applyResult.matched} accent="text-green-600" />
                            <SummaryCard
                                label="Unmatched"
                                value={applyResult.unmatched}
                                accent={applyResult.unmatched > 0 ? "text-amber-600" : undefined}
                            />
                        </div>
                    )}

                    {applyResult && applyResult.unmatched_skus.length > 0 && (
                        <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-4 space-y-2">
                            <p className="text-[9px] font-black uppercase tracking-widest text-amber-700">
                                SKU Tidak Ditemukan ({applyResult.unmatched_skus.length})
                            </p>
                            <div className="flex flex-wrap gap-1">
                                {applyResult.unmatched_skus.map((s) => (
                                    <span
                                        key={s.sku}
                                        className="rounded bg-amber-100 px-2 py-0.5 font-mono text-[10px] text-amber-800"
                                    >
                                        {s.sku} ×{s.qty}
                                    </span>
                                ))}
                            </div>
                        </div>
                    )}

                    <div className="flex items-center gap-2 flex-wrap justify-end">
                        <Button
                            size="sm"
                            variant="outline"
                            className="h-9 px-4 gap-2 font-bold rounded-lg bg-white border-slate-200"
                            onClick={() => setReuploadConfirmOpen(true)}
                        >
                            <Upload className="h-4 w-4" />
                            Upload CSV Lagi
                        </Button>
                        <Button
                            size="sm"
                            className="h-9 px-4 gap-2 bg-primary text-primary-foreground font-bold rounded-lg shadow-sm"
                            onClick={handleSubmitToReview}
                            disabled={actions.submit.isPending}
                        >
                            {actions.submit.isPending ? (
                                <>
                                    <RefreshCw className="h-4 w-4 animate-spin" />
                                    Submitting...
                                </>
                            ) : (
                                <>
                                    <Send className="h-4 w-4" />
                                    Submit ke Review
                                </>
                            )}
                        </Button>
                    </div>
                </div>
            )}

            {/* Re-upload confirm dialog */}
            <Dialog open={reuploadConfirmOpen} onOpenChange={(v) => !v && setReuploadConfirmOpen(false)}>
                <DialogContent className="max-w-sm">
                    <DialogHeader>
                        <DialogTitle className="text-sm font-extrabold uppercase">Upload CSV Lagi?</DialogTitle>
                    </DialogHeader>
                    <p className="text-xs text-muted-foreground">
                        Akan menghapus reconciliation sebelumnya — lanjut?
                    </p>
                    <DialogFooter>
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => setReuploadConfirmOpen(false)}
                        >
                            Batal
                        </Button>
                        <Button size="sm" variant="destructive" onClick={handleReupload}>
                            Ya, Upload Ulang
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    );
}
