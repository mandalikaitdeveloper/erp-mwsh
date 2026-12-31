import type { ReactNode } from "react";
import { Merge } from "lucide-react";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { Button } from "@/components/ui/button";
import { usePermissions } from "@/features/auth/use.permissions";
import { MERGE_DRAFTS_MAX, MERGE_DRAFTS_MIN } from "../merge/merge-limits";
import { PO_BLOCKER_ACTION_TEXT } from "../po-blocker-text";
import { poPermission, type PurchaseOrderCategory } from "../po-permissions";
import { usePurchaseApprovalPolicy } from "../use.po";
import type { PurchaseOrderPanelRequest } from "./po-action-panels";
import { PurchaseOrderCategoryRadio } from "./po-category-radio";

interface PurchaseOrderListHeaderProps {
    category: PurchaseOrderCategory | undefined;
    categories: readonly { value: PurchaseOrderCategory; label: string }[];
    onCategoryChange: (value: PurchaseOrderCategory) => void;
    actions?: ReactNode;
}

export function PurchaseOrderListHeader({ category, categories, onCategoryChange, actions }: PurchaseOrderListHeaderProps) {
    return (
        <header className="flex min-w-0 flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
                <h1 className="min-w-0 text-balance text-xl sm:text-2xl font-bold tracking-tight text-primary">Pesanan Pembelian (PO)</h1>
                {actions}
            </div>
            <PurchaseOrderCategoryRadio compact category={category} categories={categories} onCategoryChange={onCategoryChange} />
        </header>
    );
}

/** The text of a bulk submit with the approval setting off (BR6): a bulk request carries no document, so each PO publishes alone. */
export const BULK_SINGLE_PUBLISH_HINT = "Terbitkan satu per satu dengan Dokumen PO TTD CSCO";

/** Beside "Ajukan Persetujuan (n)": shown only when the saved setting is off. An unloaded policy shows nothing (no guess). */
export function PurchaseOrderBulkSubmitHint() {
    const { policy } = usePurchaseApprovalPolicy(true);
    if (policy?.po_approval_enabled !== false) return null;
    return <span className="text-xs text-muted-foreground">{BULK_SINGLE_PUBLISH_HINT}</span>;
}

type MergeRow = Pick<ResponsePurchaseOrderDTO, "slug" | "category" | "supplier">;

/**
 * Toolbar action of the Draft and Revision tabs: "Gabungkan (n)" for 2 or more selected rows (AC10). It needs the write key of
 * every row category. Above 10 rows, or with rows of two suppliers, it is disabled with its reason (AC12). The first row is the
 * main draft of the panel "Gabung Draft" (draft-move-panel BR14); the server stays the authority (the panel shows the refusals of the preview).
 */
export function PurchaseOrderMergeAction({ rows, onOpenPanel }: { rows: readonly MergeRow[]; onOpenPanel?: (request: PurchaseOrderPanelRequest) => void }) {
    const { has } = usePermissions();
    if (onOpenPanel === undefined || rows.length < MERGE_DRAFTS_MIN) return null;
    if (!rows.every((row) => has(poPermission(row.category, "write")))) return null;
    const label = `Gabungkan (${rows.length})`;
    const reason = rows.length > MERGE_DRAFTS_MAX
        ? `Pilih maksimal ${MERGE_DRAFTS_MAX} draft`
        : new Set(rows.map((row) => row.supplier.slug)).size > 1 ? PO_BLOCKER_ACTION_TEXT.PICK_SAME_SUPPLIER : null;
    return (
        <div className="flex items-center gap-2">
            <Button
                type="button" variant="outline" size="sm" disabled={reason !== null}
                onClick={(event) => onOpenPanel({ kind: "merge", slugs: rows.map((row) => row.slug), opener: event.currentTarget })}
            >
                <Merge className="size-4" aria-hidden />
                {label}
            </Button>
            {reason !== null && <span className="text-xs text-destructive">{reason}</span>}
        </div>
    );
}
