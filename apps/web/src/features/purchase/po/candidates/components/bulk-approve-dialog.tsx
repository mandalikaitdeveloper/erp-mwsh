import { useState } from "react";
import { useAtomValue } from "jotai";
import { isActAsAtom } from "@/features/auth/auth.store";
import { ACT_AS_APPROVE_REASON } from "../use.candidates";
import type { PurchaseOrderCategoryDTO } from "@erp/shared";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { formatQuantity } from "@/lib/utils";
import {
    BULK_APPROVE_MAX_ROWS,
    bulkApproveActionLabel,
    bulkApproveCategories,
    confirmBulkApprove,
    isBulkReviewCurrent,
    type BulkApproveReviewRow,
    type BulkApproveSkippedRow,
} from "../candidates.bulk";
import { PURCHASE_ORDER_CATEGORY_LABELS } from "@/features/purchase/po/po.labels";

type BulkApproveDialogProps = {
    /** Eligible WO of the selection, live: the dialog checks them again before submit (AB8). */
    eligible: readonly BulkApproveReviewRow[];
    skipped: readonly BulkApproveSkippedRow[];
    /** Recommendation pages on the server: selected materials of other pages are not sent. */
    offPageCount?: number;
    isPending: boolean;
    /** Sends the confirmed WO; resolves true when the dialog may close. */
    onApprove: (category: PurchaseOrderCategoryDTO, confirmed: readonly BulkApproveReviewRow[]) => Promise<boolean>;
};

type Review = { eligible: readonly BulkApproveReviewRow[]; skipped: readonly BulkApproveSkippedRow[]; offPageCount: number };

/** Toolbar action and confirmation of the bulk WO approval, shared by Recommendation and Purchase Draft (AC24, AC25). */
export function BulkApproveDialog({ eligible, skipped, offPageCount = 0, isPending, onApprove }: BulkApproveDialogProps) {
    // The dialog lists the snapshot taken at open; the live rows only decide whether that snapshot is still current.
    const [review, setReview] = useState<Review | null>(null);
    const [category, setCategory] = useState<PurchaseOrderCategoryDTO | null>(null);
    const triggerLabel = bulkApproveActionLabel(eligible);
    // The WO approve is `forbidActAs` (api.md:252): the dialog applies the rule for every caller, Forecast included (P1-R2-F4).
    const actAs = useAtomValue(isActAsAtom);
    if (review === null && triggerLabel === null) return null;
    if (review === null && actAs) {
        return (
            <span className="flex flex-wrap items-center gap-2">
                <Button size="sm" disabled>{triggerLabel}</Button>
                <span className="text-xs text-muted-foreground">{ACT_AS_APPROVE_REASON}</span>
            </span>
        );
    }

    const categories = review ? bulkApproveCategories(review.eligible) : [];
    const { confirmed, overLimitCount, otherCategoryCount } = confirmBulkApprove(review?.eligible ?? [], category);
    const changed = !isBulkReviewCurrent(confirmed, eligible);
    const hasNotes = review !== null && (review.skipped.length > 0 || review.offPageCount > 0 || (category !== null && (otherCategoryCount > 0 || overLimitCount > 0)));

    const setOpen = (open: boolean) => {
        if (isPending) return;
        if (!open) {
            setReview(null);
            return;
        }
        const snapshot = bulkApproveCategories(eligible);
        setReview({ eligible, skipped, offPageCount });
        setCategory(snapshot.length === 1 ? snapshot[0]! : null);
    };

    return (
        <Dialog open={review !== null} onOpenChange={setOpen}>
            <DialogTrigger asChild>
                <Button size="sm" disabled={isPending || triggerLabel === null}>{triggerLabel ?? "Setujui WO"}</Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-lg" showCloseButton={!isPending}>
                <DialogHeader>
                    <DialogTitle>Konfirmasi persetujuan Work Order</DialogTitle>
                    <DialogDescription>
                        {category
                            ? `Setujui ${confirmed.length} WO kategori ${PURCHASE_ORDER_CATEGORY_LABELS[category]}?`
                            : "Pilih satu kategori pembelian untuk melihat WO yang akan disetujui."}
                    </DialogDescription>
                </DialogHeader>
                {categories.length > 1 && (
                    <div role="group" aria-label="Kategori pembelian" className="flex flex-wrap gap-2">
                        {categories.map((option) => (
                            <Button key={option} size="sm" variant={category === option ? "default" : "outline"}
                                aria-pressed={category === option} disabled={isPending} onClick={() => setCategory(option)}>
                                {PURCHASE_ORDER_CATEGORY_LABELS[option]}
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
                                    WO #{row.workOrderId}{row.code && ` · ${row.code}`}{row.quantity !== null && ` · Qty ${formatQuantity(row.quantity)}`}
                                </span>
                            </li>
                        ))}
                    </ul>
                )}
                {hasNotes && (
                    <div className="space-y-1 text-xs text-muted-foreground">
                        <p className="font-semibold text-foreground">Pilihan yang tidak diproses</p>
                        {review.skipped.length > 0 && (
                            <ul className="max-h-24 list-disc space-y-1 overflow-y-auto pl-4">
                                {review.skipped.map((row) => <li key={row.key}>{row.name} · {row.reason}</li>)}
                            </ul>
                        )}
                        {review.offPageCount > 0 && <p>{review.offPageCount} RM dipilih dari halaman lain. Buka halaman tersebut untuk approve.</p>}
                        {category && otherCategoryCount > 0 && <p>{otherCategoryCount} WO dari kategori pembelian lain.</p>}
                        {overLimitCount > 0 && <p>{overLimitCount} WO melebihi batas {BULK_APPROVE_MAX_ROWS} WO per pengajuan.</p>}
                    </div>
                )}
                {actAs && <p role="alert" className="text-sm text-destructive">{ACT_AS_APPROVE_REASON}</p>}
                {changed && confirmed.length > 0 && !isPending && (
                    <p role="alert" className="text-sm text-destructive">Pilihan atau data WO berubah. Tutup dialog dan tinjau kembali.</p>
                )}
                <DialogFooter>
                    <Button size="sm" variant="outline" disabled={isPending} onClick={() => setOpen(false)}>Batal</Button>
                    <Button size="sm" disabled={!category || confirmed.length === 0 || changed || isPending || actAs}
                        onClick={async () => { if (category && await onApprove(category, confirmed)) setReview(null); }}>
                        {isPending ? "Menyetujui..." : category ? `Setujui ${confirmed.length} WO` : "Setujui WO"}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
