import { useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { cn, ParseDate, formatQuantity } from "@/lib/utils";
import { usePeriodMovements, usePeriodSnapshot } from "../use.period";

type EntityFilter = "ALL" | "FG" | "RM";
type DetailTab = "snapshot" | "movements";

interface PeriodDetailDialogProps {
    locationId: number;
    locationLabel: string;
    year: number;
    month: number;
    onClose: () => void;
}

const MOVEMENT_BADGE: Record<string, string> = {
    IN: "bg-emerald-50 text-emerald-700 border-emerald-200",
    OUT: "bg-destructive/10 text-destructive border-destructive/20",
    CORRECTION: "bg-amber-50 text-amber-700 border-amber-200",
};

export function PeriodDetailDialog({ locationId, locationLabel, year, month, onClose }: PeriodDetailDialogProps) {
    const [tab, setTab] = useState<DetailTab>("snapshot");
    const [entity, setEntity] = useState<EntityFilter>("ALL");
    const entityParam = entity === "ALL" ? undefined : entity;

    const snapshot = usePeriodSnapshot(locationId, { year, month, entity_type: entityParam }, tab === "snapshot");
    const movements = usePeriodMovements(locationId, { year, month, entity_type: entityParam }, tab === "movements");

    const items = snapshot.data?.items ?? [];
    const moves = movements.data?.data ?? [];

    return (
        <Dialog open onOpenChange={(v) => { if (!v) onClose(); }}>
            <DialogContent className="sm:max-w-3xl">
                <DialogHeader>
                    <DialogTitle>
                        Periode {month}/{year} — <span className="text-muted-foreground font-medium">{locationLabel}</span>
                    </DialogTitle>
                </DialogHeader>

                <div className="flex items-center justify-between gap-3 border-b border-border pb-3">
                    <div className="flex gap-1">
                        {(["snapshot", "movements"] as const).map((t) => (
                            <button key={t} type="button" onClick={() => setTab(t)}
                                className={cn("rounded-md px-3 py-1.5 text-xs font-bold transition-colors",
                                    tab === t ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted")}>
                                {t === "snapshot" ? "Snapshot Stok" : "Pergerakan"}
                            </button>
                        ))}
                    </div>
                    <div className="flex gap-1">
                        {(["ALL", "FG", "RM"] as const).map((e) => (
                            <button key={e} type="button" onClick={() => setEntity(e)}
                                className={cn("rounded-md border px-2.5 py-1 text-[10px] font-black uppercase transition-colors",
                                    entity === e ? "border-primary bg-primary/5 text-primary" : "border-border text-muted-foreground hover:border-primary/40")}>
                                {e === "ALL" ? "Semua" : e}
                            </button>
                        ))}
                    </div>
                </div>

                <div className="max-h-[55vh] overflow-auto">
                    {tab === "snapshot" ? (
                        snapshot.isLoading ? <TableSkeleton /> : (
                            <table className="w-full text-sm">
                                <thead className="sticky top-0 bg-card">
                                    <tr className="border-b border-border text-left text-[9px] font-black uppercase text-muted-foreground">
                                        <th className="py-2 pr-3">Tipe</th>
                                        <th className="py-2 pr-3">Kode</th>
                                        <th className="py-2 pr-3">Nama</th>
                                        <th className="py-2 pl-3 text-right">Qty</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {items.length === 0 ? (
                                        <tr><td colSpan={4} className="py-8 text-center text-muted-foreground">Tidak ada item snapshot.</td></tr>
                                    ) : items.map((it) => (
                                        <tr key={`${it.entity_type}-${it.entity_id}`} className="border-b border-border/60">
                                            <td className="py-2 pr-3"><EntityBadge type={it.entity_type} /></td>
                                            <td className="py-2 pr-3 font-mono text-xs text-muted-foreground">{it.code || "-"}</td>
                                            <td className="py-2 pr-3 font-medium text-foreground">{it.name || "-"}</td>
                                            <td className="py-2 pl-3 text-right font-mono font-bold text-foreground">{formatQuantity(it.qty)}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        )
                    ) : (
                        movements.isLoading ? <TableSkeleton /> : (
                            <table className="w-full text-sm">
                                <thead className="sticky top-0 bg-card">
                                    <tr className="border-b border-border text-left text-[9px] font-black uppercase text-muted-foreground">
                                        <th className="py-2 pr-3">Tanggal</th>
                                        <th className="py-2 pr-3">Tipe</th>
                                        <th className="py-2 pr-3">Arah</th>
                                        <th className="py-2 pr-3 text-right">Qty</th>
                                        <th className="py-2 pr-3 text-right">Sebelum</th>
                                        <th className="py-2 pr-3 text-right">Sesudah</th>
                                        <th className="py-2 pr-3">Alasan</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {moves.length === 0 ? (
                                        <tr><td colSpan={7} className="py-8 text-center text-muted-foreground">Tidak ada pergerakan stok.</td></tr>
                                    ) : moves.map((m) => (
                                        <tr key={m.id} className="border-b border-border/60">
                                            <td className="py-2 pr-3 whitespace-nowrap text-xs text-muted-foreground">{ParseDate(m.created_at)}</td>
                                            <td className="py-2 pr-3"><EntityBadge type={m.entity_type} /></td>
                                            <td className="py-2 pr-3">
                                                <span className={cn("rounded border px-1.5 py-0.5 text-[10px] font-black", MOVEMENT_BADGE[m.type])}>{m.type}</span>
                                            </td>
                                            <td className="py-2 pr-3 text-right font-mono font-bold text-foreground">{formatQuantity(m.qty)}</td>
                                            <td className="py-2 pr-3 text-right font-mono text-muted-foreground">{formatQuantity(m.qty_before)}</td>
                                            <td className="py-2 pr-3 text-right font-mono text-foreground">{formatQuantity(m.qty_after)}</td>
                                            <td className="py-2 pr-3 text-xs text-muted-foreground">{m.reason}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        )
                    )}
                </div>
            </DialogContent>
        </Dialog>
    );
}

function EntityBadge({ type }: { type: "FG" | "RM" }) {
    return (
        <span className={cn("rounded border px-1.5 py-0.5 text-[10px] font-black",
            type === "FG" ? "border-sky-200 bg-sky-50 text-sky-700" : "border-violet-200 bg-violet-50 text-violet-700")}>
            {type}
        </span>
    );
}
