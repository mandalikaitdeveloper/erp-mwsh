import { useState, useMemo } from "react";
import { Plus, Search, CheckCircle2, XCircle, Package, RotateCcw, Eye, Building2, Calendar, FileText, AlertCircle } from "lucide-react";
import { usePageTitle } from "@/components/providers/page-title";
import { Card, CardHeader, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { DataTable } from "@/components/ui/table/data";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { MoreHorizontal } from "lucide-react";
import { cn } from "@/lib/utils";
import { useLocalStore, nextRefNo } from "@/lib/mock";
import type { ColumnDef } from "@tanstack/react-table";
import type { PO } from "@/mocks/purchase/_types";
import { fmtDate } from "@/mocks/purchase/_types";

type VRStatus = "PENDING" | "APPROVED" | "COMPLETED" | "CANCELLED";

type VendorReturn = {
    id: number;
    ref_no: string;
    po_ref: string;
    supplier: string;
    alasan: string;
    qty_item: number;
    notes: string;
    status: VRStatus;
    created_at: string;
};

const STATUS_CLS: Record<VRStatus, string> = {
    PENDING: "bg-yellow-50 text-yellow-700 border-yellow-200",
    APPROVED: "bg-blue-50 text-blue-700 border-blue-200",
    COMPLETED: "bg-emerald-50 text-emerald-700 border-emerald-200",
    CANCELLED: "bg-slate-100 text-slate-500 border-slate-200",
};
const STATUS_LBL: Record<VRStatus, string> = {
    PENDING: "Menunggu",
    APPROVED: "Disetujui",
    COMPLETED: "Selesai",
    CANCELLED: "Dibatalkan",
};

const SEED: VendorReturn[] = [
    { id: 1, ref_no: "VR-2026-0001", po_ref: "PO-2026-0001", supplier: "PT Supplier Utama", alasan: "Barang rusak saat tiba", qty_item: 2, notes: "", status: "COMPLETED", created_at: "2026-05-15" },
    { id: 2, ref_no: "VR-2026-0002", po_ref: "PO-2026-0002", supplier: "CV Bahan Baku Jaya", alasan: "Tidak sesuai spesifikasi", qty_item: 3, notes: "", status: "PENDING", created_at: "2026-06-01" },
    { id: 3, ref_no: "VR-2026-0003", po_ref: "PO-2026-0003", supplier: "PT Kimia Raya", alasan: "Qty lebih dari PO", qty_item: 1, notes: "", status: "APPROVED", created_at: "2026-06-08" },
];

function StatusPill({ s }: { s: VRStatus }) {
    return (
        <span className={cn("inline-flex items-center rounded-full px-2.5 py-0.5 text-[9px] font-black uppercase tracking-widest border", STATUS_CLS[s])}>
            {STATUS_LBL[s]}
        </span>
    );
}

function InfoTile({ icon, label, children }: { icon: React.ReactNode; label: string; children: React.ReactNode }) {
    return (
        <div className="border border-slate-200 rounded-xl p-3.5 bg-white">
            <div className="flex items-center gap-1.5 mb-2">
                {icon}
                <span className="text-[9px] font-black uppercase tracking-widest text-slate-400">{label}</span>
            </div>
            <div className="font-bold text-slate-800 text-sm leading-snug">{children}</div>
        </div>
    );
}

type CreateForm = { po_ref: string; supplier: string; alasan: string; qty_item: number; notes: string };

function CreateDialog({ open, onClose, onCreate, pos }: {
    open: boolean;
    onClose: () => void;
    onCreate: (f: CreateForm) => void;
    pos: PO[];
}) {
    const [form, setForm] = useState<CreateForm>({ po_ref: "", supplier: "", alasan: "", qty_item: 1, notes: "" });
    const patch = (k: keyof CreateForm, v: string | number) => setForm((p) => ({ ...p, [k]: v }));

    const handlePoChange = (ref: string) => {
        const po = pos.find((p) => p.ref_no === ref);
        patch("po_ref", ref);
        if (po) patch("supplier", po.supplier);
    };

    const valid = form.po_ref && form.alasan && form.qty_item > 0;

    return (
        <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
            <DialogContent className="max-w-md p-0 gap-0">
                <DialogHeader className="px-6 py-5 border-b border-slate-100 bg-slate-50/50">
                    <div className="flex items-center gap-3">
                        <div className="p-2 bg-orange-50 rounded-xl">
                            <RotateCcw className="h-4 w-4 text-orange-600" />
                        </div>
                        <DialogTitle className="text-sm font-bold text-slate-800">Buat Retur Vendor</DialogTitle>
                    </div>
                </DialogHeader>
                <div className="px-6 py-5 space-y-3">
                    <div>
                        <label className="block text-[10px] font-black uppercase tracking-widest text-muted-foreground mb-1">Referensi PO</label>
                        <select
                            className="h-9 w-full rounded-lg border border-border bg-background px-3 text-xs"
                            value={form.po_ref}
                            onChange={(e) => handlePoChange(e.target.value)}
                        >
                            <option value="">Pilih PO...</option>
                            {pos.filter((p) => p.status !== "CANCELLED" && p.status !== "DRAFT").map((p) => (
                                <option key={p.ref_no} value={p.ref_no}>{p.ref_no} — {p.supplier}</option>
                            ))}
                        </select>
                    </div>
                    <div>
                        <label className="block text-[10px] font-black uppercase tracking-widest text-muted-foreground mb-1">Supplier</label>
                        <input className="h-9 w-full rounded-lg border border-border bg-background px-3 text-xs" value={form.supplier} onChange={(e) => patch("supplier", e.target.value)} placeholder="Nama supplier..." />
                    </div>
                    <div>
                        <label className="block text-[10px] font-black uppercase tracking-widest text-muted-foreground mb-1">Alasan Retur</label>
                        <input className="h-9 w-full rounded-lg border border-border bg-background px-3 text-xs" value={form.alasan} onChange={(e) => patch("alasan", e.target.value)} placeholder="Jelaskan alasan..." />
                    </div>
                    <div>
                        <label className="block text-[10px] font-black uppercase tracking-widest text-muted-foreground mb-1">Jumlah Item</label>
                        <input type="number" min={1} className="h-9 w-full rounded-lg border border-border bg-background px-3 text-xs font-mono" value={form.qty_item} onChange={(e) => patch("qty_item", parseInt(e.target.value) || 1)} />
                    </div>
                    <div>
                        <label className="block text-[10px] font-black uppercase tracking-widest text-muted-foreground mb-1">Catatan</label>
                        <textarea className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs" rows={2} value={form.notes} onChange={(e) => patch("notes", e.target.value)} placeholder="Opsional..." />
                    </div>
                </div>
                <DialogFooter className="px-6 py-4 border-t border-slate-100 bg-slate-50/30">
                    <Button variant="outline" size="sm" className="rounded-lg" onClick={onClose}>Batal</Button>
                    <Button size="sm" className="bg-primary text-primary-foreground rounded-lg" disabled={!valid}
                        onClick={() => { onCreate(form); onClose(); setForm({ po_ref: "", supplier: "", alasan: "", qty_item: 1, notes: "" }); }}>
                        Buat Retur
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}

function DetailDialog({ vr, onClose, onApprove, onComplete, onCancel }: {
    vr: VendorReturn | null;
    onClose: () => void;
    onApprove: (id: number) => void;
    onComplete: (id: number) => void;
    onCancel: (id: number) => void;
}) {
    if (!vr) return null;
    return (
        <Dialog open={!!vr} onOpenChange={(v) => !v && onClose()}>
            <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto p-0 gap-0">
                <DialogHeader className="px-6 py-5 border-b border-slate-100 bg-slate-50/50 shrink-0">
                    <div className="flex items-start justify-between gap-4">
                        <div className="flex items-center gap-3">
                            <div className="p-2.5 bg-orange-50 rounded-xl">
                                <RotateCcw className="h-4 w-4 text-orange-600" />
                            </div>
                            <div>
                                <DialogTitle className="text-base font-black text-slate-800 font-mono">{vr.ref_no}</DialogTitle>
                                <p className="text-[10px] text-slate-400 mt-0.5">Dibuat {fmtDate(vr.created_at)}</p>
                            </div>
                        </div>
                        <StatusPill s={vr.status} />
                    </div>
                </DialogHeader>

                <div className="px-6 py-5 space-y-5">
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                        <InfoTile icon={<Building2 className="h-3.5 w-3.5 text-amber-500" />} label="Supplier">
                            {vr.supplier}
                        </InfoTile>
                        <InfoTile icon={<FileText className="h-3.5 w-3.5 text-primary" />} label="Referensi PO">
                            <span className="font-mono text-xs">{vr.po_ref || "-"}</span>
                        </InfoTile>
                        <InfoTile icon={<Calendar className="h-3.5 w-3.5 text-blue-500" />} label="Tanggal">
                            {fmtDate(vr.created_at)}
                        </InfoTile>
                        <InfoTile icon={<Package className="h-3.5 w-3.5 text-indigo-500" />} label="Jumlah Item">
                            <span className="text-xl font-black text-slate-900">{vr.qty_item}</span>
                            <span className="text-[10px] text-slate-400 ml-1">item</span>
                        </InfoTile>
                    </div>

                    {vr.alasan && (
                        <div className="p-4 bg-orange-50/60 rounded-xl border border-orange-100 flex items-start gap-3">
                            <AlertCircle className="w-4 h-4 text-orange-500 mt-0.5 shrink-0" />
                            <div>
                                <div className="text-[10px] font-black text-orange-600 uppercase tracking-widest mb-1">Alasan Retur</div>
                                <div className="text-sm text-slate-700">{vr.alasan}</div>
                            </div>
                        </div>
                    )}

                    {vr.notes && (
                        <div className="p-4 bg-slate-50 rounded-xl border border-slate-100 text-sm text-slate-600 italic">
                            {vr.notes}
                        </div>
                    )}
                </div>

                <DialogFooter className="px-6 py-4 border-t border-slate-100 bg-slate-50/30 gap-2">
                    <Button size="sm" variant="outline" className="rounded-lg" onClick={onClose}>Tutup</Button>
                    {vr.status === "PENDING" && (
                        <>
                            <Button size="sm" variant="outline" className="text-orange-600 border-orange-200 hover:bg-orange-50 rounded-lg" onClick={() => { onCancel(vr.id); onClose(); }}>
                                <XCircle className="h-3.5 w-3.5 mr-1.5" />Batalkan
                            </Button>
                            <Button size="sm" className="bg-blue-600 hover:bg-blue-700 text-white rounded-lg" onClick={() => { onApprove(vr.id); onClose(); }}>
                                <CheckCircle2 className="h-3.5 w-3.5 mr-1.5" />Setujui
                            </Button>
                        </>
                    )}
                    {vr.status === "APPROVED" && (
                        <>
                            <Button size="sm" variant="outline" className="text-orange-600 border-orange-200 hover:bg-orange-50 rounded-lg" onClick={() => { onCancel(vr.id); onClose(); }}>
                                <XCircle className="h-3.5 w-3.5 mr-1.5" />Batalkan
                            </Button>
                            <Button size="sm" className="bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg" onClick={() => { onComplete(vr.id); onClose(); }}>
                                <Package className="h-3.5 w-3.5 mr-1.5" />Selesaikan
                            </Button>
                        </>
                    )}
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}

export function MockVendorReturnPage() {
    usePageTitle("Retur Vendor");
    const { items, create, update } = useLocalStore<VendorReturn>("purchase_vendor_return", SEED);
    const [search, setSearch] = useState("");
    const [createOpen, setCreateOpen] = useState(false);
    const [detailVr, setDetailVr] = useState<VendorReturn | null>(null);

    const rawPos: PO[] = useMemo(() => {
        try { return JSON.parse(localStorage.getItem("mock_store_purchase_po") ?? "[]"); } catch { return []; }
    }, [createOpen]);

    const filtered = items.filter((r) =>
        !search || r.ref_no.toLowerCase().includes(search.toLowerCase()) || r.supplier.toLowerCase().includes(search.toLowerCase())
    );

    const approve = (id: number) => update(id, { status: "APPROVED" });
    const complete = (id: number) => update(id, { status: "COMPLETED" });
    const cancel = (id: number) => update(id, { status: "CANCELLED" });

    const cols: ColumnDef<VendorReturn>[] = [
        {
            id: "ref_no", header: "NO. RETUR",
            cell: ({ row: { original: r } }) => (
                <button className="font-mono text-xs font-bold text-primary hover:underline" onClick={() => setDetailVr(r)}>
                    {r.ref_no}
                </button>
            )
        },
        { id: "po_ref", header: "REF PO", cell: ({ row: { original: r } }) => <span className="font-mono text-xs">{r.po_ref || "—"}</span> },
        { id: "supplier", header: "SUPPLIER", cell: ({ row: { original: r } }) => <span className="text-xs">{r.supplier}</span> },
        { id: "alasan", header: "ALASAN", cell: ({ row: { original: r } }) => <span className="text-xs text-muted-foreground">{r.alasan}</span> },
        { id: "qty_item", header: "ITEM", cell: ({ row: { original: r } }) => <span className="font-mono text-xs font-bold">{r.qty_item}</span> },
        { id: "tanggal", header: "DIBUAT", cell: ({ row: { original: r } }) => <span className="text-xs text-muted-foreground">{fmtDate(r.created_at)}</span> },
        { id: "status", header: "STATUS", cell: ({ row: { original: r } }) => <StatusPill s={r.status} /> },
        {
            id: "actions", header: "",
            cell: ({ row: { original: r } }) => (
                <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon" className="h-7 w-7"><MoreHorizontal className="h-4 w-4" /></Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-40">
                        <DropdownMenuItem onClick={() => setDetailVr(r)}>
                            <Eye className="h-3.5 w-3.5 mr-2" />Detail
                        </DropdownMenuItem>
                        {r.status === "PENDING" && (
                            <DropdownMenuItem onClick={() => approve(r.id)}>
                                <CheckCircle2 className="h-3.5 w-3.5 mr-2 text-blue-600" />Setujui
                            </DropdownMenuItem>
                        )}
                        {r.status === "APPROVED" && (
                            <DropdownMenuItem onClick={() => complete(r.id)}>
                                <Package className="h-3.5 w-3.5 mr-2 text-emerald-600" />Selesaikan
                            </DropdownMenuItem>
                        )}
                        {(r.status === "PENDING" || r.status === "APPROVED") && (
                            <DropdownMenuItem className="text-orange-600" onClick={() => cancel(r.id)}>
                                <XCircle className="h-3.5 w-3.5 mr-2" />Batalkan
                            </DropdownMenuItem>
                        )}
                    </DropdownMenuContent>
                </DropdownMenu>
            ),
        },
    ];

    return (
        <>
            <div className="flex flex-col gap-5">
                {/* KPI row */}
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                    {([
                        { label: "Total Retur", value: items.length, icon: RotateCcw, color: "text-orange-600", bg: "bg-orange-50" },
                        { label: "Menunggu", value: items.filter(i => i.status === "PENDING").length, icon: Package, color: "text-yellow-600", bg: "bg-yellow-50" },
                        { label: "Disetujui", value: items.filter(i => i.status === "APPROVED").length, icon: CheckCircle2, color: "text-blue-600", bg: "bg-blue-50" },
                        { label: "Selesai", value: items.filter(i => i.status === "COMPLETED").length, icon: CheckCircle2, color: "text-emerald-600", bg: "bg-emerald-50" },
                    ] as const).map((s) => (
                        <Card key={s.label} className="border-border/60 shadow-none">
                            <CardContent className="p-4 flex items-center gap-3">
                                <div className={cn("h-10 w-10 rounded-xl flex items-center justify-center shrink-0", s.bg)}>
                                    <s.icon className={cn("h-4.5 w-4.5", s.color)} />
                                </div>
                                <div>
                                    <p className="text-[10px] font-black text-muted-foreground uppercase tracking-widest">{s.label}</p>
                                    <h3 className="text-xl font-black text-foreground">{s.value}</h3>
                                </div>
                            </CardContent>
                        </Card>
                    ))}
                </div>

                <Card className="rounded-md border border-border">
                    <CardHeader className="flex flex-row items-center justify-between gap-3 px-4 py-3">
                        <div>
                            <h2 className="text-sm font-extrabold uppercase">Retur Vendor</h2>
                            <p className="text-xs text-muted-foreground">{filtered.length} entri</p>
                        </div>
                        <div className="flex items-center gap-2">
                            <InputGroup className="h-8 w-52">
                                <InputGroupAddon><Search className="h-3.5 w-3.5 text-muted-foreground" /></InputGroupAddon>
                                <InputGroupInput placeholder="Cari no. atau supplier..." value={search} onChange={(e) => setSearch(e.target.value)} className="h-8 text-xs" />
                            </InputGroup>
                            <Button size="sm" className="h-8 gap-1 bg-primary text-primary-foreground text-xs rounded-lg" onClick={() => setCreateOpen(true)}>
                                <Plus className="h-3 w-3" />Buat Retur
                            </Button>
                        </div>
                    </CardHeader>
                    <CardContent className="px-4 pb-4 pt-0">
                        <DataTable<VendorReturn, unknown>
                            columns={cols}
                            data={filtered}
                            page={1}
                            pageSize={filtered.length || 1}
                            total={filtered.length}
                            onPageChange={() => {}}
                            onPageSizeChange={() => {}}
                        />
                    </CardContent>
                </Card>
            </div>

            <CreateDialog open={createOpen} onClose={() => setCreateOpen(false)} pos={rawPos}
                onCreate={(f) => create({
                    ref_no: nextRefNo("VR", items),
                    po_ref: f.po_ref,
                    supplier: f.supplier,
                    alasan: f.alasan,
                    qty_item: f.qty_item,
                    notes: f.notes,
                    status: "PENDING",
                    created_at: new Date().toISOString().slice(0, 10),
                })}
            />

            <DetailDialog
                vr={detailVr}
                onClose={() => setDetailVr(null)}
                onApprove={approve}
                onComplete={complete}
                onCancel={cancel}
            />
        </>
    );
}
