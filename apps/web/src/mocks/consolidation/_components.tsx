// MOCK — shared presentation layer for consolidation views.
// Mandalika-app-v2 polish: KPI stat row + rounded-full status pills.
import type { LucideIcon } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";

// ── KPI stat row ────────────────────────────────────────────────────────────
export type ConsolKpi = {
    label: string;
    value: string | number;
    icon: LucideIcon;
    color: string;
    bg: string;
};

export function ConsolKpiRow({ items }: { items: ConsolKpi[] }) {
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

// ── Status pill (rounded-full, mandalika) ────────────────────────────────────
export function StatusPill({ cls, children }: { cls: string; children: React.ReactNode }) {
    return (
        <span className={cn("inline-flex items-center rounded-full px-2.5 py-0.5 text-[9px] font-black uppercase tracking-widest border", cls)}>
            {children}
        </span>
    );
}

// ── Rupiah helpers (supplier total_nilai is a pre-formatted string) ───────────
export function parseRupiah(s: string): number {
    const digits = s.replace(/[^0-9]/g, "");
    return digits ? Number(digits) : 0;
}

export function formatRupiah(n: number): string {
    return `Rp ${n.toLocaleString("id-ID")}`;
}
