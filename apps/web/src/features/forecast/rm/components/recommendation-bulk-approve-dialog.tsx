import { useState } from "react";
import type { PurchaseOrderCategoryDTO } from "@erp/shared";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { BULK_APPROVE_MAX_ROWS } from "@/features/purchase/po/candidates/candidates.bulk";
import { formatRmQuantity } from "../recommendation-state";
import type { RecommendationApprovalRow, useRecommendationBulkApprove } from "../use.recommendation-bulk";

type Approval = ReturnType<typeof useRecommendationBulkApprove>;
type Props = { approval: Approval; onKeep: (ids: string[]) => void };

const categoryLabels: Record<PurchaseOrderCategoryDTO, string> = {
    FRAGRANCE: "Fragrance",
    LOCAL: "Lokal",
    IMPORT: "Impor",
};

function ApprovalSelectionNotice({ approval, onKeep }: Props) {
    const categories = [...new Set(approval.eligible.map((row) => row.category))];
    const batches = categories.map((category) => {
        const rows = approval.eligible.filter((row) => row.category === category);
        return { category, count: rows.length, ids: rows.slice(0, BULK_APPROVE_MAX_ROWS).map((row) => row.key) };
    });

    return (
        <div role="group" aria-label="Sesuaikan pilihan WO" className="order-last w-full space-y-2 border-t border-border pt-2">
            <div className="flex flex-wrap items-center gap-2">
                <p role="status" className="mr-auto text-xs font-semibold text-foreground">
                    {approval.eligible.length} dari {approval.selectedCount} RM memenuhi syarat approve.
                </p>
                {batches.map(({ category, ids }) => (
                    <Button key={category} size="sm" variant="outline" disabled={approval.isPending} onClick={() => onKeep(ids)}>
                        Sisakan {ids.length} WO{batches.length > 1 && ` ${categoryLabels[category]}`}
                    </Button>
                ))}
            </div>
            <ul aria-label="Alasan pilihan perlu disesuaikan" className="max-h-24 list-disc space-y-1 overflow-y-auto pl-4 text-xs text-muted-foreground">
                {approval.skipped.map((row) => <li key={row.key}>{row.name} · {row.reason}</li>)}
                {approval.offPage > 0 && <li>{approval.offPage} RM dipilih dari halaman lain. Approval berlaku per halaman.</li>}
                {batches.length > 1 && <li>Pilih satu kategori pembelian per pengajuan.</li>}
                {batches.some(({ count }) => count > BULK_APPROVE_MAX_ROWS) && <li>Maksimal {BULK_APPROVE_MAX_ROWS} WO per pengajuan.</li>}
            </ul>
        </div>
    );
}

export function RecommendationBulkApproveDialog({ approval, onKeep }: Props) {
    const [review, setReview] = useState<readonly RecommendationApprovalRow[] | null>(null);
    if (!approval.canApprove && !review) return null;

    const changed = review !== null && !approval.isCurrent(review);
    const setOpen = (open: boolean) => {
        if (approval.isPending) return;
        if (!open) setReview(null);
        else if (approval.canConfirm) setReview(approval.eligible);
    };

    return (
        <>
            <Dialog open={review !== null} onOpenChange={setOpen}>
                <DialogTrigger asChild>
                    <Button size="sm" disabled={!approval.canConfirm || approval.isPending}>
                        {approval.canConfirm ? `Approve ${approval.selectedCount} WO` : "Approve WO"}
                    </Button>
                </DialogTrigger>
                {review && (
                    <DialogContent className="sm:max-w-lg" showCloseButton={!approval.isPending}>
                        <DialogHeader>
                            <DialogTitle>Konfirmasi approve Work Order</DialogTitle>
                            <DialogDescription>
                                Konfirmasi approval {review.length} WO kategori {categoryLabels[review[0]!.category]}.
                            </DialogDescription>
                        </DialogHeader>
                        <ul aria-label="WO yang akan disetujui" className="max-h-56 divide-y divide-border overflow-y-auto rounded-md border border-border">
                            {review.map((row) => (
                                <li key={row.key} className="flex flex-wrap items-baseline justify-between gap-x-3 px-3 py-2 text-sm">
                                    <span className="min-w-0 break-words font-medium">{row.name}</span>
                                    <span className="text-xs tabular-nums text-muted-foreground">
                                        WO #{row.workOrderId}{row.code && ` · ${row.code}`}{row.quantity !== null && ` · Qty ${formatRmQuantity(row.quantity)}`}
                                    </span>
                                </li>
                            ))}
                        </ul>
                        {changed && !approval.isPending && <p role="alert" className="text-sm text-destructive">Pilihan atau data WO berubah. Tutup dialog dan tinjau kembali.</p>}
                        <DialogFooter>
                            <Button size="sm" variant="outline" disabled={approval.isPending} onClick={() => setOpen(false)}>Batal</Button>
                            <Button size="sm" disabled={changed || approval.isPending}
                                onClick={async () => { if (await approval.approve(review)) setReview(null); }}>
                                {approval.isPending ? "Menyetujui..." : `Setujui ${review.length} WO`}
                            </Button>
                        </DialogFooter>
                    </DialogContent>
                )}
            </Dialog>
            {!approval.canConfirm && !review && <ApprovalSelectionNotice approval={approval} onKeep={onKeep} />}
        </>
    );
}
