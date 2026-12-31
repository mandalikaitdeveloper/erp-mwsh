import { AlertTriangle, Clock } from "lucide-react";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { cn } from "@/lib/utils";
import { poProcessDeadline, poProcessDeadlineText, type PoProcessDeadlineResult } from "../po-process-deadline";

const TONE_CLASS: Record<PoProcessDeadlineResult["tone"], string> = {
    normal: "text-muted-foreground",
    soon: "text-warning",
    overdue: "font-semibold text-destructive",
};

/** `line` carries its own label (list row and card); `value` sits under the label of a detail fact. */
export function PoProcessDeadline({ po, variant = "line", className }: {
    po: Pick<ResponsePurchaseOrderDTO, "status" | "created_at">;
    variant?: "line" | "value";
    className?: string;
}) {
    const result = poProcessDeadline(po, new Date());
    if (result === null) return null;
    const { label, date, suffix } = poProcessDeadlineText(result);
    const Icon = result.tone === "overdue" ? AlertTriangle : Clock;
    const text = `${variant === "line" ? `${label}: ` : ""}${date}${suffix ? ` · ${suffix}` : ""}`;
    return (
        <span className={cn("flex items-start gap-1", variant === "line" && "text-[11px]", TONE_CLASS[result.tone], className)}>
            {variant === "line" && <Icon aria-hidden className="mt-0.5 size-3 shrink-0" />}
            {text}
        </span>
    );
}
