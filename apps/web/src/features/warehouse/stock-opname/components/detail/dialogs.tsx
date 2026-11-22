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
import { StockOpnamePlanDialog } from "../plan-dialog";
import { StockOpnameUploadDialog } from "./upload-dialog";
import { StockOpnameCancelDialog, StockOpnameReturnDialog } from "./note-dialog";

interface Props {
    slug: string;
    opname: ResponseStockOpnameDTO;
    diffItemCount: number;
    countMonthLabel: string;
    editOpen: boolean;
    onEditOpenChange: (open: boolean) => void;
    startOpen: boolean;
    onStartOpenChange: (open: boolean) => void;
    finishOpen: boolean;
    onFinishOpenChange: (open: boolean) => void;
    postOpen: boolean;
    onPostOpenChange: (open: boolean) => void;
    approveOpen: boolean;
    onApproveOpenChange: (open: boolean) => void;
    returnOpen: boolean;
    onReturnOpenChange: (open: boolean) => void;
    cancelOpen: boolean;
    onCancelOpenChange: (open: boolean) => void;
    uploadOpen: boolean;
    onUploadOpenChange: (open: boolean) => void;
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
    diffItemCount,
    countMonthLabel,
    editOpen,
    onEditOpenChange,
    startOpen,
    onStartOpenChange,
    finishOpen,
    onFinishOpenChange,
    postOpen,
    onPostOpenChange,
    approveOpen,
    onApproveOpenChange,
    returnOpen,
    onReturnOpenChange,
    cancelOpen,
    onCancelOpenChange,
    uploadOpen,
    onUploadOpenChange,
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
    return (
        <>
            <StockOpnamePlanDialog open={editOpen} onOpenChange={onEditOpenChange} opname={opname} />

            <ConfirmDialog
                open={startOpen}
                onOpenChange={onStartOpenChange}
                title={`Mulai hitung ${opname.document_number}?`}
                description={`Mulai hitung ${opname.document_number}? Stok Gudang ${opname.warehouse.name} dibekukan sampai SO diposting atau dibatalkan.`}
                confirmLabel="Mulai hitung"
                isPending={isStartPending}
                onConfirm={onStart}
            />

            <ConfirmDialog
                open={finishOpen}
                onOpenChange={onFinishOpenChange}
                title={`Selesai hitung ${opname.document_number}?`}
                description={`Selesai hitung ${opname.document_number}? Saldo sistem dan selisih akan tampil.`}
                confirmLabel="Selesai hitung"
                isPending={isFinishPending}
                onConfirm={onFinish}
            />

            <ConfirmDialog
                open={postOpen}
                onOpenChange={onPostOpenChange}
                title={`Posting ${opname.document_number}?`}
                description={`Posting ${opname.document_number}? Selisih ${diffItemCount} item masuk ke stok ${countMonthLabel}.`}
                confirmLabel="Posting"
                isPending={isPostPending}
                onConfirm={onPost}
            />

            <ConfirmDialog
                open={approveOpen}
                onOpenChange={onApproveOpenChange}
                title={`Approve dan posting ${opname.document_number}?`}
                description={`Approve dan posting ${opname.document_number}? ${opname.summary.outside_count ?? 0} item di luar toleransi.`}
                confirmLabel="Approve"
                isPending={isApprovePending}
                onConfirm={onApprove}
            />

            <StockOpnameReturnDialog
                open={returnOpen}
                onOpenChange={onReturnOpenChange}
                documentNumber={opname.document_number}
                isPending={isReturnPending}
                onSubmitNote={onReturn}
            />

            <StockOpnameCancelDialog
                open={cancelOpen}
                onOpenChange={onCancelOpenChange}
                documentNumber={opname.document_number}
                isPending={isCancelPending}
                onSubmitReason={onCancel}
            />

            <StockOpnameUploadDialog
                slug={slug}
                open={uploadOpen}
                onOpenChange={onUploadOpenChange}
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
                    <DialogFooter className="gap-2 sm:gap-0">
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
