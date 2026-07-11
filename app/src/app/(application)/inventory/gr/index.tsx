import { useState, useMemo } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { CheckCircle2, ChevronDown, ChevronRight, Plus, Trash2 } from "lucide-react";
import { useForm } from "react-hook-form";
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
import { useLocalStore, nextRefNo, MOCK_FG_PRODUCTS, MOCK_FG_WAREHOUSES } from "@/lib/mock";

export const Route = createFileRoute("/(application)/inventory/gr/")({ component: GRPage });

type GRStatus = "PENDING" | "CONFIRMED";
interface GRItem { id: number; ref_no: string; fg_id: number; fg_code: string; fg_name: string; location_id: number; location_code: string; location_name: string; qty: number; batch_no: string | null; notes: string | null; status: GRStatus; created_by: string; created_at: Date; confirmed_at: Date | null; }

const INITIAL: GRItem[] = [
    { id: 1, ref_no: "GR-2026-0003", fg_id: 1, fg_code: "RSKF-001-60ML", fg_name: "Rosé Skincare Face Serum 60ml", location_id: 1, location_code: "WH_FG_MAIN", location_name: "Gudang FG Utama", qty: 500, batch_no: "BCH-240530", notes: null, status: "PENDING", created_by: "admin", created_at: new Date("2026-05-30T08:00:00"), confirmed_at: null },
    { id: 2, ref_no: "GR-2026-0002", fg_id: 2, fg_code: "RSKF-002-30ML", fg_name: "Rosé Skincare Toner 30ml", location_id: 2, location_code: "WH_FG_2", location_name: "Gudang FG Cadangan", qty: 200, batch_no: "BCH-240529", notes: "Produksi malam", status: "PENDING", created_by: "operator1", created_at: new Date("2026-05-29T22:00:00"), confirmed_at: null },
    { id: 3, ref_no: "GR-2026-0001", fg_id: 3, fg_code: "RSKF-003-15ML", fg_name: "Rosé Skincare Eye Cream 15ml", location_id: 1, location_code: "WH_FG_MAIN", location_name: "Gudang FG Utama", qty: 150, batch_no: null, notes: null, status: "CONFIRMED", created_by: "admin", created_at: new Date("2026-05-28T10:00:00"), confirmed_at: new Date("2026-05-28T11:00:00") },
];

const STATUS_CFG: Record<GRStatus, { label: string; cls: string }> = {
    PENDING: { label: "Menunggu", cls: "bg-amber-50 text-amber-700 border-amber-200" },
    CONFIRMED: { label: "Dikonfirmasi", cls: "bg-emerald-50 text-emerald-700 border-emerald-200" },
};

const CreateSchema = z.object({
    fg_id: z.number({ error: "Pilih produk" }).int().positive(),
    location_id: z.number({ error: "Pilih gudang" }).int().positive(),
    qty: z.coerce.number().int().positive("Qty harus > 0"),
    batch_no: z.string().max(50).optional(),
    notes: z.string().max(255).optional(),
});
type CreateDTO = z.infer<typeof CreateSchema>;

type Tab = "ALL" | GRStatus;

function GRPage() {
    usePageTitle("GR / Hasil FG");
    const { items, create, update, remove } = useLocalStore("gr", INITIAL);
    const [tab, setTab] = useState<Tab>("ALL");
    const [expanded, setExpanded] = useState<Set<number>>(new Set());
    const [createOpen, setCreateOpen] = useState(false);
    const [confirmTarget, setConfirmTarget] = useState<GRItem | null>(null);
    const [deleteTarget, setDeleteTarget] = useState<GRItem | null>(null);

    const filtered = useMemo(() => tab === "ALL" ? items : items.filter(r => r.status === tab), [items, tab]);
    const toggle = (id: number) => setExpanded(p => { const n = new Set(p); n.has(id) ? n.delete(id) : n.add(id); return n; });

    const form = useForm<z.input<typeof CreateSchema>, any, CreateDTO>({ resolver: zodResolver(CreateSchema) });

    const handleCreate = (d: CreateDTO) => {
        const fg = MOCK_FG_PRODUCTS.find(f => f.id === d.fg_id)!;
        const wh = MOCK_FG_WAREHOUSES.find(w => w.id === d.location_id)!;
        create({ ref_no: nextRefNo("GR", items), fg_id: fg.id, fg_code: fg.code, fg_name: fg.name, location_id: wh.id, location_code: wh.code, location_name: wh.name, qty: d.qty, batch_no: d.batch_no || null, notes: d.notes || null, status: "PENDING", created_by: "admin", created_at: new Date(), confirmed_at: null });
        form.reset();
        setCreateOpen(false);
    };

    const columns = useMemo((): ColumnDef<GRItem>[] => [
        { id: "x", size: 32, cell: ({ row }) => <button onClick={() => toggle(row.original.id)} className="p-1 text-muted-foreground hover:text-foreground">{expanded.has(row.original.id) ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}</button> },
        { id: "ref", header: () => <span className="text-[9px] font-black uppercase">REF NO</span>, cell: ({ row }) => <span className="font-mono text-xs font-bold">{row.original.ref_no}</span> },
        {
            id: "product", header: () => <span className="text-[9px] font-black uppercase">PRODUK</span>, cell: ({ row }) => (
                <div>
                    <p className="text-sm font-bold">{row.original.fg_name}</p>
                    <p className="font-mono text-[10px] text-muted-foreground">{row.original.fg_code}</p>
                    {expanded.has(row.original.id) && (
                        <div className="mt-2 border-t border-border pt-2 flex flex-col gap-1 text-[10px] text-muted-foreground">
                            <p><span className="font-bold text-foreground">Batch:</span> {row.original.batch_no ?? "—"}</p>
                            {row.original.notes && <p><span className="font-bold text-foreground">Catatan:</span> {row.original.notes}</p>}
                            {row.original.confirmed_at && <p><span className="font-bold text-foreground">Dikonfirmasi:</span> {new Date(row.original.confirmed_at).toLocaleString("id-ID")}</p>}
                        </div>
                    )}
                </div>
            )
        },
        { id: "loc", header: () => <span className="text-[9px] font-black uppercase">GUDANG</span>, cell: ({ row }) => <div><p className="font-mono text-xs font-bold">{row.original.location_code}</p><p className="text-[10px] text-muted-foreground">{row.original.location_name}</p></div> },
        { id: "qty", header: () => <span className="text-[9px] font-black uppercase">QTY</span>, cell: ({ row }) => <span className="font-mono text-sm font-black">{row.original.qty.toLocaleString()}</span> },
        { id: "status", header: () => <span className="text-[9px] font-black uppercase">STATUS</span>, cell: ({ row }) => { const c = STATUS_CFG[row.original.status]; return <span className={cn("px-2 py-0.5 rounded text-[10px] font-bold border", c.cls)}>{c.label}</span>; } },
        { id: "meta", header: () => <span className="text-[9px] font-black uppercase">DIBUAT</span>, cell: ({ row }) => <div><p className="text-xs font-medium">{row.original.created_by}</p><p className="text-[10px] text-muted-foreground">{new Date(row.original.created_at).toLocaleDateString("id-ID")}</p></div> },
        {
            id: "actions", header: () => <span className="text-[9px] font-black uppercase">AKSI</span>, cell: ({ row }) => (
                <div className="flex gap-1">
                    {row.original.status === "PENDING" && <Button variant="outline" size="sm" className="h-7 text-[10px] py-0 px-2 font-bold text-emerald-600 hover:bg-emerald-50 border-emerald-200" onClick={() => setConfirmTarget(row.original)}><CheckCircle2 className="h-3.5 w-3.5 mr-1" />Konfirmasi</Button>}
                    {row.original.status === "PENDING" && <Button variant="outline" size="sm" className="h-7 w-7 p-0 text-destructive hover:bg-destructive/10 border-destructive/30" onClick={() => setDeleteTarget(row.original)}><Trash2 className="h-3.5 w-3.5" /></Button>}
                </div>
            )
        },
    ], [expanded]);

    const TABS: { key: Tab; label: string }[] = [{ key: "ALL", label: "Semua" }, { key: "PENDING", label: "Menunggu" }, { key: "CONFIRMED", label: "Dikonfirmasi" }];

    return (
        <div className="flex flex-col gap-5">
            <div className="flex flex-col gap-1 md:flex-row md:items-center md:justify-between">
                <div>
                    <h1 className="text-2xl font-bold tracking-tight bg-linear-to-r from-primary to-primary/60 bg-clip-text text-transparent">GR / Hasil FG</h1>
                    <p className="text-sm text-muted-foreground font-medium">Penerimaan Finish Goods dari produksi ke gudang.</p>
                </div>
                <Button size="sm" className="font-bold bg-primary hover:bg-primary/90 text-primary-foreground" onClick={() => setCreateOpen(true)}><Plus className="h-4 w-4 mr-2" />Buat GR</Button>
            </div>

            <div className="grid grid-cols-3 gap-4">
                {[
                    { label: "Menunggu Konfirmasi", value: items.filter(r => r.status === "PENDING").length, cls: "text-amber-600" },
                    { label: "Dikonfirmasi", value: items.filter(r => r.status === "CONFIRMED").length, cls: "text-emerald-600" },
                    { label: "Total Qty", value: items.reduce((s, r) => s + r.qty, 0).toLocaleString(), cls: "text-primary" },
                ].map(s => (
                    <Card key={s.label} className="rounded-md border-border shadow-none">
                        <CardContent className="p-4"><p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">{s.label}</p><p className={cn("text-2xl font-black mt-1", s.cls)}>{s.value}</p></CardContent>
                    </Card>
                ))}
            </div>

            <Card className="rounded-md border-border shadow-none">
                <CardHeader className="p-4 md:p-6">
                    <div className="flex gap-2">{TABS.map(t => <Button key={t.key} variant={tab === t.key ? "default" : "outline"} size="sm" className={cn("h-8 text-[10px] font-black uppercase tracking-widest shadow-none", tab === t.key && "bg-primary text-primary-foreground")} onClick={() => setTab(t.key)}>{t.label}</Button>)}</div>
                </CardHeader>
                <CardContent className="p-6 border-t border-border">
                    <DataTable tableId="gr-table" columns={columns} data={filtered} page={1} pageSize={25} total={filtered.length} onPageChange={() => {}} onPageSizeChange={() => {}} getRowId={(r: GRItem) => String(r.id)} />
                </CardContent>
            </Card>

            {/* Create dialog */}
            <Dialog open={createOpen} onOpenChange={v => { if (!v) { form.reset(); setCreateOpen(false); } }}>
                <DialogContent className="sm:max-w-md">
                    <DialogHeader><DialogTitle>Buat GR Baru</DialogTitle></DialogHeader>
                    <Form methods={form} onSubmit={form.handleSubmit(handleCreate)}>
                        <div className="flex flex-col gap-3 py-2">
                            <SelectForm required control={form.control} name="fg_id" label="PRODUK" placeholder="Pilih produk FG..." canSearching options={MOCK_FG_PRODUCTS.map(f => ({ value: f.id, label: `${f.code} — ${f.name}` }))} error={form.formState.errors.fg_id} />
                            <SelectForm required control={form.control} name="location_id" label="GUDANG TUJUAN" placeholder="Pilih gudang..." options={MOCK_FG_WAREHOUSES.map(w => ({ value: w.id, label: `${w.code} — ${w.name}` }))} error={form.formState.errors.location_id} />
                            <InputForm required control={form.control} name="qty" label="QTY" type="number" placeholder="0" error={form.formState.errors.qty} />
                            <InputForm control={form.control} name="batch_no" label="BATCH NO (opsional)" placeholder="BCH-XXXXXX" error={form.formState.errors.batch_no} />
                            <TextareaForm control={form.control} name="notes" label="CATATAN (opsional)" maxLength={255} />
                        </div>
                        <DialogFooter className="mt-4 gap-2 sm:gap-0">
                            <Button variant="outline" size="sm" type="button" onClick={() => { form.reset(); setCreateOpen(false); }}>Batal</Button>
                            <Button size="sm" type="submit" className="font-bold bg-primary hover:bg-primary/90 text-primary-foreground">Simpan</Button>
                        </DialogFooter>
                    </Form>
                </DialogContent>
            </Dialog>

            {/* Confirm dialog */}
            <Dialog open={!!confirmTarget} onOpenChange={v => { if (!v) setConfirmTarget(null); }}>
                <DialogContent className="sm:max-w-sm">
                    <DialogHeader><DialogTitle>Konfirmasi GR</DialogTitle></DialogHeader>
                    <p className="text-sm text-muted-foreground py-2">Konfirmasi <span className="font-bold text-foreground">{confirmTarget?.ref_no}</span>? Stok FG akan bertambah sebesar <span className="font-bold text-foreground">{confirmTarget?.qty}</span> unit.</p>
                    <DialogFooter className="gap-2 sm:gap-0">
                        <Button variant="outline" size="sm" onClick={() => setConfirmTarget(null)}>Batal</Button>
                        <Button size="sm" className="font-bold bg-emerald-600 hover:bg-emerald-700 text-white" onClick={() => { update(confirmTarget!.id, { status: "CONFIRMED", confirmed_at: new Date() }); setConfirmTarget(null); }}>Ya, Konfirmasi</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* Delete dialog */}
            <Dialog open={!!deleteTarget} onOpenChange={v => { if (!v) setDeleteTarget(null); }}>
                <DialogContent className="sm:max-w-sm">
                    <DialogHeader><DialogTitle>Hapus GR</DialogTitle></DialogHeader>
                    <p className="text-sm text-muted-foreground py-2">Hapus <span className="font-bold text-foreground">{deleteTarget?.ref_no}</span>? Aksi ini tidak dapat dibatalkan.</p>
                    <DialogFooter className="gap-2 sm:gap-0">
                        <Button variant="outline" size="sm" onClick={() => setDeleteTarget(null)}>Batal</Button>
                        <Button size="sm" variant="destructive" onClick={() => { remove(deleteTarget!.id); setDeleteTarget(null); }}>Hapus</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    );
}
