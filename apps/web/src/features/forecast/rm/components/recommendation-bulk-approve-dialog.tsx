import { useState } from "react";
import type { PurchaseOrderCategoryDTO } from "@erp/shared";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { BULK_APPROVE_MAX_ROWS } from "@/features/purchase/po/candidates/candidates.bulk";
import { formatRmQuantity } from "../recommendation-state";
import type { useRecommendationBulkApprove } from "../use.recommendation-bulk";

type Approval = ReturnType<typeof useRecommendationBulkApprove>;
type Review = Pick<Approval, "eligible" | "skipped"> & { offPage: number };

const categoryLabels: Record<PurchaseOrderCategoryDTO, string> = {
    FRAGRANCE: "Fragrance",
    LOCAL: "Lokal",
    IMPORT: "Impor",
};

type Props = { approval: Approval; offPage: number };

export function RecommendationBulkApproveDialog({ approval, offPage }: Props) {
    const { eligible, skipped } = approval;
    const selectedCount = eligible.length + skipped.length + offPage;
    return (
        <>
            <ApprovalDialog approval={approval} offPage={offPage} />
            {approval.canApprove && (skipped.length > 0 || offPage > 0) && (
                <div role="group" aria-label="Kelayakan approval WO" className="order-last w-full space-y-1 border-t border-border pt-2">
                    <p role="status" className="text-xs font-semibold text-foreground">
                        {eligible.length} dari {selectedCount} RM bisa di-approve.
                    </p>
                    <ul className="max-h-24 list-disc space-y-1 overflow-y-auto pl-4 text-xs text-muted-foreground">
                        {skipped.map((row) => <li key={row.key}>{row.name} · {row.reason}</li>)}
                        {offPage > 0 && <li>{offPage} RM dipilih dari halaman lain. Approval berlaku per halaman.</li>}
                    </ul>
                </div>
            )}
        </>
    );
}

function ApprovalDialog({ approval, offPage }: Props) {
    const [review, setReview] = useState<Review | null>(null);
    const [category, setCategory] = useState<PurchaseOrderCategoryDTO | null>(null);
    const liveCategories = [...new Set(approval.eligible.map((row) => row.category))];
    if (!review && !liveCategories.length) return null;

    const categories = review ? [...new Set(review.eligible.map((row) => row.category))] : [];
    const categoryRows = review?.eligible.filter((row) => row.category === category) ?? [];
    const confirmed = categoryRows.slice(0, BULK_APPROVE_MAX_ROWS);
    const changed = !approval.isCurrent(confirmed);
    const otherCategoryCount = (review?.eligible.length ?? 0) - categoryRows.length;
    const overLimitCount = categoryRows.length - confirmed.length;
    const triggerLabel = liveCategories.length === 1 && approval.eligible.length <= BULK_APPROVE_MAX_ROWS
        ? `Approve ${approval.eligible.length} WO`
        : "Review approval WO";

    const setOpen = (open: boolean) => {
        if (approval.isPending) return;
        if (open) {
            setReview({ eligible: approval.eligible, skipped: approval.skipped, offPage });
            setCategory(liveCategories.length === 1 ? liveCategories[0]! : null);
        } else {
            setReview(null);
        }
    };

    return (
        <Dialog open={review !== null} onOpenChange={setOpen}>
            <DialogTrigger asChild>
                <Button size="sm" disabled={approval.isPending || !liveCategories.length}>{triggerLabel}</Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-lg" showCloseButton={!approval.isPending}>
                <DialogHeader>
                    <DialogTitle>Konfirmasi approve Work Order</DialogTitle>
                    <DialogDescription>
                        {category ? `Konfirmasi approval ${confirmed.length} WO kategori ${categoryLabels[category]}.` : "Pilih satu kategori pembelian untuk melihat WO yang akan disetujui."}
                    </DialogDescription>
                </DialogHeader>
                {categories.length > 1 && (
                    <div role="group" aria-label="Kategori pembelian" className="flex flex-wrap gap-2">
                        {categories.map((option) => (
                            <Button key={option} size="sm" variant={category === option ? "default" : "outline"}
                                aria-pressed={category === option} disabled={approval.isPending} onClick={() => setCategory(option)}>
                                {categoryLabels[option]}
                            </Button>
                        ))}
                    </div>
                )}
                {confirmed.length > 0 && (
                    <ul aria-label="WO yang akan disetujui" className="max-h-56 divide-y divide-border overflow-y-auto rounded-md border border-border">
                        {confirmed.map((row) => (
                            <li key={row.key} className="flex flex-wrap items-baseline justify-between gap-x-3 px-3 py-2 text-sm">
                                <span className="min-w-0 break-words font-medium">{row.name}</span>
                                <span className="text-xs tabular-nums text-muted-foreground">
                                    WO #{row.workOrderId}{row.code && ` · ${row.code}`}{row.quantity !== null && ` · Qty ${formatRmQuantity(row.quantity)}`}
                                </span>
                            </li>
                        ))}
                    </ul>
                )}
                {review && (review.skipped.length > 0 || review.offPage > 0 || (category && (otherCategoryCount > 0 || overLimitCount > 0))) && (
                    <div className="space-y-1 text-xs text-muted-foreground">
                        <p className="font-semibold text-foreground">Pilihan yang tidak diproses</p>
                        {review.skipped.length > 0 && <ul className="max-h-24 list-disc space-y-1 overflow-y-auto pl-4">
                            {review.skipped.map((row) => <li key={row.key}>{row.name} · {row.reason}</li>)}
                        </ul>}
                        {review.offPage > 0 && <p>{review.offPage} RM dipilih dari halaman lain. Buka halaman tersebut untuk approve.</p>}
                        {category && otherCategoryCount > 0 && <p>{otherCategoryCount} WO dari kategori pembelian lain.</p>}
                        {overLimitCount > 0 && <p>{overLimitCount} WO melebihi batas {BULK_APPROVE_MAX_ROWS} WO per pengajuan.</p>}
                    </div>
                )}
                {changed && !approval.isPending && <p role="alert" className="text-sm text-destructive">Pilihan atau data WO berubah. Tutup dialog dan tinjau kembali.</p>}
                <DialogFooter>
                    <Button size="sm" variant="outline" disabled={approval.isPending} onClick={() => setOpen(false)}>Batal</Button>
                    <Button size="sm" disabled={!category || !confirmed.length || changed || approval.isPending}
                        onClick={async () => { if (category && await approval.approve(category, confirmed)) setReview(null); }}>
                        {approval.isPending ? "Menyetujui..." : category ? `Setujui ${confirmed.length} WO` : "Setujui WO"}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
