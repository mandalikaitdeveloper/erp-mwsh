import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import type {
    RequestCancelStockOpnameDTO,
    RequestReturnStockOpnameDTO,
    ResponseStockOpnameDTO,
} from "@erp/shared/warehouse/stock-opname/stock-opname.schema";
import type { StockOpnameReturnedSaveSlot } from "../../use.stock-opname";
import { StockOpnamePlanDialog } from "../plan-dialog";
import { StockOpnameUploadDialog } from "./upload-dialog";
import { StockOpnameCancelDialog, StockOpnameReturnDialog } from "./note-dialog";

export type StockOpnameDetailModal =
    | "edit"
    | "start"
    | "finish"
    | "post"
    | "approve"
    | "return"
    | "cancel"
    | "upload"
    | null;

interface Props {
    slug: string;
    opname: ResponseStockOpnameDTO;
    canEditPlan: boolean;
    hasUnsavedCounts: boolean;
    diffItemCount: number;
    countMonthLabel: string;
    returnedSaveSlot: StockOpnameReturnedSaveSlot;
    activeModal: StockOpnameDetailModal;
    onActiveModalChange: (modal: StockOpnameDetailModal) => void;
    isStartPending: boolean;
    isFinishPending: boolean;
    isPostPending: boolean;
    isApprovePending: boolean;
    isReturnPending: boolean;
    isCancelPending: boolean;
    onStart: () => Promise<void>;
    onFinish: () => Promise<void>;
    onPost: () => Promise<void>;
    onApprove: () => Promise<void>;
    onReturn: (body: RequestReturnStockOpnameDTO) => Promise<void>;
    onCancel: (body: RequestCancelStockOpnameDTO) => Promise<void>;
    onUploadApplied: () => void;
    blockerStatus: string;
    onBlockerReset: () => void;
    onBlockerProceed: () => void;
}

export function StockOpnameDetailDialogs({
    slug,
    opname,
    canEditPlan,
    hasUnsavedCounts,
    diffItemCount,
    countMonthLabel,
    returnedSaveSlot,
    activeModal,
    onActiveModalChange,
    isStartPending,
    isFinishPending,
    isPostPending,
    isApprovePending,
    isReturnPending,
    isCancelPending,
    onStart,
    onFinish,
    onPost,
    onApprove,
    onReturn,
    onCancel,
    onUploadApplied,
    blockerStatus,
    onBlockerReset,
    onBlockerProceed,
}: Props) {
    const toggle = (name: Exclude<StockOpnameDetailModal, null>) => (open: boolean) =>
        onActiveModalChange(open ? name : null);

    return (
        <>
            {canEditPlan && activeModal === "edit" && (
                <StockOpnamePlanDialog open onOpenChange={toggle("edit")} opname={opname} />
            )}

            <ConfirmDialog
                open={activeModal === "start"}
                onOpenChange={toggle("start")}
                title={`Mulai hitung ${opname.document_number}?`}
                description={opname.stock_domain === "ITEM" ? `Stok Gudang ${opname.warehouse.name}, untuk item dan stok lama, dibekukan sampai SO diposting atau dibatalkan. Stok Dipesan ikut disimpan.` : `Stok Gudang ${opname.warehouse.name} dibekukan sampai SO diposting atau dibatalkan.`}
                confirmLabel="Mulai hitung"
                isPending={isStartPending}
                onConfirm={onStart}
            />

            <ConfirmDialog
                open={activeModal === "finish"}
                onOpenChange={toggle("finish")}
                title={`Selesai hitung ${opname.document_number}?`}
                description="Saldo sistem dan selisih akan tampil."
                confirmLabel="Selesai hitung"
                isPending={isFinishPending}
                onConfirm={onFinish}
            />

            <ConfirmDialog
                open={activeModal === "post"}
                onOpenChange={toggle("post")}
                title={`Posting ${opname.document_number}?`}
                description={opname.stock_domain === "ITEM" ? `Selisih ${diffItemCount} item masuk ke stok GOOD sekarang.` : `Selisih ${diffItemCount} item masuk ke stok ${countMonthLabel}.`}
                confirmLabel="Posting"
                isPending={isPostPending}
                onConfirm={onPost}
            />

            <ConfirmDialog
                open={activeModal === "approve"}
                onOpenChange={toggle("approve")}
                title={`Approve dan posting ${opname.document_number}?`}
                description={opname.stock_domain === "ITEM" ? `Selisih ${diffItemCount} item masuk ke stok GOOD sekarang. ${opname.summary.outside_count ?? 0} item di luar toleransi.` : `${opname.summary.outside_count ?? 0} item di luar toleransi.`}
                confirmLabel="Approve"
                isPending={isApprovePending}
                onConfirm={onApprove}
            />

            <StockOpnameReturnDialog
                open={activeModal === "return"}
                onOpenChange={toggle("return")}
                documentNumber={opname.document_number}
                isPending={isReturnPending}
                onSubmitNote={onReturn}
            />

            <StockOpnameCancelDialog
                open={activeModal === "cancel"}
                onOpenChange={toggle("cancel")}
                documentNumber={opname.document_number}
                hasUnsavedCounts={hasUnsavedCounts}
                isPending={isCancelPending}
                onSubmitReason={onCancel}
            />

            <StockOpnameUploadDialog
                slug={slug}
                slot={returnedSaveSlot}
                open={activeModal === "upload"}
                onOpenChange={toggle("upload")}
                onApplied={onUploadApplied}
            />

            <Dialog open={blockerStatus === "blocked"} onOpenChange={(open) => { if (!open) onBlockerReset(); }}>
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle>Perubahan belum disimpan</DialogTitle>
                        <DialogDescription>
                            Tinggalkan halaman tanpa menyimpan hitungan yang sudah diubah?
                        </DialogDescription>
                    </DialogHeader>
                    <DialogFooter>
                        <Button variant="outline" onClick={onBlockerReset}>
                            Batal
                        </Button>
                        <Button variant="destructive" onClick={onBlockerProceed}>
                            Tinggalkan
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    );
}
