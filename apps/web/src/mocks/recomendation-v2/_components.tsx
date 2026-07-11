// MOCK — shared presentation layer for recomendation-v2 views.
// Mandalika-app-v2 polish: KPI stat row + data-viz + refined table scaffold.
// No apiFetch — pure presentation over seed data.
import { Download, Search } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Card, CardHeader, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { DataTable } from "@/components/ui/table/data";
import { cn } from "@/lib/utils";
import type { ColumnDef } from "@tanstack/react-table";
import { PRIORITAS_CLS, type Prioritas } from "./_types";

// ── KPI stat row ────────────────────────────────────────────────────────────
export type RecomKpi = {
    label: string;
    value: string | number;
    icon: LucideIcon;
    color: string;
    bg: string;
};

export function RecomKpiRow({ items }: { items: RecomKpi[] }) {
    return (
        <div className={cn("grid grid-cols-2 gap-4", items.length === 4 ? "lg:grid-cols-4" : "lg:grid-cols-3")}>
            {items.map((s) => (
                <Card key={s.label} className="border-border/60 shadow-none">
                    <CardContent className="p-4 flex items-center gap-3">
                        <div className={cn("h-10 w-10 rounded-xl flex items-center justify-center shrink-0", s.bg)}>
                            <s.icon className={cn("h-4.5 w-4.5", s.color)} />
                        </div>
                        <div className="min-w-0">
                            <p className="text-[10px] font-black text-muted-foreground uppercase tracking-widest truncate">{s.label}</p>
                            <h3 className="text-xl font-black text-foreground tabular-nums">
                                {typeof s.value === "number" ? s.value.toLocaleString("id-ID") : s.value}
                            </h3>
                        </div>
                    </CardContent>
                </Card>
            ))}
        </div>
    );
}

// ── Priority distribution (FFO) ──────────────────────────────────────────────
const PRIORITY_SEG: { key: Prioritas; label: string; bar: string; dot: string }[] = [
    { key: "TINGGI", label: "Tinggi", bar: "bg-red-500", dot: "bg-red-500" },
    { key: "SEDANG", label: "Sedang", bar: "bg-amber-500", dot: "bg-amber-500" },
    { key: "RENDAH", label: "Rendah", bar: "bg-emerald-500", dot: "bg-emerald-500" },
];

export function PriorityBar({ counts }: { counts: Record<Prioritas, number> }) {
    const total = (counts.TINGGI ?? 0) + (counts.SEDANG ?? 0) + (counts.RENDAH ?? 0);
    return (
        <Card className="border-border/60 shadow-none">
            <CardContent className="p-4 flex flex-col gap-3">
                <div className="flex items-center justify-between">
                    <p className="text-[10px] font-black text-muted-foreground uppercase tracking-widest">Distribusi Prioritas</p>
                    <span className="text-[10px] font-black text-muted-foreground tabular-nums">{total} produk</span>
                </div>
                <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-muted">
                    {PRIORITY_SEG.map((seg) => {
                        const v = counts[seg.key] ?? 0;
                        if (!v) return null;
                        return <div key={seg.key} className={seg.bar} style={{ width: `${(v / (total || 1)) * 100}%` }} title={`${seg.label}: ${v}`} />;
                    })}
                </div>
                <div className="flex flex-wrap gap-x-5 gap-y-1.5">
                    {PRIORITY_SEG.map((seg) => (
                        <div key={seg.key} className="flex items-center gap-1.5">
                            <span className={cn("h-2 w-2 rounded-full", seg.dot)} />
                            <span className="text-[11px] font-semibold text-muted-foreground">{seg.label}</span>
                            <span className="text-[11px] font-black tabular-nums">{counts[seg.key] ?? 0}</span>
                        </div>
                    ))}
                </div>
            </CardContent>
        </Card>
    );
}

// ── Top contributors bar (FP inter/local by outlet, tester by distributor) ────
export function GroupBar({ title, icon: Icon, rows }: { title: string; icon: LucideIcon; rows: { label: string; value: number }[] }) {
    const top = [...rows].sort((a, b) => b.value - a.value).slice(0, 5);
    const max = Math.max(...top.map((r) => r.value), 1);
    return (
        <Card className="border-border/60 shadow-none">
            <CardContent className="p-4 flex flex-col gap-3">
                <div className="flex items-center gap-2">
                    <Icon className="h-3.5 w-3.5 text-primary" />
                    <p className="text-[10px] font-black text-muted-foreground uppercase tracking-widest">{title}</p>
                </div>
                {top.length === 0 ? (
                    <p className="text-xs text-muted-foreground py-2">Tidak ada rekomendasi.</p>
                ) : (
                    <div className="flex flex-col gap-2">
                        {top.map((r) => (
                            <div key={r.label} className="flex items-center gap-3">
                                <span className="w-36 shrink-0 truncate text-[11px] font-semibold text-foreground/80" title={r.label}>{r.label}</span>
                                <div className="flex-1 h-2 rounded-full bg-primary/10 overflow-hidden">
                                    <div className="h-full rounded-full bg-primary" style={{ width: `${(r.value / max) * 100}%` }} />
                                </div>
                                <span className="w-12 shrink-0 text-right font-mono text-[11px] font-black text-primary tabular-nums">{r.value.toLocaleString("id-ID")}</span>
                            </div>
                        ))}
                    </div>
                )}
            </CardContent>
        </Card>
    );
}

// ── Inline rekomendasi bar (table cell) ──────────────────────────────────────
export function RekomBar({ value, max }: { value: number; max: number }) {
    if (value <= 0) {
        return <span className="font-mono text-xs text-muted-foreground">—</span>;
    }
    return (
        <div className="flex items-center gap-2 min-w-[96px]">
            <div className="flex-1 h-1.5 rounded-full bg-primary/10 overflow-hidden">
                <div className="h-full rounded-full bg-primary" style={{ width: `${Math.min(100, (value / (max || 1)) * 100)}%` }} />
            </div>
            <span className="font-mono text-xs font-bold text-primary tabular-nums">{value.toLocaleString("id-ID")}</span>
        </div>
    );
}

// ── Coverage badge (stok vs kebutuhan) ───────────────────────────────────────
export function CoverageBadge({ needsMore }: { needsMore: boolean }) {
    return (
        <span
            className={cn(
                "inline-flex items-center rounded px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide border",
                needsMore ? "bg-amber-100 text-amber-700 border-amber-200" : "bg-emerald-100 text-emerald-700 border-emerald-200",
            )}
        >
            {needsMore ? "Perlu Suplai" : "Cukup"}
        </span>
    );
}

export function PriorityBadge({ value }: { value: Prioritas }) {
    return (
        <span className={cn("inline-flex items-center rounded px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide border", PRIORITAS_CLS[value])}>
            {value}
        </span>
    );
}

// ── Page scaffold ─────────────────────────────────────────────────────────────
export type RecomScaffoldProps<T> = {
    title: string;
    subtitle: string;
    kpis: RecomKpi[];
    viz?: React.ReactNode;
    searchPlaceholder: string;
    search: string;
    onSearch: (v: string) => void;
    periods: string[];
    periode: string;
    onPeriode: (p: string) => void;
    columns: ColumnDef<T>[];
    data: T[];
};

export function RecomScaffold<T>({
    title, subtitle, kpis, viz, searchPlaceholder, search, onSearch, periods, periode, onPeriode, columns, data,
}: RecomScaffoldProps<T>) {
    return (
        <div className="flex flex-col gap-5">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold tracking-tight bg-linear-to-r from-primary to-primary/60 bg-clip-text text-transparent uppercase">{title}</h1>
                    <p className="text-sm text-muted-foreground font-medium">{subtitle}</p>
                </div>
                <Button variant="outline" size="sm" disabled><Download className="h-4 w-4 mr-2" />Export</Button>
            </div>

            <RecomKpiRow items={kpis} />

            {viz}

            <Card className="rounded-md border-border shadow-none">
                <CardHeader className="p-4 md:p-6 flex flex-col sm:flex-row sm:items-center gap-3">
                    <InputGroup className="w-full sm:w-72 bg-white">
                        <InputGroupAddon><Search className="h-4 w-4 text-slate-400" /></InputGroupAddon>
                        <InputGroupInput placeholder={searchPlaceholder} value={search} className="h-9 text-xs" onChange={(e) => onSearch(e.target.value)} />
                    </InputGroup>
                    <div className="flex gap-2">
                        {periods.map((p) => (
                            <button
                                key={p}
                                onClick={() => onPeriode(p)}
                                className={cn(
                                    "px-2.5 py-1 rounded text-[10px] font-extrabold uppercase border transition-colors",
                                    periode === p ? "bg-primary text-primary-foreground border-primary" : "border-border text-muted-foreground hover:border-primary/50",
                                )}
                            >
                                {p}
                            </button>
                        ))}
                    </div>
                </CardHeader>
                <CardContent className="p-6 border-t border-border">
                    <DataTable columns={columns} data={data} page={1} pageSize={25} total={data.length} onPageChange={() => {}} onPageSizeChange={() => {}} />
                </CardContent>
            </Card>
        </div>
    );
}
