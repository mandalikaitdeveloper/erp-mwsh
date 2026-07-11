import { useState, useEffect } from "react";
import { useForm } from "react-hook-form";
import { Plus, Trash2, X } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { useRMPicker } from "@/features/master/rm/use.rm-picker";
import { genId } from "@/lib/mock";
import type { RFQ, RFQItem } from "../_types";

type Props = {
    open: boolean;
    onClose: () => void;
    onSave: (data: Omit<RFQ, "id" | "status" | "created_at" | "ref_no">) => void;
};

type HeaderForm = {
    supplier: string;
    due_date: string;
    notes: string;
};

const LABEL_CLS = "block uppercase text-[10px] font-extrabold text-muted-foreground mb-1";
const INPUT_CLS = "border-border shadow-none h-9 text-sm focus-visible:ring-1 focus-visible:ring-primary/40";

export function RFQCreateDialog({ open, onClose, onSave }: Props) {
    const { register, handleSubmit, reset, formState: { errors } } = useForm<HeaderForm>({
        defaultValues: { supplier: "", due_date: "", notes: "" },
    });

    const [items, setItems] = useState<RFQItem[]>([]);
    const [itemErr, setItemErr] = useState("");

    // RM picker state
    const { options: rmOpts, isLoading: rmLoading, search: rmSearch, setSearch: setRmSearch } = useRMPicker({ take: 200 });
    const [selRmId, setSelRmId] = useState<number | "">("");
    const [selQty, setSelQty] = useState("1");
    const [selNotes, setSelNotes] = useState("");

    useEffect(() => {
        if (!open) {
            reset({ supplier: "", due_date: "", notes: "" });
            setItems([]);
            setItemErr("");
            setSelRmId("");
            setSelQty("1");
            setSelNotes("");
            setRmSearch("");
        }
    }, [open, reset, setRmSearch]);

    function addItem() {
        if (!selRmId) { setItemErr("Pilih bahan baku terlebih dahulu."); return; }
        const rm = rmOpts.find((r) => r.id === selRmId);
        if (!rm) return;
        const qty = parseFloat(selQty);
        if (!qty || qty <= 0) { setItemErr("Qty harus > 0."); return; }
        setItemErr("");
        setItems((prev) => [
            ...prev,
            {
                id: genId(),
                rm_id: rm.id,
                rm_name: rm.name,
                rm_unit: rm.unit_raw_material.name,
                qty,
                uom: rm.unit_raw_material.name,
                notes: selNotes,
            },
        ]);
        setSelRmId("");
        setSelQty("1");
        setSelNotes("");
    }

    function removeItem(id: string) {
        setItems((prev) => prev.filter((i) => i.id !== id));
    }

    const onSubmit = handleSubmit((data) => {
        if (items.length === 0) { setItemErr("Tambahkan minimal 1 item."); return; }
        onSave({ ...data, items });
    });

    return (
        <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
            <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
                <DialogHeader>
                    <DialogTitle className="text-sm font-extrabold uppercase">Buat RFQ</DialogTitle>
                </DialogHeader>

                <form onSubmit={onSubmit} className="space-y-4">
                    {/* Header fields */}
                    <div className="grid grid-cols-2 gap-4">
                        <div>
                            <label className={LABEL_CLS}>Supplier <span className="text-red-500">*</span></label>
                            <Input {...register("supplier", { required: "Wajib diisi" })} className={cn(INPUT_CLS, errors.supplier && "border-red-500")} placeholder="Nama supplier..." />
                            {errors.supplier && <p className="text-red-500 text-xs mt-1">{errors.supplier.message}</p>}
                        </div>
                        <div>
                            <label className={LABEL_CLS}>Batas Penawaran <span className="text-red-500">*</span></label>
                            <Input type="date" {...register("due_date", { required: "Wajib diisi" })} className={cn(INPUT_CLS, errors.due_date && "border-red-500")} />
                            {errors.due_date && <p className="text-red-500 text-xs mt-1">{errors.due_date.message}</p>}
                        </div>
                    </div>
                    <div>
                        <label className={LABEL_CLS}>Catatan</label>
                        <Textarea {...register("notes")} rows={2} className="border-border shadow-none text-sm focus-visible:ring-1 focus-visible:ring-primary/40 resize-none" placeholder="Keterangan tambahan..." />
                    </div>

                    {/* Items */}
                    <div>
                        <p className={cn(LABEL_CLS, "mb-2")}>Item Permintaan</p>
                        {items.length > 0 && (
                            <div className="border border-border rounded-md mb-3 overflow-hidden">
                                <table className="w-full text-xs">
                                    <thead className="bg-muted/50">
                                        <tr>
                                            <th className="text-left px-3 py-2 font-extrabold uppercase text-[10px] text-muted-foreground">Bahan Baku</th>
                                            <th className="text-right px-3 py-2 font-extrabold uppercase text-[10px] text-muted-foreground">Qty</th>
                                            <th className="text-left px-3 py-2 font-extrabold uppercase text-[10px] text-muted-foreground">UoM</th>
                                            <th className="text-left px-3 py-2 font-extrabold uppercase text-[10px] text-muted-foreground">Catatan</th>
                                            <th className="px-3 py-2 w-8"></th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {items.map((item) => (
                                            <tr key={item.id} className="border-t border-border">
                                                <td className="px-3 py-2 font-medium">{item.rm_name}</td>
                                                <td className="px-3 py-2 text-right font-mono">{item.qty}</td>
                                                <td className="px-3 py-2 text-muted-foreground">{item.uom}</td>
                                                <td className="px-3 py-2 text-muted-foreground">{item.notes || "-"}</td>
                                                <td className="px-3 py-2">
                                                    <button type="button" onClick={() => removeItem(item.id)} className="text-muted-foreground hover:text-red-500 transition-colors">
                                                        <X className="h-3.5 w-3.5" />
                                                    </button>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}

                        {/* Add item row */}
                        <div className="border border-dashed border-border rounded-md p-3 space-y-2">
                            <p className="text-[10px] font-extrabold uppercase text-muted-foreground">Tambah Item</p>
                            <div className="grid grid-cols-[1fr_80px_1fr] gap-2">
                                <div>
                                    <Input
                                        placeholder={rmLoading ? "Memuat..." : "Cari bahan baku..."}
                                        value={rmSearch}
                                        onChange={(e) => setRmSearch(e.target.value)}
                                        className={INPUT_CLS}
                                    />
                                    {rmSearch && rmOpts.length > 0 && !selRmId && (
                                        <div className="mt-1 border border-border rounded-md shadow-sm bg-white max-h-36 overflow-y-auto z-10 relative">
                                            {rmOpts.slice(0, 10).map((rm) => (
                                                <button
                                                    key={rm.id}
                                                    type="button"
                                                    className="w-full text-left px-3 py-1.5 text-xs hover:bg-muted transition-colors"
                                                    onClick={() => { setSelRmId(rm.id); setRmSearch(rm.name); }}
                                                >
                                                    <span className="font-medium">{rm.name}</span>
                                                    <span className="ml-2 text-muted-foreground">{rm.unit_raw_material.name}</span>
                                                </button>
                                            ))}
                                        </div>
                                    )}
                                    {selRmId !== "" && (
                                        <div className="flex items-center gap-1 mt-1">
                                            <span className="text-xs text-emerald-600 font-medium">✓ {rmOpts.find(r => r.id === selRmId)?.name ?? rmSearch}</span>
                                            <button type="button" onClick={() => { setSelRmId(""); setRmSearch(""); }} className="text-muted-foreground hover:text-red-500"><X className="h-3 w-3" /></button>
                                        </div>
                                    )}
                                </div>
                                <Input
                                    type="number"
                                    min="0.01"
                                    step="0.01"
                                    placeholder="Qty"
                                    value={selQty}
                                    onChange={(e) => setSelQty(e.target.value)}
                                    className={cn(INPUT_CLS, "text-right")}
                                />
                                <Input
                                    placeholder="Catatan item (opsional)"
                                    value={selNotes}
                                    onChange={(e) => setSelNotes(e.target.value)}
                                    className={INPUT_CLS}
                                />
                            </div>
                            {itemErr && <p className="text-red-500 text-xs">{itemErr}</p>}
                            <Button type="button" size="sm" variant="outline" onClick={addItem} className="h-8 text-xs">
                                <Plus className="h-3.5 w-3.5 mr-1" />Tambah Item
                            </Button>
                        </div>
                    </div>

                    <DialogFooter>
                        <Button type="button" variant="outline" size="sm" onClick={onClose}>Batal</Button>
                        <Button type="submit" size="sm" className="bg-primary text-primary-foreground">
                            <Trash2 className="h-3.5 w-3.5 mr-1.5 hidden" />
                            Simpan RFQ
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}
