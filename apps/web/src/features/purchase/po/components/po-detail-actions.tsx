import { useState } from "react";
import {
    Ban,
    Calculator,
    CalendarClock,
    MoreHorizontal,
    Printer,
    Send,
    Trash2,
    Truck,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import type { PurchaseOrderEditorSection } from "./form/po-editor-section";

export interface PurchaseOrderDetailActionsProps {
    po: ResponsePurchaseOrderDTO;
    canEdit: boolean;
    canDelete: boolean;
    canOrder: boolean;
    /** `publish` key of the category: with the approval flag off it gates "Terbitkan PO" (BR16). */
    canPublish: boolean;
    /** Server flag `po_approval_enabled`; the fallback is for display only. */
    approvalEnabled: boolean;
    /** True once the server answered the settings: the primary action stays disabled until then (s2-F4). */
    settingsReady: boolean;
    /** The settings read failed: the detail shows the error and a retry next to the disabled action (fe r2 F2). */
    settingsError: boolean;
    onRetrySettings: () => void;
    canAmend: boolean;
    canApprove: boolean;
    showApprovalControls: boolean;
    canRecordArrival: boolean;
    receivable: boolean;
    onPrint: () => void;
    onOpenEditor: (section?: PurchaseOrderEditorSection) => void;
    onOrder: () => void;
    onApprove: () => void;
    onRequestCorrection: () => void;
    onAmend: () => void;
    onArrival: () => void;
    onCancel: () => void;
    onDeleteDraft: () => void;
    isDeletePending: boolean;
}

export function PurchaseOrderDetailActions({
    po,
    canEdit,
    canDelete,
    canOrder,
    canPublish,
    approvalEnabled,
    settingsReady,
    settingsError,
    onRetrySettings,
    canAmend,
    showApprovalControls,
    canRecordArrival,
    receivable,
    onPrint,
    onOpenEditor,
    onOrder,
    onApprove,
    onRequestCorrection,
    onAmend,
    onArrival,
    onCancel,
    onDeleteDraft,
    isDeletePending,
}: PurchaseOrderDetailActionsProps) {
    const [deleteOpen, setDeleteOpen] = useState(false);

    const isDraft = po.status === "DRAFT";
    const isPendingApproval = po.status === "PENDING_APPROVAL";
    const isOrderedOrPartiallyReceived = po.status === "ORDERED" || po.status === "PARTIALLY_RECEIVED";
    const isReceivedOrCancelled = po.status === "RECEIVED" || po.status === "CANCELLED";

    const showPrimaryPrint = isReceivedOrCancelled;
    // Flag off: "Terbitkan PO" needs `order` and `publish`; with `order` only, an access note replaces it (AC21, AC22).
    const publishing = settingsReady && !approvalEnabled;
    const showDraftOrder = isDraft && canOrder && (!publishing || canPublish);
    const showPublishNote = isDraft && canOrder && publishing && !canPublish;
    const showDraftEdit = isDraft && canEdit;
    const showApprove = isPendingApproval && showApprovalControls;
    const showRequestCorrection = isPendingApproval && showApprovalControls;
    const showArrival = isOrderedOrPartiallyReceived && receivable && canRecordArrival;
    const showAmend = isOrderedOrPartiallyReceived && canAmend;

    const showMorePrint = !showPrimaryPrint;
    const showMoreCharges = isDraft && canEdit;
    const showMoreTerms = isDraft && canEdit;
    const showMoreCancel = !isDraft && canOrder && (po.items ?? []).some((item) => item.open_qty > 0);
    const showMoreDelete = isDraft && canDelete;

    const hasMore = showMorePrint || showMoreCharges || showMoreTerms || showMoreCancel || showMoreDelete;

    return (
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border pt-4">
            {showDraftOrder && (
                <Button size="sm" disabled={!settingsReady} onClick={onOrder}>
                    <Send className="mr-1.5 h-3.5 w-3.5" aria-hidden />
                    {publishing ? "Terbitkan PO" : "Ajukan Persetujuan"}
                </Button>
            )}
            {showPublishNote && <p className="text-xs text-muted-foreground">Anda tidak punya akses menerbitkan PO</p>}
            {showDraftOrder && settingsError && !settingsReady && (
                <>
                    <p role="alert" className="text-xs text-destructive">Gagal memuat pengaturan PO</p>
                    <Button size="sm" variant="outline" onClick={onRetrySettings}>
                        Coba lagi
                    </Button>
                </>
            )}
            {showDraftEdit && (
                <Button size="sm" variant="outline" onClick={() => onOpenEditor("general")}>
                    Ubah Draf
                </Button>
            )}

            {showApprove && (
                <Button size="sm" onClick={onApprove}>
                    Setujui PO
                </Button>
            )}
            {showRequestCorrection && (
                <Button size="sm" variant="destructive" onClick={onRequestCorrection}>
                    Minta Koreksi
                </Button>
            )}

            {showArrival && (
                <Button size="sm" variant="outline" onClick={onArrival}>
                    <Truck className="mr-1.5 h-3.5 w-3.5" aria-hidden />
                    Catat Kedatangan
                </Button>
            )}
            {showAmend && (
                <Button size="sm" variant="outline" onClick={onAmend}>
                    Ubah PO
                </Button>
            )}

            {showPrimaryPrint && (
                <Button size="sm" variant="outline" onClick={onPrint}>
                    <Printer className="mr-1.5 h-3.5 w-3.5" aria-hidden />
                    Cetak PDF
                </Button>
            )}

            {hasMore && (
                <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                        <Button size="sm" variant="outline" aria-label="Aksi lainnya">
                            <MoreHorizontal className="size-4" aria-hidden />
                        </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-48">
                        {showMorePrint && (
                            <DropdownMenuItem onSelect={onPrint}>
                                <Printer className="mr-2 size-4" />
                                Cetak PDF
                            </DropdownMenuItem>
                        )}
                        {showMoreCharges && (
                            <DropdownMenuItem onSelect={() => onOpenEditor("charges")}>
                                <Calculator className="mr-2 size-4" />
                                Kelola Biaya
                            </DropdownMenuItem>
                        )}
                        {showMoreTerms && (
                            <DropdownMenuItem onSelect={() => onOpenEditor("terms")}>
                                <CalendarClock className="mr-2 size-4" />
                                Kelola Termin
                            </DropdownMenuItem>
                        )}
                        {showMoreCancel && (
                            <DropdownMenuItem onSelect={onCancel}>
                                <Ban className="mr-2 size-4" />
                                Batalkan Sisa
                            </DropdownMenuItem>
                        )}
                        {showMoreDelete && (
                            <DropdownMenuItem
                                className="text-destructive focus:text-destructive"
                                onSelect={() => setDeleteOpen(true)}
                            >
                                <Trash2 className="mr-2 size-4" />
                                Hapus Draf
                            </DropdownMenuItem>
                        )}
                    </DropdownMenuContent>
                </DropdownMenu>
            )}

            {isDraft && canDelete && (
                <Dialog open={deleteOpen} onOpenChange={setDeleteOpen}>
                    <DialogContent className="sm:max-w-md">
                        <DialogHeader>
                            <DialogTitle>Hapus Draf</DialogTitle>
                            <DialogDescription>Draf PO ini akan dihapus dan tidak dapat dikembalikan.</DialogDescription>
                        </DialogHeader>
                        <DialogFooter className="gap-2 sm:gap-0">
                            <Button variant="outline" size="sm" disabled={isDeletePending} onClick={() => setDeleteOpen(false)}>
                                Batal
                            </Button>
                            <Button variant="destructive" size="sm" className="font-bold" disabled={isDeletePending} onClick={() => { setDeleteOpen(false); onDeleteDraft(); }}>
                                {isDeletePending ? "Memproses..." : "Ya, Hapus Draf"}
                            </Button>
                        </DialogFooter>
                    </DialogContent>
                </Dialog>
            )}
        </div>
    );
}
