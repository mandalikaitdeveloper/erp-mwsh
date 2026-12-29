import type { ReactNode } from "react";
import { AlertTriangle, FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import type { PurchaseOrderListTab } from "../po-list-tabs";

/** Empty text of each tab (ui.md → States). */
export const PO_LIST_EMPTY_TITLES: Record<PurchaseOrderListTab, string> = {
    draft: "Belum ada draft PO",
    waiting_approval: "Tidak ada PO menunggu persetujuan",
    revision: "Tidak ada PO yang perlu direvisi",
    ordered: "Belum ada PO yang dipesan",
    cancelled: "Tidak ada PO yang dibatalkan",
};

/** Empty text of a search or filter with no hit (ui.md → States). */
export const PO_LIST_NO_MATCH_TITLE = "Tidak ada PO yang cocok";

export function PurchaseOrderEmptyState({
    title = "Belum ada Pesanan Pembelian (PO)",
    hint = "Buat PO baru atau sesuaikan filter.",
    action,
}: { title?: string; hint?: string | null; action?: ReactNode } = {}) {
    return (
        <div className="flex flex-col items-center justify-center gap-3 px-4 py-16 text-center">
            <div className="rounded-md bg-primary/10 p-3 ring-1 ring-primary/20">
                <FileText className="size-6 text-primary" aria-hidden />
            </div>
            <div className="space-y-1">
                <p className="text-sm font-bold text-foreground">{title}</p>
                {hint !== null && <p className="text-xs text-muted-foreground">{hint}</p>}
            </div>
            {action}
        </div>
    );
}

export function PurchaseOrderListError({ onRetry }: { onRetry: () => void }) {
    return (
        <div className="flex flex-col items-center justify-center gap-3 py-16 text-center">
            <AlertTriangle className="h-10 w-10 text-destructive" aria-hidden />
            <p className="text-sm font-semibold">Gagal memuat daftar PO</p>
            <Button variant="outline" size="sm" onClick={onRetry}>Coba lagi</Button>
        </div>
    );
}

export const PurchaseOrderListSkeleton = () => <TableSkeleton />;

/**
 * The one state below the PO identifier (BR10, ui.md → PO list): "Revisi diminta" for a draft with a correction
 * request, else "<n> persyaratan belum terpenuhi" for a draft with blockers. Text carries the meaning, not color.
 */
export function PurchaseOrderRowState({ po }: { po: Pick<ResponsePurchaseOrderDTO, "status" | "correction_requested" | "blocker_count"> }) {
    if (po.status !== "DRAFT") return null;
    if (po.correction_requested) {
        return (
            <Badge
                variant="outline"
                aria-label="PO perlu koreksi"
                className="w-fit border-warning bg-warning px-2 py-0.5 text-[10px] font-bold text-warning-foreground"
            >
                <AlertTriangle aria-hidden />
                Revisi diminta
            </Badge>
        );
    }
    if (po.blocker_count !== null && po.blocker_count !== undefined && po.blocker_count > 0) {
        return <span className="text-[10px] font-semibold text-muted-foreground">{po.blocker_count} persyaratan belum terpenuhi</span>;
    }
    return null;
}
