import { useState, useEffect } from "react";
import { useForm } from "react-hook-form";
import { X } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { useFGPicker } from "@/features/master/fg/use.fg-picker";
import type { QCRecord, ProductionResult } from "../_types";

type Props = {
    open: boolean;
    onClose: () => void;
    onSave: (data: Omit<QCRecord, "id" | "status" | "created_at" | "ref_no">) => void;
    results: ProductionResult[];
    prefill?: {
        hasil_id: number; hasil_ref: string;
        wo_id: number | null; wo_ref: string | null;
        fg_id: number; fg_name: string; fg_code: string;
        batch_no: string; qty_check: number;
    } | null;
};

type HeaderForm = {
    qty_check: string;
    qty_pass: string;
    qty_fail: string;
    checked_by: string;
    check_date: string;
    notes: string;
};

const LABEL_CLS = "block uppercase text-[10px] font-extrabold text-muted-foreground mb-1";
const INPUT_CLS = "border-border shadow-none h-9 text-sm focus-visible:ring-1 focus-visible:ring-primary/40";

export function QCCreateDialog({ open, onClose, onSave, results, prefill }: Props) {
    const { register, handleSubmit, reset, setValue, formState: { errors } } = useForm<HeaderForm>({
        defaultValues: { qty_check: "", qty_pass: "", qty_fail: "0", checked_by: "", check_date: "", notes: "" },
    });

    const { options: fgOpts, isLoading: fgLoading, search: fgSearch, setSearch: setFgSearch } = useFGPicker({ take: 200 });
    const [selFg, setSelFg] = useState<{ id: number; name: string; code: string } | null>(null);
    const [linkedResult, setLinkedResult] = useState<{ hasil_id: number; hasil_ref: string; wo_id: number | null; wo_ref: string | null; batch_no: string } | null>(null);
    const [fgErr, setFgErr] = useState("");

    const confirmedResults = results.filter((r) => r.status === "CONFIRMED");

    useEffect(() => {
        if (!open) {
            reset({ qty_check: "", qty_pass: "", qty_fail: "0", checked_by: "", check_date: "", notes: "" });
            setSelFg(null);
            setLinkedResult(null);
            setFgErr("");
            setFgSearch("");
        }
    }, [open, reset, setFgSearch]);

    useEffect(() => {
        if (open && prefill) {
            setLinkedResult({ hasil_id: prefill.hasil_id, hasil_ref: prefill.hasil_ref, wo_id: prefill.wo_id, wo_ref: prefill.wo_ref, batch_no: prefill.batch_no });
            setSelFg({ id: prefill.fg_id, name: prefill.fg_name, code: prefill.fg_code });
            setFgSearch(prefill.fg_name);
            setValue("qty_check", String(prefill.qty_check));
            setValue("qty_pass", String(prefill.qty_check));
            setValue("qty_fail", "0");
        }
    }, [open, prefill, setFgSearch, setValue]);

    function selectResult(r: ProductionResult) {
        const net = r.qty_actual - r.qty_reject;
        setLinkedResult({ hasil_id: r.id, hasil_ref: r.ref_no, wo_id: r.wo_id, wo_ref: r.wo_ref, batch_no: r.batch_no });
        setSelFg({ id: r.fg_id, name: r.fg_name, code: r.fg_code });
        setFgSearch(r.fg_name);
        setValue("qty_check", String(net));
        setValue("qty_pass", String(net));
        setValue("qty_fail", "0");
        setFgErr("");
    }

    const onSubmit = handleSubmit((data) => {
        if (!selFg) { setFgErr("Pilih produk jadi terlebih dahulu."); return; }
        const qty_check = parseFloat(data.qty_check) || 0;
        const qty_pass = parseFloat(data.qty_pass) || 0;
        const qty_fail = parseFloat(data.qty_fail) || 0;
        onSave({
            hasil_id: linkedResult?.hasil_id ?? null,
            hasil_ref: linkedResult?.hasil_ref ?? null,
            wo_id: linkedResult?.wo_id ?? null,
            wo_ref: linkedResult?.wo_ref ?? null,
            fg_id: selFg.id,
            fg_name: selFg.name,
            fg_code: selFg.code,
            batch_no: linkedResult?.batch_no ?? "",
            qty_check,
            qty_pass,
            qty_fail,
            checked_by: data.checked_by,
            check_date: data.check_date,
            notes: data.notes,
        });
    });

    return (
        <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
            <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
                <DialogHeader>
                    <DialogTitle className="text-sm font-extrabold uppercase">Input QC</DialogTitle>
                </DialogHeader>

                <form onSubmit={onSubmit} className="space-y-4">
                    {/* Link hasil produksi */}
                    {confirmedResults.length > 0 && !prefill && (
                        <div>
                            <label className={LABEL_CLS}>Link ke Hasil Produksi (opsional)</label>
                            <div className="flex gap-2 flex-wrap">
                                {linkedResult ? (
                                    <div className="flex items-center gap-2 border border-emerald-200 bg-emerald-50 rounded px-3 py-1.5 text-xs">
                                        <span className="font-mono font-bold text-emerald-700">{linkedResult.hasil_ref}</span>
                                        <button type="button" onClick={() => { setLinkedResult(null); setSelFg(null); setFgSearch(""); }} className="text-muted-foreground hover:text-red-500">
                                            <X className="h-3 w-3" />
                                        </button>
                                    </div>
                                ) : (
                                    confirmedResults.map((r) => (
                                        <button key={r.id} type="button" onClick={() => selectResult(r)} className="border border-border rounded px-3 py-1.5 text-xs font-mono font-bold hover:border-primary hover:bg-primary/5 transition-colors">
                                            {r.ref_no}
                                        </button>
                                    ))
                                )}
                            </div>
                        </div>
                    )}

                    {/* FG Picker */}
                    <div>
                        <label className={LABEL_CLS}>Produk Jadi <span className="text-red-500">*</span></label>
                        {selFg ? (
                            <div className="flex items-center gap-2 border border-emerald-200 bg-emerald-50 rounded px-3 py-2 text-xs">
                                <span className="font-mono font-bold text-emerald-700">{selFg.code}</span>
                                <span className="text-emerald-800 flex-1">{selFg.name}</span>
                                {!linkedResult && (
                                    <button type="button" onClick={() => { setSelFg(null); setFgSearch(""); }} className="text-muted-foreground hover:text-red-500">
                                        <X className="h-3 w-3" />
                                    </button>
                                )}
                            </div>
                        ) : (
                            <div>
                                <Input placeholder={fgLoading ? "Memuat..." : "Cari produk jadi..."} value={fgSearch} onChange={(e) => setFgSearch(e.target.value)} className={INPUT_CLS} />
                                {fgSearch && fgOpts.length > 0 && (
                                    <div className="mt-1 border border-border rounded-md shadow-sm bg-white max-h-40 overflow-y-auto z-10 relative">
                                        {fgOpts.slice(0, 10).map((fg) => (
                                            <button key={fg.id} type="button" className="w-full text-left px-3 py-1.5 text-xs hover:bg-muted transition-colors" onClick={() => { setSelFg({ id: fg.id, name: fg.name, code: fg.code }); setFgSearch(fg.name); setFgErr(""); }}>
                                                <span className="font-mono font-bold text-primary mr-2">{fg.code}</span>
                                                <span className="font-medium">{fg.name}</span>
                                            </button>
                                        ))}
                                    </div>
                                )}
                            </div>
                        )}
                        {fgErr && <p className="text-red-500 text-xs mt-1">{fgErr}</p>}
                    </div>

                    <div className="grid grid-cols-3 gap-4">
                        <div>
                            <label className={LABEL_CLS}>Qty Cek <span className="text-red-500">*</span></label>
                            <Input type="number" min="0" step="0.01" {...register("qty_check", { required: "Wajib diisi" })} className={cn(INPUT_CLS, "text-right", errors.qty_check && "border-red-500")} />
                            {errors.qty_check && <p className="text-red-500 text-xs mt-1">{errors.qty_check.message}</p>}
                        </div>
                        <div>
                            <label className={LABEL_CLS}>Lolos</label>
                            <Input type="number" min="0" step="0.01" {...register("qty_pass")} className={cn(INPUT_CLS, "text-right")} />
                        </div>
                        <div>
                            <label className={LABEL_CLS}>Gagal</label>
                            <Input type="number" min="0" step="0.01" {...register("qty_fail")} className={cn(INPUT_CLS, "text-right")} />
                        </div>
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                        <div>
                            <label className={LABEL_CLS}>Diperiksa Oleh</label>
                            <Input {...register("checked_by")} className={INPUT_CLS} placeholder="Nama pemeriksa..." />
                        </div>
                        <div>
                            <label className={LABEL_CLS}>Tanggal Cek <span className="text-red-500">*</span></label>
                            <Input type="date" {...register("check_date", { required: "Wajib diisi" })} className={cn(INPUT_CLS, errors.check_date && "border-red-500")} />
                            {errors.check_date && <p className="text-red-500 text-xs mt-1">{errors.check_date.message}</p>}
                        </div>
                    </div>

                    <div>
                        <label className={LABEL_CLS}>Catatan</label>
                        <Textarea {...register("notes")} rows={2} className="border-border shadow-none text-sm focus-visible:ring-1 focus-visible:ring-primary/40 resize-none" placeholder="Keterangan tambahan..." />
                    </div>

                    <DialogFooter>
                        <Button type="button" variant="outline" size="sm" onClick={onClose}>Batal</Button>
                        <Button type="submit" size="sm" className="bg-primary text-primary-foreground">Simpan QC</Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}
