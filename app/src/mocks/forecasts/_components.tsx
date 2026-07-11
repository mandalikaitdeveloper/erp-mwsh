// MOCK — shared presentation layer for forecasts views.
// Mandalika-app-v2 polish: KPI stat row + distribution viz + refined table cells.
// No apiFetch — pure presentation over local-store data.
import type { LucideIcon } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";

// ── KPI stat row ────────────────────────────────────────────────────────────
export type ForecastKpi = {
    label: string;
    value: string | number;
    icon: LucideIcon;
    color: string;
    bg: string;
};

export function ForecastKpiRow({ items }: { items: ForecastKpi[] }) {
    return (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {items.map((s) => (
                <Card key={s.label} className="border-border/60 shadow-none">
                    <CardContent className="p-4 flex items-center gap-3">
                        <div className={cn("h-10 w-10 rounded-xl flex items-center justify-center shrink-0", s.bg)}>
                            <s.icon className={cn("h-4.5 w-4.5", s.color)} />
                        </div>
                        <div className="min-w-0">
                            <p className="text-[10px] font-black text-muted-foreground uppercase tracking-widest truncate">{s.label}</p>
                            <h3 className="text-xl font-black text-foreground tabular-nums truncate">
                                {typeof s.value === "number" ? s.value.toLocaleString("id-ID") : s.value}
                            </h3>
                        </div>
                    </CardContent>
                </Card>
            ))}
        </div>
    );
}

// ── Segmented distribution bar (accuracy bands / target status) ───────────────
export type Segment = { key: string; label: string; value: number; bar: string; dot: string };

export function SegmentBar({ title, segments }: { title: string; segments: Segment[] }) {
    const total = segments.reduce((acc, s) => acc + s.value, 0);
    return (
        <Card className="border-border/60 shadow-none">
            <CardContent className="p-4 flex flex-col gap-3">
                <div className="flex items-center justify-between">
                    <p className="text-[10px] font-black text-muted-foreground uppercase tracking-widest">{title}</p>
                    <span className="text-[10px] font-black text-muted-foreground tabular-nums">{total} entri</span>
                </div>
                <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-muted">
                    {segments.map((seg) =>
                        seg.value ? (
                            <div key={seg.key} className={seg.bar} style={{ width: `${(seg.value / (total || 1)) * 100}%` }} title={`${seg.label}: ${seg.value}`} />
                        ) : null,
                    )}
                </div>
                <div className="flex flex-wrap gap-x-5 gap-y-1.5">
                    {segments.map((seg) => (
                        <div key={seg.key} className="flex items-center gap-1.5">
                            <span className={cn("h-2 w-2 rounded-full", seg.dot)} />
                            <span className="text-[11px] font-semibold text-muted-foreground">{seg.label}</span>
                            <span className="text-[11px] font-black tabular-nums">{seg.value}</span>
                        </div>
                    ))}
                </div>
            </CardContent>
        </Card>
    );
}

// ── Top-N horizontal bar (largest forecast/aktual gaps by product) ────────────
export function GapBar({ title, icon: Icon, rows }: { title: string; icon: LucideIcon; rows: { label: string; value: number }[] }) {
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
                    <p className="text-xs text-muted-foreground py-2">Tidak ada data.</p>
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

// ── Inline accuracy progress (table cell) ─────────────────────────────────────
function accuracyTone(value: number): { bar: string; text: string } {
    if (value >= 80) return { bar: "bg-emerald-500", text: "text-emerald-700" };
    if (value >= 60) return { bar: "bg-amber-500", text: "text-amber-600" };
    return { bar: "bg-red-500", text: "text-red-600" };
}

export function AccuracyBar({ value }: { value: number }) {
    const tone = accuracyTone(value);
    return (
        <div className="flex items-center gap-2 min-w-[96px]">
            <div className="flex-1 h-1.5 rounded-full bg-muted overflow-hidden">
                <div className={cn("h-full rounded-full", tone.bar)} style={{ width: `${Math.min(100, Math.max(0, value))}%` }} />
            </div>
            <span className={cn("font-mono text-xs font-black tabular-nums w-10 text-right", tone.text)}>{value}%</span>
        </div>
    );
}

// ── Colored delta value (selisih) ─────────────────────────────────────────────
export function DeltaBadge({ value, suffix = "" }: { value: number; suffix?: string }) {
    const tone = value < 0 ? "text-red-600" : value > 0 ? "text-emerald-700" : "text-muted-foreground";
    const sign = value > 0 ? "+" : "";
    return (
        <span className={cn("font-mono text-xs font-bold tabular-nums", tone)}>
            {sign}
            {value.toLocaleString("id-ID")}
            {suffix}
        </span>
    );
}
