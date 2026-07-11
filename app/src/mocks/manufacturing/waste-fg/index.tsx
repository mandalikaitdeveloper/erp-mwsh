import { useState, useMemo } from "react";
import { Plus, Search, CheckCircle2 } from "lucide-react";
import { usePageTitle } from "@/components/providers/page-title";
import { Card, CardHeader, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { DataTable } from "@/components/ui/table/data";
import { cn } from "@/lib/utils";
import { useLocalStore, nextRefNo, MOCK_FG_PRODUCTS } from "@/lib/mock";
import type { ColumnDef } from "@tanstack/react-table";
import type { WO } from "@/mocks/manufacturing/_types";
import { fmtDate } from "@/mocks/manufacturing/_types";

type WasteFGStatus = "DRAFT" | "CONFIRMED";

type WasteFG = {
    id: number;
    ref_no: string;
    wo_ref: string;
    fg_id: number;
    fg_name: string;
    fg_code: string;
    qty_waste: number;
    alasan: string;
    status: WasteFGStatus;
    created_at: string;
};

const SEED: WasteFG[] = [
    { id: 1, ref_no: "WASTE-2026-0001", wo_ref: "WO-2026-0001", fg_id: 1, fg_name: "Rosé Skincare Face Serum 60ml", fg_code: "RSKF-001-60ML", qty_waste: 24, alasan: "Seal bocor", status: "CONFIRMED", created_at: "2026-05-20" },
    { id: 2, ref_no: "WASTE-2026-0002", wo_ref: "WO-2026-0002", fg_id: 2, fg_name: "Rosé Skincare Toner 30ml", fg_code: "RSKF-002-30ML", qty_waste: 12, alasan: "Warna tidak sesuai", status: "DRAFT", created_at: "2026-06-05" },
];

type CreateForm = { wo_ref: string; fg_id: number; qty_waste: number; alasan: string };

function CreateDialog({ open, onClose, onCreate, wos }: {
    open: boolean;
    onClose: () => void;
    onCreate: (f: CreateForm) => void;
    wos: WO[];
}) {
    const [form, setForm] = useState<CreateForm>({ wo_ref: "", fg_id: 0, qty_waste: 1, alasan: "" });
    const patch = <K extends keyof CreateForm>(k: K, v: CreateForm[K]) => setForm((p) => ({ ...p, [k]: v }));
    const valid = form.fg_id > 0 && form.qty_waste > 0 && form.alasan;

    return (
        <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
            <DialogContent className="max-w-md">
                <DialogHeader>
                    <DialogTitle className="text-sm font-extrabold uppercase">Catat Waste FG</DialogTitle>
                </DialogHeader>
                <div className="space-y-3">
                    <div>
                        <label className="block text-[10px] font-extrabold uppercase text-muted-foreground mb-1">Work Order (opsional)</label>
                        <select
                            className="h-8 w-full rounded-md border border-border bg-background px-3 text-xs"
                            value={form.wo_ref}
                            onChange={(e) => patch("wo_ref", e.target.value)}
                        >
                            <option value="">Tanpa WO</option>
                            {wos.filter((w) => w.status !== "CANCELLED" && w.status !== "DRAFT").map((w) => (
                                <option key={w.ref_no} value={w.ref_no}>{w.ref_no} — {w.fg_name}</option>
                            ))}
                        </select>
                    </div>
                    <div>
                        <label className="block text-[10px] font-extrabold uppercase text-muted-foreground mb-1">Produk FG</label>
                        <select
                            className="h-8 w-full rounded-md border border-border bg-background px-3 text-xs"
                            value={form.fg_id}
                            onChange={(e) => patch("fg_id", parseInt(e.target.value))}
                        >
                            <option value={0}>Pilih produk...</option>
                            {MOCK_FG_PRODUCTS.map((p) => (
                                <option key={p.id} value={p.id}>{p.code} — {p.name}</option>
                            ))}
                        </select>
                    </div>
                    <div>
                        <label className="block text-[10px] font-extrabold uppercase text-muted-foreground mb-1">Qty Waste</label>
                        <input
                            type="number"
                            min={1}
                            className="h-8 w-full rounded-md border border-border bg-background px-3 text-xs font-mono"
                            value={form.qty_waste}
                            onChange={(e) => patch("qty_waste", parseInt(e.target.value) || 1)}
                        />
                    </div>
                    <div>
                        <label className="block text-[10px] font-extrabold uppercase text-muted-foreground mb-1">Alasan</label>
                        <input
                            className="h-8 w-full rounded-md border border-border bg-background px-3 text-xs"
                            value={form.alasan}
                            onChange={(e) => patch("alasan", e.target.value)}
                            placeholder="Jelaskan penyebab waste..."
                        />
                    </div>
                </div>
                <DialogFooter>
                    <Button variant="outline" size="sm" onClick={onClose}>Batal</Button>
                    <Button
                        size="sm"
                        className="bg-primary text-primary-foreground"
                        disabled={!valid}
                        onClick={() => {
                            onCreate(form);
                            onClose();
                            setForm({ wo_ref: "", fg_id: 0, qty_waste: 1, alasan: "" });
                        }}
                    >
                        Catat
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}

export function MockWasteFGPage() {
    usePageTitle("Waste FG");
    const { items, create, update } = useLocalStore<WasteFG>("manufacturing_waste_fg", SEED);
    const [search, setSearch] = useState("");
    const [createOpen, setCreateOpen] = useState(false);

    const wos: WO[] = useMemo(() => {
        try { return JSON.parse(localStorage.getItem("mock_store_manufacturing_wo") ?? "[]"); } catch { return []; }
    }, [createOpen]);

    const filtered = items.filter((r) =>
        !search ||
        r.ref_no.toLowerCase().includes(search.toLowerCase()) ||
        r.fg_name.toLowerCase().includes(search.toLowerCase())
    );

    const cols: ColumnDef<WasteFG>[] = [
        { id: "ref_no", header: "NO. WASTE", cell: ({ row: { original: r } }) => <span className="font-mono text-xs font-bold">{r.ref_no}</span> },
        { id: "wo_ref", header: "REF WO", cell: ({ row: { original: r } }) => <span className="font-mono text-xs">{r.wo_ref || "—"}</span> },
        { id: "fg", header: "PRODUK FG", cell: ({ row: { original: r } }) => (
            <div>
                <p className="text-xs font-bold">{r.fg_code}</p>
                <p className="text-[10px] text-muted-foreground">{r.fg_name}</p>
            </div>
        )},
        { id: "qty_waste", header: "QTY WASTE", cell: ({ row: { original: r } }) => <span className="font-mono text-xs font-bold text-red-600">{r.qty_waste}</span> },
        { id: "alasan", header: "ALASAN", cell: ({ row: { original: r } }) => <span className="text-xs text-muted-foreground">{r.alasan}</span> },
        { id: "tanggal", header: "DIBUAT", cell: ({ row: { original: r } }) => <span className="text-xs text-muted-foreground">{fmtDate(r.created_at)}</span> },
        {
            id: "status",
            header: "STATUS",
            cell: ({ row: { original: r } }) => (
                <span className={cn("inline-flex items-center rounded px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide",
                    r.status === "CONFIRMED" ? "bg-green-100 text-green-700" : "bg-zinc-100 text-zinc-700"
                )}>
                    {r.status === "CONFIRMED" ? "Dikonfirmasi" : "Draft"}
                </span>
            ),
        },
        {
            id: "actions",
            header: "",
            size: 60,
            cell: ({ row: { original: r } }) => (
                r.status === "DRAFT" ? (
                    <Button size="icon" variant="ghost" className="h-6 w-6 text-green-600 hover:bg-green-50" title="Konfirmasi" onClick={() => update(r.id, { status: "CONFIRMED" })}>
                        <CheckCircle2 className="h-3.5 w-3.5" />
                    </Button>
                ) : null
            ),
        },
    ];

    return (
        <>
            <Card className="rounded-md border border-border">
                <CardHeader className="flex flex-row items-center justify-between gap-3 px-4 py-3">
                    <div>
                        <h2 className="text-sm font-extrabold uppercase">Waste FG</h2>
                        <p className="text-xs text-muted-foreground">{filtered.length} entri</p>
                    </div>
                    <div className="flex items-center gap-2">
                        <InputGroup className="h-7 w-48">
                            <InputGroupAddon><Search className="h-3.5 w-3.5 text-muted-foreground" /></InputGroupAddon>
                            <InputGroupInput placeholder="Cari no. atau produk..." value={search} onChange={(e) => setSearch(e.target.value)} className="h-7 text-xs" />
                        </InputGroup>
                        <Button size="sm" className="h-7 gap-1 bg-primary text-primary-foreground text-xs" onClick={() => setCreateOpen(true)}>
                            <Plus className="h-3 w-3" />Catat Waste
                        </Button>
                    </div>
                </CardHeader>
                <CardContent className="px-4 pb-4 pt-0">
                    <DataTable<WasteFG, unknown>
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
            <CreateDialog open={createOpen} onClose={() => setCreateOpen(false)} wos={wos}
                onCreate={(f) => {
                    const fg = MOCK_FG_PRODUCTS.find((p) => p.id === f.fg_id)!;
                    create({
                        ref_no: nextRefNo("WASTE", items),
                        wo_ref: f.wo_ref,
                        fg_id: fg.id,
                        fg_name: fg.name,
                        fg_code: fg.code,
                        qty_waste: f.qty_waste,
                        alasan: f.alasan,
                        status: "DRAFT",
                        created_at: new Date().toISOString().slice(0, 10),
                    });
                }}
            />
        </>
    );
}
