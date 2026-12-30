import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useAtomValue } from "jotai";
import {
    ArrowLeftRight,
    Ban,
    Merge,
    MoreHorizontal,
    Pencil,
    Printer,
    Send,
    Split,
    Trash2,
    TriangleAlert,
    Undo2,
} from "lucide-react";
import { isActAsAtom } from "@/features/auth/auth.store";
import { hasWorkOrderAllocation } from "../work-order-return/work-order-return-gate";
import { Button } from "@/components/ui/button";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { PO_BLOCKER_CAUSE_TEXT, submitBlockerCount } from "../po-blocker-text";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { PoTrackingLink } from "./po-tracking-link";
import { PoDeleteDraftDialog } from "./po-delete-draft-dialog";

const REVISION_WAITING_TEXT = "Revisi lain masih menunggu persetujuan";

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
    onPrint: () => void;
    /** Opens the edit page of the draft (the charges and terms are sections of that page, N7). */
    onOpenEditor: () => void;
    onOrder: () => void;
    onApprove: () => void;
    onRequestCorrection: () => void;
    onAmend: () => void;
    onCancel: () => void;
    /** The Hapus Draf dialog finished: the draft is gone (BR17). The screen leaves the detail. */
    onDeleted: () => void;
    attemptKind?: "amend" | "approve" | "submit" | "cancel" | null;
    /** "Setujui Revisi": opens the dialog of the waiting revision (BR21). Shown with `pending_revision.viewer_can_decide`, never under act-as (AB1). */
    onApproveRevision?: () => void;
    /** "Kembalikan Revisi": same gate as "Setujui Revisi". */
    onReturnRevision?: () => void;
    /** The account holds the `:delete` key and the `:write` key of the PO category; the backend checks both (BR9, fail-closed). */
    canReturnWorkOrders?: boolean;
    /** "Kembalikan WO ke PPIC": opens the dialog (DRAFT with a Recommendation allocation only). */
    onReturnWorkOrders?: () => void;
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
    onPrint,
    onOpenEditor,
    onOrder,
    onApprove,
    onRequestCorrection,
    onAmend,
    onCancel,
    onDeleted,
    attemptKind = null,
    onApproveRevision,
    onReturnRevision,
    canReturnWorkOrders = false,
    onReturnWorkOrders,
}: PurchaseOrderDetailActionsProps) {
    const [deleteOpen, setDeleteOpen] = useState(false);
    const navigate = useNavigate();
    const actAs = useAtomValue(isActAsAtom);

    const isDraft = po.status === "DRAFT";
    const isPendingApproval = po.status === "PENDING_APPROVAL";
    const isOrderedOrPartiallyReceived = po.status === "ORDERED" || po.status === "PARTIALLY_RECEIVED";
    const isReceivedOrCancelled = po.status === "RECEIVED" || po.status === "CANCELLED";

    const showPrimaryPrint = isReceivedOrCancelled;
    // Flag off: "Terbitkan PO" needs `order` and `publish`; with `order` only, an access note replaces it (AC21, AC22).
    const publishing = settingsReady && !approvalEnabled;
    const showDraftOrder = isDraft && canOrder && (!publishing || canPublish) && (attemptKind === null || attemptKind === "submit");
    const showPublishNote = isDraft && canOrder && publishing && !canPublish;
    const showDraftEdit = isDraft && canEdit;
    // BR11: an edit is closed while the PO waits for approval. The strip of the page names the cause.
    const showPendingEdit = isPendingApproval && canEdit;
    // BR10: a draft with a submit cause cannot go forward; the count shows beside the action (AC12). IN_APPROVAL is no submit cause.
    const blockerCount = isDraft ? submitBlockerCount(po.blockers) : 0;
    const showApprove = isPendingApproval && showApprovalControls && (attemptKind === null || attemptKind === "approve");
    const showRequestCorrection = isPendingApproval && showApprovalControls;
    const showAmend = isOrderedOrPartiallyReceived && canAmend && (attemptKind === null || attemptKind === "amend");

    const showMorePrint = !showPrimaryPrint;
    const showMoreCancel = !isDraft && canOrder && (po.items ?? []).some((item) => item.open_qty > 0) && (attemptKind === null || attemptKind === "cancel");
    const showMoreDelete = isDraft && canDelete;
    const cancelBlockedByRevision = po.pending_revision != null;
    // The server decides who may decide a revision (`viewer_can_decide`: key, separation of duties); act-as never decides (AB1).
    const showRevisionDecision = po.pending_revision?.viewer_can_decide === true && !actAs;
    const showMoreReturnWorkOrders = isDraft && canReturnWorkOrders && hasWorkOrderAllocation(po);

    // PU2 (ui.md → PO detail): the draft actions open their own pages. A draft in approval shows only the refused supplier change (AC8).
    const showMoreSupplier = (isDraft || isPendingApproval) && canEdit;
    const showMoreMerge = isDraft && canEdit;
    const showMoreSplit = isDraft && canEdit && (po.items ?? []).length > 0;
    const showMorePriority = isDraft && canEdit && po.priority_summary === "MIXED";

    const hasMore = showMorePrint || showMoreCancel || showMoreDelete || showMoreSupplier || showMoreMerge || showMoreSplit || showMorePriority || showMoreReturnWorkOrders;

    return (
        <div className="flex max-w-full flex-wrap items-center gap-1.5 md:justify-end md:gap-2 [&>button]:h-11 [&>button]:gap-1.5 [&>button]:px-2 min-[370px]:[&>button]:px-3 lg:[&>button]:h-9 xl:[&>button]:text-[13px]">
            {showDraftEdit && (
                <Button size="sm" variant={!showDraftOrder || blockerCount > 0 ? "default" : "outline"} onClick={onOpenEditor}>
                    <Pencil aria-hidden className="size-4 max-[370px]:hidden" /> Ubah Draf
                </Button>
            )}
            {showDraftOrder && (
                <Button size="sm" variant={blockerCount > 0 ? "outline" : "default"} disabled={!settingsReady || blockerCount > 0}
                    className={blockerCount > 0 ? "group-data-[compact=true]/detail:hidden disabled:opacity-75" : undefined}
                    aria-describedby={blockerCount > 0 ? "po-missing" : undefined} onClick={onOrder}>
                    <Send aria-hidden className="size-4 max-[370px]:hidden" />
                    {publishing ? "Terbitkan PO" : "Ajukan Persetujuan"}
                </Button>
            )}
            {showDraftOrder && blockerCount > 0 && (
                <Button asChild variant="ghost" size="sm" className="hidden h-11 bg-warning/5 px-2 text-warning group-data-[compact=true]/detail:inline-flex lg:h-9">
                    <a href="#po-requirements"><TriangleAlert aria-hidden />{blockerCount} Persyaratan</a>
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
            {showPendingEdit && (
                <Button size="sm" variant="outline" disabled>
                    Ubah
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

            {showRevisionDecision && (
                <>
                    <Button size="sm" variant="success" onClick={onApproveRevision}>
                        Setujui Revisi
                    </Button>
                    <Button size="sm" variant="outline" onClick={onReturnRevision}>
                        Kembalikan Revisi
                    </Button>
                </>
            )}

            {showAmend && (
                <Button size="sm" variant="outline" onClick={onAmend}>
                    Ubah PO
                </Button>
            )}

            <PoTrackingLink po={po} />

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
                        {showMoreCancel && (
                            // BR21, AC29: a cancel would be a second waiting revision, so it stays closed while one waits.
                            <DropdownMenuItem disabled={cancelBlockedByRevision} onSelect={onCancel}>
                                <Ban className="mr-2 size-4" />
                                <span className="flex flex-col">
                                    <span>Batalkan Sisa</span>
                                    {cancelBlockedByRevision && <span className="text-xs text-muted-foreground">{REVISION_WAITING_TEXT}</span>}
                                </span>
                            </DropdownMenuItem>
                        )}
                        {showMoreSupplier && isDraft && (
                            <DropdownMenuItem onSelect={() => void navigate({ to: "/purchase/po/$slug/supplier", params: { slug: po.slug } })}>
                                <ArrowLeftRight className="mr-2 size-4" aria-hidden />
                                Ganti Supplier
                            </DropdownMenuItem>
                        )}
                        {showMoreSupplier && isPendingApproval && (
                            <DropdownMenuItem disabled>
                                <ArrowLeftRight className="mr-2 size-4" aria-hidden />
                                <span className="flex flex-col">
                                    <span>Ganti Supplier</span>
                                    <span className="text-xs text-muted-foreground">{PO_BLOCKER_CAUSE_TEXT.IN_APPROVAL}</span>
                                </span>
                            </DropdownMenuItem>
                        )}
                        {showMoreMerge && (
                            <DropdownMenuItem onSelect={() => void navigate({ to: "/purchase/po/merge", search: { drafts: po.slug } })}>
                                <Merge className="mr-2 size-4" aria-hidden />
                                Gabung Draft
                            </DropdownMenuItem>
                        )}
                        {showMoreSplit && (
                            <DropdownMenuItem onSelect={() => void navigate({ to: "/purchase/po/$slug/split", params: { slug: po.slug }, search: { kind: "lines" } })}>
                                <Split className="mr-2 size-4" aria-hidden />
                                Pisah Draft
                            </DropdownMenuItem>
                        )}
                        {showMorePriority && (
                            <DropdownMenuItem onSelect={() => void navigate({ to: "/purchase/po/$slug/split", params: { slug: po.slug }, search: { kind: "priority" } })}>
                                <Split className="mr-2 size-4" aria-hidden />
                                Pisah Priority
                            </DropdownMenuItem>
                        )}
                        {(showMoreReturnWorkOrders || showMoreDelete) && (showMoreSupplier || showMorePrint || showMoreCancel) && <DropdownMenuSeparator />}
                        {showMoreReturnWorkOrders && (
                            <DropdownMenuItem onSelect={onReturnWorkOrders}>
                                <Undo2 className="mr-2 size-4" aria-hidden />
                                Kembalikan WO ke PPIC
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
                // Keyed by the PO: the attempt of one draft never carries over to the detail of another (FS12).
                <PoDeleteDraftDialog
                    key={po.slug}
                    po={po}
                    open={deleteOpen}
                    onOpenChange={setDeleteOpen}
                    onDeleted={() => { setDeleteOpen(false); onDeleted(); }}
                />
            )}
        </div>
    );
}
