import { useState, useMemo } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Plus, Trash2, ChevronDown, ChevronRight } from "lucide-react";
import { useForm, useFieldArray } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Form } from "@/components/ui/form/main";
import { InputForm } from "@/components/ui/form/input";
import { SelectForm } from "@/components/ui/form/select";
import { TextareaForm } from "@/components/ui/form/text.area";
import { DataTable } from "@/components/ui/table/data";
import { usePageTitle } from "@/components/providers/page-title";
import { cn } from "@/lib/utils";
import type { ColumnDef } from "@tanstack/react-table";
import { useLocalStore, nextRefNo, MOCK_FG_PRODUCTS, MOCK_FG_WAREHOUSES, MOCK_OUTLETS } from "@/lib/mock";

export const Route = createFileRoute("/(application)/inventory/return/")({ component: ReturnPage });

type ReturnStatus = "PENDING" | "ACCEPTED" | "REJECTED";
type Condition = "GOOD" | "DAMAGED";
interface ReturnLine { fg_id: number; fg_code: string; fg_name: string; qty: number; condition: Condition; }
interface ReturnItem { id: number; ref_no: string; outlet_id: number; outlet_code: string; outlet_name: string; do_ref_no: string | null; destination_location_id: number; destination_location_code: string; destination_location_name: string; status: ReturnStatus; reason: string; items: ReturnLine[]; total_skus: number; total_qty: number; created_by: string; created_at: Date; resolved_at: Date | null; }

const INITIAL: ReturnItem[] = [
    { id: 1, ref_no: "RTN-2026-0002", outlet_id: 1, outlet_code: "OTL_JAKARTA_1", outlet_name: "Toko Jakarta Pusat", do_ref_no: "DO-2026-0005", destination_location_id: 1, destination_location_code: "WH_FG_MAIN", destination_location_name: "Gudang FG Utama", status: "PENDING", reason: "Produk mendekati expired", total_skus: 2, total_qty: 30, created_by: "OTL_JAKARTA_1", created_at: new Date("2026-05-30T09:00:00"), resolved_at: null, items: [{ fg_id: 1, fg_code: "RSKF-001-60ML", fg_name: "Rosé Skincare Face Serum 60ml", qty: 20, condition: "GOOD" }, { fg_id: 3, fg_code: "RSKF-003-15ML", fg_name: "Rosé Skincare Eye Cream 15ml", qty: 10, condition: "GOOD" }] },
    { id: 2, ref_no: "RTN-2026-0001", outlet_id: 3, outlet_code: "OTL_SURABAYA_1", outlet_name: "Toko Surabaya Raya", do_ref_no: null, destination_location_id: 2, destination_location_code: "WH_FG_2", destination_location_name: "Gudang FG Cadangan", status: "ACCEPTED", reason: "Overstock — stok terlalu banyak", total_skus: 1, total_qty: 50, created_by: "OTL_SURABAYA_1", created_at: new Date("2026-05-26T10:00:00"), resolved_at: new Date("2026-05-27T09:00:00"), items: [{ fg_id: 4, fg_code: "RSKF-004-50ML", fg_name: "Rosé Skincare Moisturizer 50ml", qty: 50, condition: "GOOD" }] },
];

const STATUS_CFG: Record<ReturnStatus, { label: string; cls: string }> = {
    PENDING: { label: "Menunggu", cls: "bg-amber-50 text-amber-700 border-amber-200" },
    ACCEPTED: { label: "Diterima", cls: "bg-emerald-50 text-emerald-700 border-emerald-200" },
    REJECTED: { label: "Ditolak", cls: "bg-red-50 text-red-700 border-red-200" },
};
const COND_CFG: Record<Condition, { label: string; cls: string }> = {
    GOOD: { label: "Baik", cls: "text-emerald-600" },
    DAMAGED: { label: "Rusak", cls: "text-red-600" },
};

const ItemSchema = z.object({ fg_id: z.number().int().positive("Pilih produk"), qty: z.coerce.number().int().positive("Qty > 0"), condition: z.enum(["GOOD", "DAMAGED"]) });
const CreateSchema = z.object({
    outlet_id: z.number({ error: "Pilih outlet" }).int().positive(),
    destination_location_id: z.number({ error: "Pilih gudang tujuan" }).int().positive(),
    do_ref_no: z.string().max(50).optional(),
    reason: z.string().min(5, "Min 5 karakter").max(500),
    items: z.array(ItemSchema).min(1, "Minimal 1 item"),
});
type CreateDTO = z.infer<typeof CreateSchema>;

type Tab = "ALL" | ReturnStatus;
const TABS: { key: Tab; label: string }[] = [{ key: "ALL", label: "Semua" }, { key: "PENDING", label: "Menunggu" }, { key: "ACCEPTED", label: "Diterima" }, { key: "REJECTED", label: "Ditolak" }];

function ReturnPage() {
    usePageTitle("Retur dari Outlet");
    const { items, create, update, remove } = useLocalStore("return", INITIAL);
    const [tab, setTab] = useState<Tab>("ALL");
    const [expanded, setExpanded] = useState<Set<number>>(new Set());
    const [createOpen, setCreateOpen] = useState(false);
    const [resolveTarget, setResolveTarget] = useState<{ item: ReturnItem; next: "ACCEPTED" | "REJECTED" } | null>(null);

    const filtered = useMemo(() => tab === "ALL" ? items : items.filter(r => r.status === tab), [items, tab]);
    const toggle = (id: number) => setExpanded(p => { const n = new Set(p); n.has(id) ? n.delete(id) : n.add(id); return n; });

    const form = useForm<z.input<typeof CreateSchema>, any, CreateDTO>({ resolver: zodResolver(CreateSchema), defaultValues: { items: [{ fg_id: 0, qty: 0, condition: "GOOD" }] } });
    const { fields, append, remove: removeField } = useFieldArray({ control: form.control, name: "items" });

    const handleCreate = (d: CreateDTO) => {
        const outlet = MOCK_OUTLETS.find(o => o.id === d.outlet_id)!;
        const dest = MOCK_FG_WAREHOUSES.find(w => w.id === d.destination_location_id)!;
        const lines: ReturnLine[] = d.items.map(it => { const fg = MOCK_FG_PRODUCTS.find(f => f.id === it.fg_id)!; return { fg_id: fg.id, fg_code: fg.code, fg_name: fg.name, qty: it.qty, condition: it.condition }; });
        create({ ref_no: nextRefNo("RTN", items), outlet_id: outlet.id, outlet_code: outlet.code, outlet_name: outlet.name, do_ref_no: d.do_ref_no || null, destination_location_id: dest.id, destination_location_code: dest.code, destination_location_name: dest.name, status: "PENDING", reason: d.reason, items: lines, total_skus: lines.length, total_qty: lines.reduce((s, l) => s + l.qty, 0), created_by: "admin", created_at: new Date(), resolved_at: null });
        form.reset({ items: [{ fg_id: 0, qty: 0, condition: "GOOD" }] });
        setCreateOpen(false);
    };

    const fgOptions = MOCK_FG_PRODUCTS.map(f => ({ value: f.id, label: `${f.code} — ${f.name}` }));
    const condOptions = [{ value: "GOOD", label: "Baik (GOOD)" }, { value: "DAMAGED", label: "Rusak (DAMAGED)" }];

    const columns = useMemo((): ColumnDef<ReturnItem>[] => [
        { id: "x", size: 32, cell: ({ row }) => <button onClick={() => toggle(row.original.id)} className="p-1 text-muted-foreground hover:text-foreground">{expanded.has(row.original.id) ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}</button> },
        { id: "ref", header: () => <span className="text-[9px] font-black uppercase">REF NO</span>, cell: ({ row }) => <div><span className="font-mono text-xs font-bold">{row.original.ref_no}</span>{row.original.do_ref_no && <p className="font-mono text-[10px] text-muted-foreground">DO: {row.original.do_ref_no}</p>}</div> },
        {
            id: "outlet", header: () => <span className="text-[9px] font-black uppercase">OUTLET</span>, cell: ({ row }) => (
                <div>
                    <p className="text-sm font-bold">{row.original.outlet_name}</p>
                    <p className="font-mono text-[10px] text-muted-foreground">{row.original.outlet_code}</p>
                    {expanded.has(row.original.id) && (
                        <div className="mt-2 border-t border-border pt-2 flex flex-col gap-1">
                            <p className="text-[10px] text-muted-foreground"><span className="font-bold text-foreground">Tujuan:</span> {row.original.destination_location_code}</p>
                            {row.original.items.map(it => (
                                <div key={it.fg_id} className="flex items-center gap-2 text-[10px]">
                                    <span className="font-mono font-bold">{it.fg_code}</span><span className="text-muted-foreground flex-1 truncate">{it.fg_name}</span>
                                    <span className="font-mono font-bold">×{it.qty}</span>
                                    <span className={cn("font-bold", COND_CFG[it.condition].cls)}>{COND_CFG[it.condition].label}</span>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            )
        },
        { id: "reason", header: () => <span className="text-[9px] font-black uppercase">ALASAN</span>, cell: ({ row }) => <span className="text-xs text-muted-foreground max-w-[160px] truncate block">{row.original.reason}</span> },
        { id: "summary", header: () => <span className="text-[9px] font-black uppercase">SKU / QTY</span>, cell: ({ row }) => <span className="font-mono text-xs"><span className="font-bold">{row.original.total_skus} SKU</span><span className="text-muted-foreground"> / {row.original.total_qty}</span></span> },
        { id: "status", header: () => <span className="text-[9px] font-black uppercase">STATUS</span>, cell: ({ row }) => { const c = STATUS_CFG[row.original.status]; return <span className={cn("px-2 py-0.5 rounded text-[10px] font-bold border", c.cls)}>{c.label}</span>; } },
        { id: "meta", header: () => <span className="text-[9px] font-black uppercase">DIBUAT</span>, cell: ({ row }) => <div><p className="text-xs font-medium">{row.original.created_by}</p><p className="text-[10px] text-muted-foreground">{new Date(row.original.created_at).toLocaleDateString("id-ID")}</p></div> },
        {
            id: "actions", header: () => <span className="text-[9px] font-black uppercase">AKSI</span>, cell: ({ row }) => {
                const s = row.original.status;
                return (
                    <div className="flex gap-1">
                        {s === "PENDING" && <Button variant="outline" size="sm" className="h-7 text-[10px] py-0 px-2 font-bold text-emerald-600 hover:bg-emerald-50 border-emerald-200" onClick={() => setResolveTarget({ item: row.original, next: "ACCEPTED" })}>Terima</Button>}
                        {s === "PENDING" && <Button variant="outline" size="sm" className="h-7 text-[10px] py-0 px-2 font-bold text-red-600 hover:bg-red-50 border-red-200" onClick={() => setResolveTarget({ item: row.original, next: "REJECTED" })}>Tolak</Button>}
                        {s === "PENDING" && <Button variant="outline" size="sm" className="h-7 w-7 p-0 text-destructive hover:bg-destructive/10 border-destructive/30" onClick={() => remove(row.original.id)}><Trash2 className="h-3.5 w-3.5" /></Button>}
                    </div>
                );
            }
        },
    ], [expanded, items]);

    return (
        <div className="flex flex-col gap-5">
            <div className="flex flex-col gap-1 md:flex-row md:items-center md:justify-between">
                <div>
                    <h1 className="text-2xl font-bold tracking-tight bg-linear-to-r from-primary to-primary/60 bg-clip-text text-transparent">Retur dari Outlet</h1>
                    <p className="text-sm text-muted-foreground font-medium">Pengembalian Finish Goods dari outlet ke gudang.</p>
                </div>
                <Button size="sm" className="font-bold bg-primary hover:bg-primary/90 text-primary-foreground" onClick={() => setCreateOpen(true)}><Plus className="h-4 w-4 mr-2" />Buat Retur</Button>
            </div>

            <div className="grid grid-cols-3 gap-4">
                {[
                    { label: "Menunggu Proses", value: items.filter(r => r.status === "PENDING").length, cls: "text-amber-600" },
                    { label: "Diterima", value: items.filter(r => r.status === "ACCEPTED").length, cls: "text-emerald-600" },
                    { label: "Ditolak", value: items.filter(r => r.status === "REJECTED").length, cls: "text-red-600" },
                ].map(s => <Card key={s.label} className="rounded-md border-border shadow-none"><CardContent className="p-4"><p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">{s.label}</p><p className={cn("text-2xl font-black mt-1", s.cls)}>{s.value}</p></CardContent></Card>)}
            </div>

            <Card className="rounded-md border-border shadow-none">
                <CardHeader className="p-4 md:p-6"><div className="flex gap-2">{TABS.map(t => <Button key={t.key} variant={tab === t.key ? "default" : "outline"} size="sm" className={cn("h-8 text-[10px] font-black uppercase tracking-widest shadow-none", tab === t.key && "bg-primary text-primary-foreground")} onClick={() => setTab(t.key)}>{t.label}</Button>)}</div></CardHeader>
                <CardContent className="p-6 border-t border-border">
                    <DataTable tableId="return-table" columns={columns} data={filtered} page={1} pageSize={25} total={filtered.length} onPageChange={() => {}} onPageSizeChange={() => {}} getRowId={(r: ReturnItem) => String(r.id)} />
                </CardContent>
            </Card>

            {/* Create dialog */}
            <Dialog open={createOpen} onOpenChange={v => { if (!v) { form.reset({ items: [{ fg_id: 0, qty: 0, condition: "GOOD" }] }); setCreateOpen(false); } }}>
                <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
                    <DialogHeader><DialogTitle>Buat Retur Baru</DialogTitle></DialogHeader>
                    <Form methods={form} onSubmit={form.handleSubmit(handleCreate)}>
                        <div className="flex flex-col gap-3 py-2">
                            <SelectForm required control={form.control} name="outlet_id" label="OUTLET ASAL" placeholder="Pilih outlet..." canSearching options={MOCK_OUTLETS.map(o => ({ value: o.id, label: `${o.code} — ${o.name}` }))} error={form.formState.errors.outlet_id} />
                            <SelectForm required control={form.control} name="destination_location_id" label="GUDANG TUJUAN" placeholder="Pilih gudang..." options={MOCK_FG_WAREHOUSES.map(w => ({ value: w.id, label: `${w.code} — ${w.name}` }))} error={form.formState.errors.destination_location_id} />
                            <InputForm control={form.control} name="do_ref_no" label="REF NO DO (opsional)" placeholder="DO-2026-XXXX" error={form.formState.errors.do_ref_no} />
                            <TextareaForm required control={form.control} name="reason" label="ALASAN" placeholder="Jelaskan alasan retur..." maxLength={500} />
                            <div className="flex flex-col gap-2">
                                <label className="uppercase text-[10px] font-extrabold text-muted-foreground">ITEM <span className="text-destructive">*</span></label>
                                {fields.map((field, idx) => (
                                    <div key={field.id} className="flex gap-2 items-start">
                                        <div className="flex-1"><SelectForm control={form.control} name={`items.${idx}.fg_id`} placeholder="Produk..." canSearching options={fgOptions} error={form.formState.errors.items?.[idx]?.fg_id} /></div>
                                        <div className="w-20"><InputForm control={form.control} name={`items.${idx}.qty`} type="number" placeholder="Qty" error={form.formState.errors.items?.[idx]?.qty} /></div>
                                        <div className="w-32"><SelectForm control={form.control} name={`items.${idx}.condition`} options={condOptions} error={form.formState.errors.items?.[idx]?.condition} /></div>
                                        {fields.length > 1 && <Button type="button" variant="outline" size="sm" className="h-9 w-9 p-0 text-destructive border-destructive/30" onClick={() => removeField(idx)}><Trash2 className="h-3.5 w-3.5" /></Button>}
                                    </div>
                                ))}
                                <Button type="button" variant="outline" size="sm" className="w-fit font-bold text-primary border-primary/30 hover:bg-primary/5" onClick={() => append({ fg_id: 0, qty: 0, condition: "GOOD" })}><Plus className="h-3.5 w-3.5 mr-1" />Tambah Item</Button>
                            </div>
                        </div>
                        <DialogFooter className="mt-4 gap-2 sm:gap-0">
                            <Button variant="outline" size="sm" type="button" onClick={() => { form.reset({ items: [{ fg_id: 0, qty: 0, condition: "GOOD" }] }); setCreateOpen(false); }}>Batal</Button>
                            <Button size="sm" type="submit" className="font-bold bg-primary hover:bg-primary/90 text-primary-foreground">Simpan</Button>
                        </DialogFooter>
                    </Form>
                </DialogContent>
            </Dialog>

            {/* Resolve dialog */}
            <Dialog open={!!resolveTarget} onOpenChange={v => { if (!v) setResolveTarget(null); }}>
                <DialogContent className="sm:max-w-sm">
                    <DialogHeader><DialogTitle>{resolveTarget?.next === "ACCEPTED" ? "Terima Retur" : "Tolak Retur"}</DialogTitle></DialogHeader>
                    <p className="text-sm text-muted-foreground py-2">
                        {resolveTarget?.next === "ACCEPTED" ? "Stok FG akan bertambah untuk item kondisi GOOD." : "Retur akan ditolak dan tidak ada perubahan stok."}<br />
                        <span className="font-bold text-foreground">{resolveTarget?.item.ref_no}</span> · {resolveTarget?.item.total_qty} unit
                    </p>
                    <DialogFooter className="gap-2 sm:gap-0">
                        <Button variant="outline" size="sm" onClick={() => setResolveTarget(null)}>Batal</Button>
                        <Button size="sm" className={cn("font-bold text-white", resolveTarget?.next === "ACCEPTED" ? "bg-emerald-600 hover:bg-emerald-700" : "bg-red-600 hover:bg-red-700")} onClick={() => { update(resolveTarget!.item.id, { status: resolveTarget!.next, resolved_at: new Date() }); setResolveTarget(null); }}>
                            {resolveTarget?.next === "ACCEPTED" ? "Ya, Terima" : "Ya, Tolak"}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    );
}
