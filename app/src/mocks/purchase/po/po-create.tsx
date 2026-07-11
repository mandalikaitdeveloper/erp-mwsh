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
import type { PO, POItem, RFQ } from "../_types";

type Props = {
    open: boolean;
    onClose: () => void;
    onSave: (data: Omit<PO, "id" | "status" | "created_at" | "ref_no">) => void;
    rfqs: RFQ[]; // QUOTED RFQs for linking
    prefillRfq?: { rfq_id: number; rfq_ref: string; supplier: string } | null;
};

type HeaderForm = {
    supplier: string;
    delivery_date: string;
    notes: string;
};

const LABEL_CLS = "block uppercase text-[10px] font-extrabold text-muted-foreground mb-1";
const INPUT_CLS = "border-border shadow-none h-9 text-sm focus-visible:ring-1 focus-visible:ring-primary/40";

export function POCreateDialog({ open, onClose, onSave, rfqs, prefillRfq }: Props) {
    const { register, handleSubmit, reset, setValue, formState: { errors } } = useForm<HeaderForm>({
        defaultValues: { supplier: "", delivery_date: "", notes: "" },
    });

    const [linkedRfq, setLinkedRfq] = useState<{ rfq_id: number; rfq_ref: string } | null>(null);
    const [items, setItems] = useState<POItem[]>([]);
    const [itemErr, setItemErr] = useState("");

    const { options: rmOpts, isLoading: rmLoading, search: rmSearch, setSearch: setRmSearch } = useRMPicker({ take: 200 });
    const [selRmId, setSelRmId] = useState<number | "">("");
    const [selQty, setSelQty] = useState("1");
    const [selUnitPrice, setSelUnitPrice] = useState("0");
    const [selNotes, setSelNotes] = useState("");

    const quotedRfqs = rfqs.filter((r) => r.status === "QUOTED");

    useEffect(() => {
        if (!open) {
            reset({ supplier: "", delivery_date: "", notes: "" });
            setLinkedRfq(null);
            setItems([]);
            setItemErr("");
            setSelRmId("");
            setSelQty("1");
            setSelUnitPrice("0");
            setSelNotes("");
            setRmSearch("");
        }
    }, [open, reset, setRmSearch]);

    useEffect(() => {
        if (open && prefillRfq) {
            setLinkedRfq({ rfq_id: prefillRfq.rfq_id, rfq_ref: prefillRfq.rfq_ref });
            setValue("supplier", prefillRfq.supplier);
        }
    }, [open, prefillRfq, setValue]);

    function selectRfq(rfq: RFQ) {
        setLinkedRfq({ rfq_id: rfq.id, rfq_ref: rfq.ref_no });
        setValue("supplier", rfq.supplier);
        // Pre-fill items from RFQ
        setItems(
            rfq.items.map((item) => ({
                id: genId(),
                rm_id: item.rm_id,
                rm_name: item.rm_name,
                rm_unit: item.rm_unit,
                qty: item.qty,
                unit_price: 0,
                uom: item.uom,
                received_qty: 0,
                notes: item.notes,
            })),
        );
    }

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
                unit_price: parseFloat(selUnitPrice) || 0,
                uom: rm.unit_raw_material.name,
                received_qty: 0,
                notes: selNotes,
            },
        ]);
        setSelRmId("");
        setSelQty("1");
        setSelUnitPrice("0");
        setSelNotes("");
        setRmSearch("");
    }

    function removeItem(id: string) {
        setItems((prev) => prev.filter((i) => i.id !== id));
    }

    function updateItemPrice(id: string, unit_price: number) {
        setItems((prev) => prev.map((i) => (i.id === id ? { ...i, unit_price } : i)));
    }

    const onSubmit = handleSubmit((data) => {
        if (items.length === 0) { setItemErr("Tambahkan minimal 1 item."); return; }
        onSave({
            ...data,
            rfq_id: linkedRfq?.rfq_id ?? null,
            rfq_ref: linkedRfq?.rfq_ref ?? null,
            items,
        });
    });

    return (
        <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
            <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
                <DialogHeader>
                    <DialogTitle className="text-sm font-extrabold uppercase">Buat Purchase Order</DialogTitle>
                </DialogHeader>

                <form onSubmit={onSubmit} className="space-y-4">
                    {/* Link RFQ */}
                    {quotedRfqs.length > 0 && (
                        <div>
                            <label className={LABEL_CLS}>Link ke RFQ (opsional)</label>
                            <div className="flex gap-2 flex-wrap">
                                {linkedRfq ? (
                                    <div className="flex items-center gap-2 border border-emerald-200 bg-emerald-50 rounded px-3 py-1.5 text-xs">
                                        <span className="font-mono font-bold text-emerald-700">{linkedRfq.rfq_ref}</span>
                                        <button type="button" onClick={() => setLinkedRfq(null)} className="text-muted-foreground hover:text-red-500"><X className="h-3 w-3" /></button>
                                    </div>
                                ) : (
                                    quotedRfqs.map((r) => (
                                        <button
                                            key={r.id}
                                            type="button"
                                            onClick={() => selectRfq(r)}
                                            className="border border-border rounded px-3 py-1.5 text-xs font-mono font-bold hover:border-primary hover:bg-primary/5 transition-colors"
                                        >
                                            {r.ref_no}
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
                            <label className={LABEL_CLS}>Target Pengiriman <span className="text-red-500">*</span></label>
                            <Input type="date" {...register("delivery_date", { required: "Wajib diisi" })} className={cn(INPUT_CLS, errors.delivery_date && "border-red-500")} />
                            {errors.delivery_date && <p className="text-red-500 text-xs mt-1">{errors.delivery_date.message}</p>}
                        </div>
                    </div>
                    <div>
                        <label className={LABEL_CLS}>Catatan</label>
                        <Textarea {...register("notes")} rows={2} className="border-border shadow-none text-sm focus-visible:ring-1 focus-visible:ring-primary/40 resize-none" placeholder="Keterangan tambahan..." />
                    </div>

                    {/* Items */}
                    <div>
                        <p className={cn(LABEL_CLS, "mb-2")}>Item PO</p>
                        {items.length > 0 && (
                            <div className="border border-border rounded-md mb-3 overflow-hidden">
                                <table className="w-full text-xs">
                                    <thead className="bg-muted/50">
                                        <tr>
                                            <th className="text-left px-3 py-2 font-extrabold uppercase text-[10px] text-muted-foreground">Bahan Baku</th>
                                            <th className="text-right px-3 py-2 font-extrabold uppercase text-[10px] text-muted-foreground">Qty</th>
                                            <th className="text-left px-3 py-2 font-extrabold uppercase text-[10px] text-muted-foreground">UoM</th>
                                            <th className="text-right px-3 py-2 font-extrabold uppercase text-[10px] text-muted-foreground">Harga/Unit (Rp)</th>
                                            <th className="px-3 py-2 w-8"></th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {items.map((item) => (
                                            <tr key={item.id} className="border-t border-border">
                                                <td className="px-3 py-2 font-medium">{item.rm_name}</td>
                                                <td className="px-3 py-2 text-right font-mono">{item.qty}</td>
                                                <td className="px-3 py-2 text-muted-foreground">{item.uom}</td>
                                                <td className="px-3 py-2">
                                                    <Input
                                                        type="number"
                                                        min="0"
                                                        value={item.unit_price}
                                                        onChange={(e) => updateItemPrice(item.id, parseFloat(e.target.value) || 0)}
                                                        className="h-7 text-xs text-right border-border"
                                                    />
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
                            <div className="grid grid-cols-[1fr_70px_100px] gap-2">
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
                                <Input type="number" min="0.01" step="0.01" placeholder="Qty" value={selQty} onChange={(e) => setSelQty(e.target.value)} className={cn(INPUT_CLS, "text-right")} />
                                <Input type="number" min="0" placeholder="Harga/unit" value={selUnitPrice} onChange={(e) => setSelUnitPrice(e.target.value)} className={cn(INPUT_CLS, "text-right")} />
                            </div>
                            <Input placeholder="Catatan item (opsional)" value={selNotes} onChange={(e) => setSelNotes(e.target.value)} className={INPUT_CLS} />
                            {itemErr && <p className="text-red-500 text-xs">{itemErr}</p>}
                            <Button type="button" size="sm" variant="outline" onClick={addItem} className="h-8 text-xs">
                                <Plus className="h-3.5 w-3.5 mr-1" />Tambah Item
                            </Button>
                        </div>
                    </div>

                    <DialogFooter>
                        <Button type="button" variant="outline" size="sm" onClick={onClose}>Batal</Button>
                        <Button type="submit" size="sm" className="bg-primary text-primary-foreground">Simpan PO</Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}
