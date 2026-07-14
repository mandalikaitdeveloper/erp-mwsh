import { ArrowDown, ArrowUp, RotateCcw } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export type MovementType = "IN" | "OUT" | "CORRECTION";

/** Shared IN/OUT/CORRECTION styling for the FG + RM stock-movement ledgers. */
export const MOVEMENT_TYPE_CONFIG: Record<
    MovementType,
    { label: string; cls: string; text: string; icon: LucideIcon }
> = {
    IN: { label: "IN", cls: "bg-emerald-50 text-emerald-700 border-emerald-200", text: "text-emerald-600", icon: ArrowDown },
    OUT: { label: "OUT", cls: "bg-red-50 text-red-700 border-red-200", text: "text-red-600", icon: ArrowUp },
    CORRECTION: { label: "KOREKSI", cls: "bg-amber-50 text-amber-700 border-amber-200", text: "text-amber-600", icon: RotateCcw },
};

export function MovementTypeBadge({ type }: { type: MovementType }) {
    const cfg = MOVEMENT_TYPE_CONFIG[type];
    const Icon = cfg.icon;
    return (
        <span className={cn("inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold border", cfg.cls)}>
            <Icon className="h-3 w-3" /> {cfg.label}
        </span>
    );
}
