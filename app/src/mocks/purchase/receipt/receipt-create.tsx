import { useState, useEffect } from "react";
import { useForm } from "react-hook-form";
import { Plus, X } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { useRMPicker } from "@/features/master/rm/use.rm-picker";
import { genId } from "@/lib/mock";
import type { Receipt, ReceiptItem, PO } from "../_types";

type Props = {
    open: boolean;
    onClose: () => void;
    onSave: (data: Omit<Receipt, "id" | "status" | "created_at" | "ref_no">) => void;
    pos: PO[];
    prefillPo?: { po_id: number; po_ref: string; supplier: string } | null;
};

type HeaderForm = {
    supplier: string;
    received_date: string;
    notes: string;
};

const LABEL_CLS = "block uppercase text-[10px] font-extrabold text-muted-foreground mb-1";
const INPUT_CLS = "border-border shadow-none h-9 text-sm focus-visible:ring-1 focus-visible:ring-primary/40";

export function ReceiptCreateDialog({ open, onClose, onSave, pos, prefillPo }: Props) {
    const { register, handleSubmit, reset, setValue, formState: { errors } } = useForm<HeaderForm>({
        defaultValues: { supplier: "", received_date: "", notes: "" },
    });

    const [linkedPo, setLinkedPo] = useState<{ po_id: number; po_ref: string } | null>(null);
    const [items, setItems] = useState<ReceiptItem[]>([]);
    const [itemErr, setItemErr] = useState("");

    const { options: rmOpts, isLoading: rmLoading, search: rmSearch, setSearch: setRmSearch } = useRMPicker({ take: 200 });
    const [selRmId, setSelRmId] = useState<number | "">("");
    const [selExpQty, setSelExpQty] = useState("0");
    const [selRecQty, setSelRecQty] = useState("0");
    const [selBatch, setSelBatch] = useState("");
    const [selNotes, setSelNotes] = useState("");

    const activePOs = pos.filter((p) => p.status === "CONFIRMED" || p.status === "PARTIAL");

    useEffect(() => {
        if (!open) {
            reset({ supplier: "", received_date: "", notes: "" });
            setLinkedPo(null);
            setItems([]);
            setItemErr("");
            setSelRmId("");
            setSelExpQty("0");
            setSelRecQty("0");
            setSelBatch("");
            setSelNotes("");
            setRmSearch("");
        }
    }, [open, reset, setRmSearch]);

    useEffect(() => {
        if (open && prefillPo) {
            setLinkedPo({ po_id: prefillPo.po_id, po_ref: prefillPo.po_ref });
            setValue("supplier", prefillPo.supplier);
            // Pre-fill items from PO
            const po = pos.find((p) => p.id === prefillPo.po_id);
            if (po) {
                setItems(
                    po.items.map((item) => ({
                        id: genId(),
                        rm_id: item.rm_id,
                        rm_name: item.rm_name,
                        rm_unit: item.rm_unit,
                        expected_qty: item.qty,
                        received_qty: 0,
                        batch_no: "",
                        notes: item.notes,
                    })),
                );
            }
        }
    }, [open, prefillPo, pos, setValue]);

    function selectPO(po: PO) {
        setLinkedPo({ po_id: po.id, po_ref: po.ref_no });
        setValue("supplier", po.supplier);
        setItems(
            po.items.map((item) => ({
                id: genId(),
                rm_id: item.rm_id,
                rm_name: item.rm_name,
                rm_unit: item.rm_unit,
                expected_qty: item.qty,
                received_qty: 0,
                batch_no: "",
                notes: item.notes,
            })),
        );
    }

    function addItem() {
        if (!selRmId) { setItemErr("Pilih bahan baku terlebih dahulu."); return; }
        const rm = rmOpts.find((r) => r.id === selRmId);
        if (!rm) return;
        setItemErr("");
        setItems((prev) => [
            ...prev,
            {
                id: genId(),
                rm_id: rm.id,
                rm_name: rm.name,
                rm_unit: rm.unit_raw_material.name,
                expected_qty: parseFloat(selExpQty) || 0,
                received_qty: parseFloat(selRecQty) || 0,
                batch_no: selBatch,
                notes: selNotes,
            },
        ]);
        setSelRmId("");
        setSelExpQty("0");
        setSelRecQty("0");
        setSelBatch("");
        setSelNotes("");
        setRmSearch("");
    }

    function removeItem(id: string) {
        setItems((prev) => prev.filter((i) => i.id !== id));
    }

    function updateRecQty(id: string, received_qty: number) {
        setItems((prev) => prev.map((i) => (i.id === id ? { ...i, received_qty } : i)));
    }

    function updateBatch(id: string, batch_no: string) {
        setItems((prev) => prev.map((i) => (i.id === id ? { ...i, batch_no } : i)));
    }

    const onSubmit = handleSubmit((data) => {
        if (items.length === 0) { setItemErr("Tambahkan minimal 1 item."); return; }
        onSave({ ...data, po_id: linkedPo?.po_id ?? null, po_ref: linkedPo?.po_ref ?? null, items });
    });

    return (
        <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
            <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
                <DialogHeader>
                    <DialogTitle className="text-sm font-extrabold uppercase">Catat Penerimaan Barang</DialogTitle>
                </DialogHeader>

                <form onSubmit={onSubmit} className="space-y-4">
                    {/* Link PO */}
                    {activePOs.length > 0 && (
                        <div>
                            <label className={LABEL_CLS}>Link ke PO (opsional)</label>
                            <div className="flex gap-2 flex-wrap">
                                {linkedPo ? (
                                    <div className="flex items-center gap-2 border border-emerald-200 bg-emerald-50 rounded px-3 py-1.5 text-xs">
                                        <span className="font-mono font-bold text-emerald-700">{linkedPo.po_ref}</span>
                                        <button type="button" onClick={() => setLinkedPo(null)} className="text-muted-foreground hover:text-red-500"><X className="h-3 w-3" /></button>
                                    </div>
                                ) : (
                                    activePOs.map((p) => (
                                        <button key={p.id} type="button" onClick={() => selectPO(p)} className="border border-border rounded px-3 py-1.5 text-xs font-mono font-bold hover:border-primary hover:bg-primary/5 transition-colors">
                                            {p.ref_no}
                                        </button>
                                    ))
                                )}
                            </div>
                        </div>
                    )}

                    {/* Header */}
                    <div className="grid grid-cols-2 gap-4">
                        <div>
                            <label className={LABEL_CLS}>Supplier <span className="text-red-500">*</span></label>
                            <Input {...register("supplier", { required: "Wajib diisi" })} className={cn(INPUT_CLS, errors.supplier && "border-red-500")} placeholder="Nama supplier..." />
                            {errors.supplier && <p className="text-red-500 text-xs mt-1">{errors.supplier.message}</p>}
                        </div>
                        <div>
                            <label className={LABEL_CLS}>Tanggal Terima <span className="text-red-500">*</span></label>
                            <Input type="date" {...register("received_date", { required: "Wajib diisi" })} className={cn(INPUT_CLS, errors.received_date && "border-red-500")} />
                            {errors.received_date && <p className="text-red-500 text-xs mt-1">{errors.received_date.message}</p>}
                        </div>
                    </div>
                    <div>
                        <label className={LABEL_CLS}>Catatan</label>
                        <Textarea {...register("notes")} rows={2} className="border-border shadow-none text-sm focus-visible:ring-1 focus-visible:ring-primary/40 resize-none" placeholder="Keterangan tambahan..." />
                    </div>

                    {/* Items */}
                    <div>
                        <p className={cn(LABEL_CLS, "mb-2")}>Item Penerimaan</p>
                        {items.length > 0 && (
                            <div className="border border-border rounded-md mb-3 overflow-hidden">
                                <table className="w-full text-xs">
                                    <thead className="bg-muted/50">
                                        <tr>
                                            <th className="text-left px-3 py-2 font-extrabold uppercase text-[10px] text-muted-foreground">Bahan Baku</th>
                                            <th className="text-right px-3 py-2 font-extrabold uppercase text-[10px] text-muted-foreground">Exp. Qty</th>
                                            <th className="text-right px-3 py-2 font-extrabold uppercase text-[10px] text-muted-foreground">Qty Terima</th>
                                            <th className="text-left px-3 py-2 font-extrabold uppercase text-[10px] text-muted-foreground">Batch No.</th>
                                            <th className="px-3 py-2 w-8"></th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {items.map((item) => (
                                            <tr key={item.id} className="border-t border-border">
                                                <td className="px-3 py-2 font-medium">{item.rm_name}</td>
                                                <td className="px-3 py-2 text-right font-mono text-muted-foreground">{item.expected_qty}</td>
                                                <td className="px-3 py-2">
                                                    <Input type="number" min="0" step="0.01" value={item.received_qty} onChange={(e) => updateRecQty(item.id, parseFloat(e.target.value) || 0)} className="h-7 text-xs text-right border-border" />
                                                </td>
                                                <td className="px-3 py-2">
                                                    <Input value={item.batch_no} onChange={(e) => updateBatch(item.id, e.target.value)} placeholder="Batch..." className="h-7 text-xs border-border" />
                                                </td>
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

                        <div className="border border-dashed border-border rounded-md p-3 space-y-2">
                            <p className="text-[10px] font-extrabold uppercase text-muted-foreground">Tambah Item</p>
                            <div className="grid grid-cols-[1fr_80px_80px_100px] gap-2">
                                <div>
                                    <Input placeholder={rmLoading ? "Memuat..." : "Cari bahan baku..."} value={rmSearch} onChange={(e) => setRmSearch(e.target.value)} className={INPUT_CLS} />
                                    {rmSearch && rmOpts.length > 0 && !selRmId && (
                                        <div className="mt-1 border border-border rounded-md shadow-sm bg-white max-h-36 overflow-y-auto z-10 relative">
                                            {rmOpts.slice(0, 10).map((rm) => (
                                                <button key={rm.id} type="button" className="w-full text-left px-3 py-1.5 text-xs hover:bg-muted transition-colors" onClick={() => { setSelRmId(rm.id); setRmSearch(rm.name); }}>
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
                                <Input type="number" min="0" placeholder="Exp." value={selExpQty} onChange={(e) => setSelExpQty(e.target.value)} className={cn(INPUT_CLS, "text-right")} />
                                <Input type="number" min="0" placeholder="Terima" value={selRecQty} onChange={(e) => setSelRecQty(e.target.value)} className={cn(INPUT_CLS, "text-right")} />
                                <Input placeholder="Batch No." value={selBatch} onChange={(e) => setSelBatch(e.target.value)} className={INPUT_CLS} />
                            </div>
                            {itemErr && <p className="text-red-500 text-xs">{itemErr}</p>}
                            <Button type="button" size="sm" variant="outline" onClick={addItem} className="h-8 text-xs">
                                <Plus className="h-3.5 w-3.5 mr-1" />Tambah Item
                            </Button>
                        </div>
                    </div>

                    <DialogFooter>
                        <Button type="button" variant="outline" size="sm" onClick={onClose}>Batal</Button>
                        <Button type="submit" size="sm" className="bg-primary text-primary-foreground">Simpan Penerimaan</Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}
