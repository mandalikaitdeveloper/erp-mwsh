// MOCK — migrate when BE ships /bom
import { useState, useMemo } from "react";
import { Plus, Download, Trash2, MoreHorizontal, Search, ChevronRight, Eye, X } from "lucide-react";
import { usePageTitle } from "@/components/providers/page-title";
import { Card, CardHeader, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { DataTable } from "@/components/ui/table/data";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { useLocalStore, nextRefNo, MOCK_FG_PRODUCTS } from "@/lib/mock";
import type { ColumnDef } from "@tanstack/react-table";

type BOMStatus = "DRAFT" | "ACTIVE" | "INACTIVE";
type BOMType = "PRODUKSI" | "ENGINEERING" | "SAMPLE";
type BOMKomponen = { rm_code: string; rm_name: string; qty: number; uom: string; notes: string };
type BOM = { id: number; ref_no: string; fg_id: number; fg_name: string; fg_code: string; versi: string; tipe_bom: BOMType; komponen: BOMKomponen[]; tgl_berlaku: string; catatan: string; status: BOMStatus; created_at: string };

const STATUS_CLS: Record<BOMStatus, string> = {
    DRAFT: "bg-zinc-100 text-zinc-700 border-zinc-200",
    ACTIVE: "bg-green-100 text-green-700 border-green-200",
    INACTIVE: "bg-slate-100 text-slate-500 border-slate-200",
};
const STATUS_LBL: Record<BOMStatus, string> = { DRAFT: "Draft", ACTIVE: "Aktif", INACTIVE: "Nonaktif" };
const NEXT_STATUS: Partial<Record<BOMStatus, BOMStatus>> = { DRAFT: "ACTIVE", ACTIVE: "INACTIVE" };
const NEXT_LBL: Partial<Record<BOMStatus, string>> = { DRAFT: "Aktifkan", ACTIVE: "Nonaktifkan" };

const TIPE_LBL: Record<BOMType, string> = { PRODUKSI: "Produksi", ENGINEERING: "Engineering", SAMPLE: "Sample" };
const TIPE_CLS: Record<BOMType, string> = {
    PRODUKSI: "bg-blue-100 text-blue-700 border-blue-200",
    ENGINEERING: "bg-violet-100 text-violet-700 border-violet-200",
    SAMPLE: "bg-amber-100 text-amber-700 border-amber-200",
};

const MOCK_RM = [
    { code: "RM-001", name: "Propylene Glycol USP", uom: "kg" },
    { code: "RM-002", name: "Glycerin USP 99.7%", uom: "kg" },
    { code: "RM-003", name: "Cetyl Alcohol NF", uom: "kg" },
    { code: "RM-004", name: "Carbomer 940", uom: "g" },
    { code: "RM-005", name: "Niacinamide 99%", uom: "g" },
    { code: "RM-006", name: "Sodium Hyaluronate", uom: "g" },
    { code: "RM-007", name: "Phenoxyethanol", uom: "ml" },
    { code: "RM-008", name: "Fragrance Rose Oil", uom: "ml" },
    { code: "RM-009", name: "EDTA Disodium", uom: "g" },
    { code: "RM-010", name: "Aqua Purified Water", uom: "L" },
    { code: "PKG-001", name: "Botol Kaca 60ml", uom: "pcs" },
    { code: "PKG-002", name: "Tutup Pump Warna Emas", uom: "pcs" },
    { code: "PKG-003", name: "Label Stiker Depan", uom: "pcs" },
    { code: "PKG-004", name: "Kardus Outer Box", uom: "pcs" },
];

const SEED: BOM[] = [
    {
        id: 1, ref_no: "BOM-2026-0001", fg_id: 1, fg_name: "Rosé Skincare Face Serum 60ml", fg_code: "RSKF-001-60ML",
        versi: "v1.0", tipe_bom: "PRODUKSI", tgl_berlaku: "2026-01-01", catatan: "BOM produksi standar serum.",
        komponen: [
            { rm_code: "RM-010", rm_name: "Aqua Purified Water", qty: 650, uom: "ml", notes: "" },
            { rm_code: "RM-002", rm_name: "Glycerin USP 99.7%", qty: 50, uom: "g", notes: "" },
            { rm_code: "RM-005", rm_name: "Niacinamide 99%", qty: 20, uom: "g", notes: "" },
            { rm_code: "RM-007", rm_name: "Phenoxyethanol", qty: 9, uom: "ml", notes: "" },
            { rm_code: "PKG-001", rm_name: "Botol Kaca 60ml", qty: 1, uom: "pcs", notes: "" },
            { rm_code: "PKG-002", rm_name: "Tutup Pump Warna Emas", qty: 1, uom: "pcs", notes: "" },
            { rm_code: "PKG-003", rm_name: "Label Stiker Depan", qty: 1, uom: "pcs", notes: "" },
        ],
        status: "ACTIVE", created_at: "2026-01-01",
    },
    {
        id: 2, ref_no: "BOM-2026-0002", fg_id: 2, fg_name: "Rosé Skincare Toner 30ml", fg_code: "RSKF-002-30ML",
        versi: "v1.0", tipe_bom: "PRODUKSI", tgl_berlaku: "2026-03-01", catatan: "",
        komponen: [
            { rm_code: "RM-010", rm_name: "Aqua Purified Water", qty: 800, uom: "ml", notes: "" },
            { rm_code: "RM-002", rm_name: "Glycerin USP 99.7%", qty: 30, uom: "g", notes: "" },
            { rm_code: "RM-007", rm_name: "Phenoxyethanol", qty: 9, uom: "ml", notes: "" },
            { rm_code: "PKG-003", rm_name: "Label Stiker Depan", qty: 1, uom: "pcs", notes: "" },
        ],
        status: "ACTIVE", created_at: "2026-03-01",
    },
    {
        id: 3, ref_no: "BOM-2026-0003", fg_id: 5, fg_name: "Rosé Skincare Body Lotion 100ml", fg_code: "RSKF-005-100ML",
        versi: "v1.0", tipe_bom: "ENGINEERING", tgl_berlaku: "2026-06-01", catatan: "BOM engineering untuk trial batch.",
        komponen: [
            { rm_code: "RM-010", rm_name: "Aqua Purified Water", qty: 600, uom: "ml", notes: "" },
            { rm_code: "RM-003", rm_name: "Cetyl Alcohol NF", qty: 50, uom: "g", notes: "Emulsifier" },
            { rm_code: "RM-001", rm_name: "Propylene Glycol USP", qty: 30, uom: "g", notes: "" },
            { rm_code: "RM-008", rm_name: "Fragrance Rose Oil", qty: 5, uom: "ml", notes: "" },
        ],
        status: "DRAFT", created_at: "2026-06-01",
    },
];

type KRow = { rm_code: string; rm_name: string; qty: string; uom: string; notes: string };
const LBL = "block uppercase text-[10px] font-extrabold text-muted-foreground mb-1";
const INP = "border-border shadow-none h-9 text-sm focus-visible:ring-1 focus-visible:ring-primary/40";

function fmtDate(d: string) {
    if (!d) return "—";
    const [y, m, day] = d.split("-");
    return `${day}/${m}/${y}`;
}

function BOMForm({ open, onClose, onSave }: { open: boolean; onClose: () => void; onSave: (d: Omit<BOM, "id" | "ref_no" | "status" | "created_at">) => void }) {
    const [fgId, setFgId] = useState("");
    const [versi, setVersi] = useState("v1.0");
    const [tipeBom, setTipeBom] = useState<BOMType>("PRODUKSI");
    const [tglBerlaku, setTglBerlaku] = useState("");
    const [catatan, setCatatan] = useState("");
    const [rows, setRows] = useState<KRow[]>([{ rm_code: "", rm_name: "", qty: "", uom: "g", notes: "" }]);

    function addRow() { setRows((r) => [...r, { rm_code: "", rm_name: "", qty: "", uom: "g", notes: "" }]); }
    function removeRow(i: number) { setRows((r) => r.filter((_, idx) => idx !== i)); }
    function selectRM(i: number, code: string) {
        const rm = MOCK_RM.find((r) => r.code === code);
        if (rm) setRows((r) => r.map((row, idx) => idx === i ? { ...row, rm_code: rm.code, rm_name: rm.name, uom: rm.uom } : row));
    }
    function updRow(i: number, k: keyof KRow, v: string) { setRows((r) => r.map((row, idx) => idx === i ? { ...row, [k]: v } : row)); }

    function submit(e: React.FormEvent) {
        e.preventDefault();
        const fg = MOCK_FG_PRODUCTS.find((f) => f.id === Number(fgId));
        if (!fg) return;
        onSave({ fg_id: fg.id, fg_name: fg.name, fg_code: fg.code, versi, tipe_bom: tipeBom, tgl_berlaku: tglBerlaku, catatan, komponen: rows.filter((r) => r.rm_code).map((r) => ({ rm_code: r.rm_code, rm_name: r.rm_name, qty: Number(r.qty), uom: r.uom, notes: r.notes })) });
    }

    return (
        <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
            <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
                <DialogHeader><DialogTitle className="text-sm font-extrabold uppercase">Buat BOM Baru</DialogTitle></DialogHeader>
                <form onSubmit={submit} className="space-y-5">
                    <div className="grid grid-cols-2 gap-4">
                        <div className="col-span-2">
                            <label className={LBL}>Produk FG <span className="text-red-500">*</span></label>
                            <select value={fgId} onChange={(e) => setFgId(e.target.value)} required
                                className={cn(INP, "w-full rounded-md border border-border bg-background px-3")}>
                                <option value="">Pilih produk...</option>
                                {MOCK_FG_PRODUCTS.map((f) => <option key={f.id} value={f.id}>{f.code} — {f.name}</option>)}
                            </select>
                        </div>
                        <div>
                            <label className={LBL}>Versi <span className="text-red-500">*</span></label>
                            <Input value={versi} onChange={(e) => setVersi(e.target.value)} required className={INP} placeholder="v1.0" />
                        </div>
                        <div>
                            <label className={LBL}>Tipe BOM</label>
                            <select value={tipeBom} onChange={(e) => setTipeBom(e.target.value as BOMType)}
                                className={cn(INP, "w-full rounded-md border border-border bg-background px-3")}>
                                {(["PRODUKSI", "ENGINEERING", "SAMPLE"] as BOMType[]).map((t) => (
                                    <option key={t} value={t}>{TIPE_LBL[t]}</option>
                                ))}
                            </select>
                        </div>
                        <div className="col-span-2">
                            <label className={LBL}>Tgl Berlaku</label>
                            <Input type="date" value={tglBerlaku} onChange={(e) => setTglBerlaku(e.target.value)} className={INP} />
                        </div>
                    </div>
                    <div>
                        <div className="flex items-center justify-between mb-2">
                            <label className={LBL}>Komponen BOM</label>
                            <Button type="button" size="sm" variant="outline" onClick={addRow} className="h-7 text-xs">+ Tambah Komponen</Button>
                        </div>
                        <div className="border border-border rounded-md overflow-hidden">
                            <table className="w-full text-xs">
                                <thead className="bg-muted/50">
                                    <tr>
                                        <th className="px-2 py-2 text-left font-extrabold uppercase text-[10px] text-muted-foreground w-44">Material</th>
                                        <th className="px-2 py-2 text-left font-extrabold uppercase text-[10px] text-muted-foreground w-20">Qty</th>
                                        <th className="px-2 py-2 text-left font-extrabold uppercase text-[10px] text-muted-foreground w-16">UOM</th>
                                        <th className="px-2 py-2 text-left font-extrabold uppercase text-[10px] text-muted-foreground">Catatan</th>
                                        <th className="w-8"></th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {rows.map((row, i) => (
                                        <tr key={i} className="border-t border-border">
                                            <td className="px-2 py-1.5">
                                                <select value={row.rm_code} onChange={(e) => selectRM(i, e.target.value)}
                                                    className="w-full h-7 rounded border border-border bg-background px-1 text-xs">
                                                    <option value="">Pilih material...</option>
                                                    {MOCK_RM.map((r) => <option key={r.code} value={r.code}>{r.code}</option>)}
                                                </select>
                                            </td>
                                            <td className="px-2 py-1.5">
                                                <input type="number" step="any" min="0" value={row.qty} onChange={(e) => updRow(i, "qty", e.target.value)}
                                                    className="w-full h-7 rounded border border-border bg-background px-1 text-xs" />
                                            </td>
                                            <td className="px-2 py-1.5">
                                                <input value={row.uom} onChange={(e) => updRow(i, "uom", e.target.value)}
                                                    className="w-full h-7 rounded border border-border bg-background px-1 text-xs" />
                                            </td>
                                            <td className="px-2 py-1.5">
                                                <input value={row.notes} onChange={(e) => updRow(i, "notes", e.target.value)}
                                                    className="w-full h-7 rounded border border-border bg-background px-1 text-xs" placeholder="Opsional" />
                                            </td>
                                            <td className="px-1 py-1.5 text-center">
                                                <button type="button" onClick={() => removeRow(i)} className="text-muted-foreground hover:text-red-500">
                                                    <X className="h-3.5 w-3.5" />
                                                </button>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </div>
                    <div>
                        <label className={LBL}>Catatan</label>
                        <textarea value={catatan} onChange={(e) => setCatatan(e.target.value)} rows={2}
                            className="w-full resize-none rounded-md border border-border bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary/40"
                            placeholder="Catatan teknis atau instruksi khusus..." />
                    </div>
                    <DialogFooter>
                        <Button type="button" variant="outline" size="sm" onClick={onClose}>Batal</Button>
                        <Button type="submit" size="sm" className="bg-primary text-primary-foreground">Buat BOM</Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}

function BOMDetail({ bom, onClose, onUpdate }: { bom: BOM; onClose: () => void; onUpdate: (id: number, changes: Partial<BOM>) => void }) {
    const next = NEXT_STATUS[bom.status];
    return (
        <Dialog open onOpenChange={(v) => !v && onClose()}>
            <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
                <DialogHeader>
                    <div className="flex items-center gap-3">
                        <span className="font-mono text-sm font-bold">{bom.ref_no}</span>
                        <span className={cn("inline-flex items-center rounded px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide border", STATUS_CLS[bom.status])}>
                            {STATUS_LBL[bom.status]}
                        </span>
                        <span className={cn("inline-flex items-center rounded px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide border", TIPE_CLS[bom.tipe_bom])}>
                            {TIPE_LBL[bom.tipe_bom]}
                        </span>
                    </div>
                    <DialogTitle className="text-sm font-extrabold">{bom.fg_name}</DialogTitle>
                </DialogHeader>
                <div className="space-y-4">
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 text-sm">
                        <div><p className={LBL}>Kode Produk</p><p className="font-mono text-xs">{bom.fg_code}</p></div>
                        <div><p className={LBL}>Versi</p><p className="font-mono">{bom.versi}</p></div>
                        <div><p className={LBL}>Tgl Berlaku</p><p>{fmtDate(bom.tgl_berlaku)}</p></div>
                    </div>
                    {bom.catatan && <div><p className={LBL}>Catatan</p><p className="text-sm text-muted-foreground">{bom.catatan}</p></div>}
                    <div>
                        <p className={cn(LBL, "mb-2")}>Komponen ({bom.komponen.length} material)</p>
                        <div className="border border-border rounded-md overflow-hidden">
                            <table className="w-full text-xs">
                                <thead className="bg-muted/50">
                                    <tr>
                                        <th className="px-3 py-2 text-left font-extrabold uppercase text-[10px] text-muted-foreground">Kode</th>
                                        <th className="px-3 py-2 text-left font-extrabold uppercase text-[10px] text-muted-foreground">Material</th>
                                        <th className="px-3 py-2 text-right font-extrabold uppercase text-[10px] text-muted-foreground">Qty</th>
                                        <th className="px-3 py-2 text-left font-extrabold uppercase text-[10px] text-muted-foreground">UOM</th>
                                        <th className="px-3 py-2 text-left font-extrabold uppercase text-[10px] text-muted-foreground">Catatan</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {bom.komponen.map((k, i) => (
                                        <tr key={i} className="border-t border-border">
                                            <td className="px-3 py-2 font-mono font-bold">{k.rm_code}</td>
                                            <td className="px-3 py-2">{k.rm_name}</td>
                                            <td className="px-3 py-2 text-right font-mono">{k.qty}</td>
                                            <td className="px-3 py-2 text-muted-foreground">{k.uom}</td>
                                            <td className="px-3 py-2 text-muted-foreground">{k.notes || "—"}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </div>
                </div>
                <DialogFooter className="flex items-center justify-between sm:justify-between">
                    <div>
                        {next && (
                            <Button size="sm" className="bg-primary text-primary-foreground"
                                onClick={() => { onUpdate(bom.id, { status: next }); onClose(); }}>
                                {NEXT_LBL[bom.status]}
                            </Button>
                        )}
                    </div>
                    <Button variant="outline" size="sm" onClick={onClose}>Tutup</Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}

export function MockBOMPage() {
    usePageTitle("Bill of Materials");
    const { items, create, update, remove } = useLocalStore<BOM>("bom", SEED);
    const [search, setSearch] = useState("");
    const [statusFilter, setStatusFilter] = useState<BOMStatus | "">("");
    const [createOpen, setCreateOpen] = useState(false);
    const [detailItem, setDetailItem] = useState<BOM | null>(null);

    const filtered = useMemo(() => {
        let list = items;
        if (statusFilter) list = list.filter((i) => i.status === statusFilter);
        if (search) {
            const q = search.toLowerCase();
            list = list.filter((i) => i.ref_no.toLowerCase().includes(q) || i.fg_name.toLowerCase().includes(q) || i.fg_code.toLowerCase().includes(q));
        }
        return list;
    }, [items, search, statusFilter]);

    function handleCreate(data: Omit<BOM, "id" | "ref_no" | "status" | "created_at">) {
        create({ ...data, ref_no: nextRefNo("BOM", items), status: "DRAFT", created_at: new Date().toISOString().split("T")[0] });
        setCreateOpen(false);
    }

    const columns: ColumnDef<BOM>[] = [
        { accessorKey: "ref_no", header: "No", cell: ({ row }) => <span className="font-mono text-xs font-bold">{row.original.ref_no}</span> },
        { accessorKey: "fg_code", header: "Kode", cell: ({ row }) => <span className="font-mono text-xs">{row.original.fg_code}</span> },
        { accessorKey: "fg_name", header: "Produk" },
        { accessorKey: "versi", header: "Versi", cell: ({ row }) => <span className="font-mono text-xs">{row.original.versi}</span> },
        {
            accessorKey: "tipe_bom", header: "Tipe",
            cell: ({ row }) => (
                <span className={cn("inline-flex items-center rounded px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide border", TIPE_CLS[row.original.tipe_bom])}>
                    {TIPE_LBL[row.original.tipe_bom]}
                </span>
            ),
        },
        { accessorKey: "komponen", header: "Komponen", cell: ({ row }) => <span className="font-mono">{row.original.komponen.length}</span> },
        { accessorKey: "tgl_berlaku", header: "Tgl Berlaku", cell: ({ row }) => <span className="text-muted-foreground text-sm">{fmtDate(row.original.tgl_berlaku)}</span> },
        {
            accessorKey: "status", header: "Status",
            cell: ({ row }) => (
                <span className={cn("inline-flex items-center rounded px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide border", STATUS_CLS[row.original.status])}>
                    {STATUS_LBL[row.original.status]}
                </span>
            ),
        },
        {
            id: "actions", header: "",
            cell: ({ row }) => {
                const next = NEXT_STATUS[row.original.status];
                return (
                    <DropdownMenu>
                        <DropdownMenuTrigger asChild><Button variant="ghost" size="icon" className="h-7 w-7"><MoreHorizontal className="h-4 w-4" /></Button></DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-44">
                            <DropdownMenuItem onClick={() => setDetailItem(row.original)}>
                                <Eye className="h-3.5 w-3.5 mr-2" />Lihat Detail
                            </DropdownMenuItem>
                            {next && (
                                <>
                                    <DropdownMenuSeparator />
                                    <DropdownMenuItem onClick={() => update(row.original.id, { status: next })}>
                                        <ChevronRight className="h-3.5 w-3.5 mr-2" />{NEXT_LBL[row.original.status]}
                                    </DropdownMenuItem>
                                </>
                            )}
                            <DropdownMenuSeparator />
                            <DropdownMenuItem className="text-red-600" disabled={row.original.status !== "DRAFT"}
                                onClick={() => remove(row.original.id)}>
                                <Trash2 className="h-3.5 w-3.5 mr-2" />Hapus
                            </DropdownMenuItem>
                        </DropdownMenuContent>
                    </DropdownMenu>
                );
            },
        },
    ];

    return (
        <div className="flex flex-col gap-5">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold tracking-tight bg-linear-to-r from-primary to-primary/60 bg-clip-text text-transparent uppercase">Bill of Materials</h1>
                    <p className="text-sm text-muted-foreground font-medium">Kelola struktur komponen dan bahan baku per produk.</p>
                </div>
                <div className="flex items-center gap-2">
                    <Button variant="outline" size="sm" disabled><Download className="h-4 w-4 mr-2" />Export</Button>
                    <Button size="sm" className="font-bold bg-primary hover:bg-primary/90 text-primary-foreground" onClick={() => setCreateOpen(true)}>
                        <Plus className="h-4 w-4 mr-2" />Tambah BOM
                    </Button>
                </div>
            </div>
            <Card className="rounded-md border-border shadow-none">
                <CardHeader className="p-4 md:p-6">
                    <div className="flex flex-col sm:flex-row gap-3">
                        <InputGroup className="w-full sm:w-72 bg-white">
                            <InputGroupAddon><Search className="h-4 w-4 text-slate-400" /></InputGroupAddon>
                            <InputGroupInput placeholder="Cari produk atau kode..." value={search} className="h-9 text-xs" onChange={(e) => setSearch(e.target.value)} />
                        </InputGroup>
                        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as BOMStatus | "")}
                            className="h-9 rounded-md border border-border bg-background px-3 text-xs text-foreground">
                            <option value="">Semua Status</option>
                            {(["DRAFT", "ACTIVE", "INACTIVE"] as BOMStatus[]).map((s) => <option key={s} value={s}>{STATUS_LBL[s]}</option>)}
                        </select>
                    </div>
                </CardHeader>
                <CardContent className="p-6 border-t border-border">
                    <DataTable columns={columns} data={filtered} page={1} pageSize={25} total={filtered.length} onPageChange={() => {}} onPageSizeChange={() => {}} />
                </CardContent>
            </Card>
            {createOpen && <BOMForm open onClose={() => setCreateOpen(false)} onSave={handleCreate} />}
            {detailItem && <BOMDetail bom={detailItem} onClose={() => setDetailItem(null)} onUpdate={update} />}
        </div>
    );
}
