import type { PurchaseOrderPaymentStatusDTO } from "@erp/shared/enums";
import { cn } from "@/lib/utils";

const labels: Record<PurchaseOrderPaymentStatusDTO, string> = { UNPAID: "Belum Dibayar", PARTIALLY_PAID: "Dibayar Sebagian", PAID: "Lunas" };
export function PurchaseOrderPaymentStatusBadge({ status, plain }: { status: PurchaseOrderPaymentStatusDTO; plain?: boolean }) {
    if (plain) return <span>{labels[status]}</span>;
    return <span className={cn("inline-flex rounded-full border px-2 py-0.5 text-[9px] font-black uppercase tracking-widest", status === "PAID" && "border-success/25 bg-success/10 text-success", status === "PARTIALLY_PAID" && "border-warning/25 bg-warning/10 text-warning", status === "UNPAID" && "border-border bg-muted text-muted-foreground")}>{labels[status]}</span>;
}
