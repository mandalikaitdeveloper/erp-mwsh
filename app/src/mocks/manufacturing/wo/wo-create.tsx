import { useState, useEffect } from "react";
import { useForm } from "react-hook-form";
import { X } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { useFGPicker } from "@/features/master/fg/use.fg-picker";
import type { WO } from "../_types";

type Props = {
    open: boolean;
    onClose: () => void;
    onSave: (data: Omit<WO, "id" | "status" | "created_at" | "ref_no">) => void;
};

type HeaderForm = {
    qty_order: string;
    start_date: string;
    due_date: string;
    notes: string;
};

const LABEL_CLS = "block uppercase text-[10px] font-extrabold text-muted-foreground mb-1";
const INPUT_CLS = "border-border shadow-none h-9 text-sm focus-visible:ring-1 focus-visible:ring-primary/40";

export function WOCreateDialog({ open, onClose, onSave }: Props) {
    const { register, handleSubmit, reset, formState: { errors } } = useForm<HeaderForm>({
        defaultValues: { qty_order: "1", start_date: "", due_date: "", notes: "" },
    });

    const { options: fgOpts, isLoading: fgLoading, search: fgSearch, setSearch: setFgSearch } = useFGPicker({ take: 200 });
    const [selFg, setSelFg] = useState<{ id: number; name: string; code: string } | null>(null);
    const [fgErr, setFgErr] = useState("");

    useEffect(() => {
        if (!open) {
            reset({ qty_order: "1", start_date: "", due_date: "", notes: "" });
            setSelFg(null);
            setFgErr("");
            setFgSearch("");
        }
    }, [open, reset, setFgSearch]);

    const onSubmit = handleSubmit((data) => {
        if (!selFg) { setFgErr("Pilih produk jadi terlebih dahulu."); return; }
        const qty = parseFloat(data.qty_order);
        if (!qty || qty <= 0) return;
        onSave({
            fg_id: selFg.id,
            fg_name: selFg.name,
            fg_code: selFg.code,
            qty_order: qty,
            start_date: data.start_date,
            due_date: data.due_date,
            notes: data.notes,
        });
    });

    return (
        <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
            <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
                <DialogHeader>
                    <DialogTitle className="text-sm font-extrabold uppercase">Buat Work Order</DialogTitle>
                </DialogHeader>

                <form onSubmit={onSubmit} className="space-y-4">
                    {/* FG Picker */}
                    <div>
                        <label className={LABEL_CLS}>Produk Jadi <span className="text-red-500">*</span></label>
                        {selFg ? (
                            <div className="flex items-center gap-2 border border-emerald-200 bg-emerald-50 rounded px-3 py-2 text-xs">
                                <span className="font-mono font-bold text-emerald-700">{selFg.code}</span>
                                <span className="text-emerald-800 flex-1">{selFg.name}</span>
                                <button type="button" onClick={() => { setSelFg(null); setFgSearch(""); }} className="text-muted-foreground hover:text-red-500">
                                    <X className="h-3 w-3" />
                                </button>
                            </div>
                        ) : (
                            <div>
                                <Input
                                    placeholder={fgLoading ? "Memuat..." : "Cari produk jadi..."}
                                    value={fgSearch}
                                    onChange={(e) => setFgSearch(e.target.value)}
                                    className={INPUT_CLS}
                                />
                                {fgSearch && fgOpts.length > 0 && (
                                    <div className="mt-1 border border-border rounded-md shadow-sm bg-white max-h-40 overflow-y-auto z-10 relative">
                                        {fgOpts.slice(0, 10).map((fg) => (
                                            <button
                                                key={fg.id}
                                                type="button"
                                                className="w-full text-left px-3 py-1.5 text-xs hover:bg-muted transition-colors"
                                                onClick={() => { setSelFg({ id: fg.id, name: fg.name, code: fg.code }); setFgSearch(fg.name); setFgErr(""); }}
                                            >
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
                            <label className={LABEL_CLS}>Qty Order <span className="text-red-500">*</span></label>
                            <Input
                                type="number"
                                min="0.01"
                                step="0.01"
                                {...register("qty_order", { required: "Wajib diisi", min: { value: 0.01, message: "Harus > 0" } })}
                                className={cn(INPUT_CLS, "text-right", errors.qty_order && "border-red-500")}
                            />
                            {errors.qty_order && <p className="text-red-500 text-xs mt-1">{errors.qty_order.message}</p>}
                        </div>
                        <div />
                        <div>
                            <label className={LABEL_CLS}>Mulai Produksi <span className="text-red-500">*</span></label>
                            <Input type="date" {...register("start_date", { required: "Wajib diisi" })} className={cn(INPUT_CLS, errors.start_date && "border-red-500")} />
                            {errors.start_date && <p className="text-red-500 text-xs mt-1">{errors.start_date.message}</p>}
                        </div>
                        <div>
                            <label className={LABEL_CLS}>Batas Selesai <span className="text-red-500">*</span></label>
                            <Input type="date" {...register("due_date", { required: "Wajib diisi" })} className={cn(INPUT_CLS, errors.due_date && "border-red-500")} />
                            {errors.due_date && <p className="text-red-500 text-xs mt-1">{errors.due_date.message}</p>}
                        </div>
                    </div>

                    <div>
                        <label className={LABEL_CLS}>Catatan</label>
                        <Textarea {...register("notes")} rows={2} className="border-border shadow-none text-sm focus-visible:ring-1 focus-visible:ring-primary/40 resize-none" placeholder="Keterangan tambahan..." />
                    </div>

                    <DialogFooter>
                        <Button type="button" variant="outline" size="sm" onClick={onClose}>Batal</Button>
                        <Button type="submit" size="sm" className="bg-primary text-primary-foreground">Simpan WO</Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}
