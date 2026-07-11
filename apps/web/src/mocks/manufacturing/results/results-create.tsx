import { useState, useEffect } from "react";
import { useForm } from "react-hook-form";
import { X } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { useFGPicker } from "@/features/master/fg/use.fg-picker";
import type { ProductionResult, WO } from "../_types";

type Props = {
    open: boolean;
    onClose: () => void;
    onSave: (data: Omit<ProductionResult, "id" | "status" | "created_at" | "ref_no">) => void;
    wos: WO[];
    prefillWo?: { wo_id: number; wo_ref: string; fg_id: number; fg_name: string; fg_code: string; qty_plan: number } | null;
};

type HeaderForm = {
    qty_actual: string;
    qty_reject: string;
    batch_no: string;
    production_date: string;
    notes: string;
};

const LABEL_CLS = "block uppercase text-[10px] font-extrabold text-muted-foreground mb-1";
const INPUT_CLS = "border-border shadow-none h-9 text-sm focus-visible:ring-1 focus-visible:ring-primary/40";

export function ResultsCreateDialog({ open, onClose, onSave, wos, prefillWo }: Props) {
    const { register, handleSubmit, reset, formState: { errors } } = useForm<HeaderForm>({
        defaultValues: { qty_actual: "", qty_reject: "0", batch_no: "", production_date: "", notes: "" },
    });

    const { options: fgOpts, isLoading: fgLoading, search: fgSearch, setSearch: setFgSearch } = useFGPicker({ take: 200 });
    const [selFg, setSelFg] = useState<{ id: number; name: string; code: string } | null>(null);
    const [linkedWo, setLinkedWo] = useState<{ wo_id: number; wo_ref: string; qty_plan: number } | null>(null);
    const [fgErr, setFgErr] = useState("");

    const releasedWos = wos.filter((w) => w.status === "RELEASED" || w.status === "IN_PROGRESS");

    useEffect(() => {
        if (!open) {
            reset({ qty_actual: "", qty_reject: "0", batch_no: "", production_date: "", notes: "" });
            setSelFg(null);
            setLinkedWo(null);
            setFgErr("");
            setFgSearch("");
        }
    }, [open, reset, setFgSearch]);

    useEffect(() => {
        if (open && prefillWo) {
            setLinkedWo({ wo_id: prefillWo.wo_id, wo_ref: prefillWo.wo_ref, qty_plan: prefillWo.qty_plan });
            setSelFg({ id: prefillWo.fg_id, name: prefillWo.fg_name, code: prefillWo.fg_code });
            setFgSearch(prefillWo.fg_name);
        }
    }, [open, prefillWo, setFgSearch]);

    function selectWo(wo: WO) {
        setLinkedWo({ wo_id: wo.id, wo_ref: wo.ref_no, qty_plan: wo.qty_order });
        setSelFg({ id: wo.fg_id, name: wo.fg_name, code: wo.fg_code });
        setFgSearch(wo.fg_name);
        setFgErr("");
    }

    const onSubmit = handleSubmit((data) => {
        if (!selFg) { setFgErr("Pilih produk jadi terlebih dahulu."); return; }
        const qty_actual = parseFloat(data.qty_actual);
        const qty_reject = parseFloat(data.qty_reject) || 0;
        if (!qty_actual || qty_actual <= 0) return;
        onSave({
            wo_id: linkedWo?.wo_id ?? null,
            wo_ref: linkedWo?.wo_ref ?? null,
            fg_id: selFg.id,
            fg_name: selFg.name,
            fg_code: selFg.code,
            qty_plan: linkedWo?.qty_plan ?? 0,
            qty_actual,
            qty_reject,
            batch_no: data.batch_no,
            production_date: data.production_date,
            notes: data.notes,
        });
    });

    return (
        <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
            <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
                <DialogHeader>
                    <DialogTitle className="text-sm font-extrabold uppercase">Catat Hasil Produksi</DialogTitle>
                </DialogHeader>

                <form onSubmit={onSubmit} className="space-y-4">
                    {/* Link WO */}
                    {releasedWos.length > 0 && !prefillWo && (
                        <div>
                            <label className={LABEL_CLS}>Link ke WO (opsional)</label>
                            <div className="flex gap-2 flex-wrap">
                                {linkedWo ? (
                                    <div className="flex items-center gap-2 border border-emerald-200 bg-emerald-50 rounded px-3 py-1.5 text-xs">
                                        <span className="font-mono font-bold text-emerald-700">{linkedWo.wo_ref}</span>
                                        <button type="button" onClick={() => { setLinkedWo(null); setSelFg(null); setFgSearch(""); }} className="text-muted-foreground hover:text-red-500">
                                            <X className="h-3 w-3" />
                                        </button>
                                    </div>
                                ) : (
                                    releasedWos.map((w) => (
                                        <button key={w.id} type="button" onClick={() => selectWo(w)} className="border border-border rounded px-3 py-1.5 text-xs font-mono font-bold hover:border-primary hover:bg-primary/5 transition-colors">
                                            {w.ref_no}
                                        </button>
                                    ))
                                )}
                            </div>
                        </div>
                    )}

                    {/* FG Picker — locked if from WO */}
                    <div>
                        <label className={LABEL_CLS}>Produk Jadi <span className="text-red-500">*</span></label>
                        {selFg ? (
                            <div className="flex items-center gap-2 border border-emerald-200 bg-emerald-50 rounded px-3 py-2 text-xs">
                                <span className="font-mono font-bold text-emerald-700">{selFg.code}</span>
                                <span className="text-emerald-800 flex-1">{selFg.name}</span>
                                {!linkedWo && (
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

                    <div className="grid grid-cols-2 gap-4">
                        <div>
                            <label className={LABEL_CLS}>Qty Plan</label>
                            <Input value={linkedWo?.qty_plan ?? 0} readOnly className={cn(INPUT_CLS, "bg-muted/50 text-right")} />
                        </div>
                        <div>
                            <label className={LABEL_CLS}>Batch No.</label>
                            <Input {...register("batch_no")} className={INPUT_CLS} placeholder="Misal: BATCH-001" />
                        </div>
                        <div>
                            <label className={LABEL_CLS}>Qty Aktual <span className="text-red-500">*</span></label>
                            <Input type="number" min="0.01" step="0.01" {...register("qty_actual", { required: "Wajib diisi", min: { value: 0.01, message: "Harus > 0" } })} className={cn(INPUT_CLS, "text-right", errors.qty_actual && "border-red-500")} />
                            {errors.qty_actual && <p className="text-red-500 text-xs mt-1">{errors.qty_actual.message}</p>}
                        </div>
                        <div>
                            <label className={LABEL_CLS}>Qty Reject</label>
                            <Input type="number" min="0" step="0.01" {...register("qty_reject")} className={cn(INPUT_CLS, "text-right")} />
                        </div>
                        <div className="col-span-2">
                            <label className={LABEL_CLS}>Tanggal Produksi <span className="text-red-500">*</span></label>
                            <Input type="date" {...register("production_date", { required: "Wajib diisi" })} className={cn(INPUT_CLS, errors.production_date && "border-red-500")} />
                            {errors.production_date && <p className="text-red-500 text-xs mt-1">{errors.production_date.message}</p>}
                        </div>
                    </div>

                    <div>
                        <label className={LABEL_CLS}>Catatan</label>
                        <Textarea {...register("notes")} rows={2} className="border-border shadow-none text-sm focus-visible:ring-1 focus-visible:ring-primary/40 resize-none" placeholder="Keterangan tambahan..." />
                    </div>

                    <DialogFooter>
                        <Button type="button" variant="outline" size="sm" onClick={onClose}>Batal</Button>
                        <Button type="submit" size="sm" className="bg-primary text-primary-foreground">Simpan Hasil</Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}
