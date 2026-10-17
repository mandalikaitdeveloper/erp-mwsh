import { useState } from "react";
import { useSetAtom } from "jotai";
import { errorAtom } from "@/shared/store";
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogDescription,
    DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";
import { ParseDate, cn } from "@/lib/utils";
import { Download, FileText, Loader2, RotateCcw } from "lucide-react";
import { useRejectFG, useActionRejectFG } from "../use.reject";
import * as rejectService from "../reject.service";
import { getSafeDownloadUrl, isRejectReversable, getConditionBalanceLabels } from "./reject-guards";
import type { ResponseRejectFGDTO } from "@erp/shared/inventory/fg/stock/reject/reject.schema";

interface Props {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    slug: string | null;
    onReversed?: (doc: ResponseRejectFGDTO) => void;
}

export function FGRejectDetailDialog({ open, onOpenChange, slug, onReversed }: Props) {
    const { reject, isLoading, isError } = useRejectFG(undefined, open && slug ? slug : undefined);
    const { reverse } = useActionRejectFG();
    const setError = useSetAtom(errorAtom);

    const [isReversing, setIsReversing] = useState(false);
    const [reverseReason, setReverseReason] = useState("");
    const [reverseError, setReverseError] = useState<string | null>(null);
    const [downloadingSlug, setDownloadingSlug] = useState<string | null>(null);

    const handleDownloadAttachment = async (attachmentSlug: string) => {
        if (!slug) return;
        setDownloadingSlug(attachmentSlug);
        try {
            const data = await rejectService.downloadAttachment(slug, attachmentSlug);
            const safeUrl = getSafeDownloadUrl(data.url);
            if (safeUrl) {
                window.open(safeUrl.href, "_blank", "noopener,noreferrer");
            } else {
                setError({ message: "File lampiran tidak dapat dibuka: tautan unduhan tidak aman" });
            }
        } catch {
            setError({ message: "File lampiran tidak dapat dibuka atau diunduh" });
        } finally {
            setDownloadingSlug(null);
        }
    };

    const handleConfirmReverse = async () => {
        if (!reject || !slug) return;
        if (!reverseReason.trim()) {
            setReverseError("Alasan pembalikan wajib diisi");
            return;
        }

        setReverseError(null);
        try {
            const res = await reverse.mutateAsync({
                slug,
                body: {
                    expected_version: reject.version,
                    idempotency_key: crypto.randomUUID(),
                    reason: reverseReason.trim(),
                },
            });
            setIsReversing(false);
            setReverseReason("");
            onReversed?.(res);
            onOpenChange(false);
        } catch (err) {
            if (err && typeof err === "object" && "message" in err) {
                setReverseError(String(err.message));
            } else {
                setReverseError("Gagal membalik dokumen reject");
            }
        }
    };

    const isReversable = isRejectReversable(reject);

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
                <DialogHeader>
                    <div className="flex items-center justify-between gap-2">
                        <DialogTitle className="text-base font-bold text-foreground">
                            Detail Dokumen Reject
                        </DialogTitle>
                        {reject && (
                            <Badge
                                variant={reject.status === "POSTED" ? "default" : "secondary"}
                                className={cn(
                                    "text-[10px] font-bold uppercase",
                                    reject.status === "POSTED"
                                        ? "bg-success/15 text-success border border-success/30"
                                        : "bg-muted text-muted-foreground",
                                )}
                            >
                                {reject.status}
                            </Badge>
                        )}
                    </div>
                    <DialogDescription className="text-xs text-muted-foreground font-mono">
                        {reject?.document_number ?? slug}
                    </DialogDescription>
                </DialogHeader>

                {isLoading ? (
                    <div className="flex flex-col items-center justify-center py-12 gap-2 text-muted-foreground">
                        <Loader2 className="h-6 w-6 animate-spin text-primary" />
                        <span className="text-xs font-medium">Memuat data dokumen...</span>
                    </div>
                ) : isError || !reject ? (
                    <div className="py-8 text-center text-xs text-destructive">
                        Gagal memuat detail dokumen reject.
                    </div>
                ) : (
                    <div className="space-y-4 py-2 text-xs">
                        {/* Header Details */}
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 p-3 bg-muted/40 rounded-md border border-border">
                            <div>
                                <span className="text-muted-foreground block text-[10px] uppercase font-bold">
                                    Finish Good
                                </span>
                                <span className="font-bold text-foreground block truncate">
                                    {reject.fg.name}
                                </span>
                                <span className="font-mono text-[10px] text-muted-foreground">
                                    {reject.fg.code}
                                </span>
                            </div>
                            <div>
                                <span className="text-muted-foreground block text-[10px] uppercase font-bold">
                                    Lokasi ({reject.location.type})
                                </span>
                                <span className="font-bold text-foreground block truncate">
                                    {reject.location.name}
                                </span>
                            </div>
                            <div>
                                <span className="text-muted-foreground block text-[10px] uppercase font-bold">
                                    Tanggal Kejadian
                                </span>
                                <span className="font-medium text-foreground">
                                    {reject.occurred_on}
                                </span>
                            </div>
                            <div>
                                <span className="text-muted-foreground block text-[10px] uppercase font-bold">
                                    Jumlah Reject
                                </span>
                                <span className="font-mono font-bold text-destructive text-sm">
                                    {reject.qty}
                                </span>
                            </div>
                            <div>
                                <span className="text-muted-foreground block text-[10px] uppercase font-bold">
                                    Dibuat Oleh
                                </span>
                                <span className="font-medium text-foreground truncate block">
                                    {reject.created_by}
                                </span>
                            </div>
                            <div>
                                <span className="text-muted-foreground block text-[10px] uppercase font-bold">
                                    Waktu Catat
                                </span>
                                <span className="font-medium text-foreground">
                                    {ParseDate(reject.created_at)}
                                </span>
                            </div>
                        </div>

                        {/* Balances Before & After */}
                        {(() => {
                            const { goodLabel, rejectLabel } = getConditionBalanceLabels(
                                reject.balances,
                                reject.operation,
                            );

                            return (
                                <div className="p-3 bg-muted/20 rounded-md border border-border space-y-2">
                                    <span className="text-[10px] uppercase font-extrabold text-muted-foreground block tracking-wider">
                                        Perubahan Saldo Kondisi
                                    </span>
                                    <div className="grid grid-cols-2 gap-3">
                                        <div className="p-2 rounded bg-card border border-border">
                                            <span className="text-[10px] font-bold text-success block">
                                                {goodLabel}
                                            </span>
                                            <div className="font-mono text-xs mt-0.5">
                                                <span className="text-muted-foreground">
                                                    {reject.balances.good.before}
                                                </span>{" "}
                                                →{" "}
                                                <span className="font-bold text-foreground">
                                                    {reject.balances.good.after}
                                                </span>
                                            </div>
                                        </div>
                                        <div className="p-2 rounded bg-card border border-border">
                                            <span className="text-[10px] font-bold text-destructive block">
                                                {rejectLabel}
                                            </span>
                                            <div className="font-mono text-xs mt-0.5">
                                                <span className="text-muted-foreground">
                                                    {reject.balances.reject.before}
                                                </span>{" "}
                                                →{" "}
                                                <span className="font-bold text-foreground">
                                                    {reject.balances.reject.after}
                                                </span>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            );
                        })()}

                        {/* Reason and Notes */}
                        <div className="space-y-2">
                            <div>
                                <span className="text-[10px] uppercase font-bold text-muted-foreground block">
                                    Alasan
                                </span>
                                <p className="text-foreground font-medium p-2 rounded bg-muted/20 border border-border">
                                    {reject.reason}
                                </p>
                            </div>
                            {reject.notes && (
                                <div>
                                    <span className="text-[10px] uppercase font-bold text-muted-foreground block">
                                        Catatan
                                    </span>
                                    <p className="text-muted-foreground p-2 rounded bg-muted/20 border border-border">
                                        {reject.notes}
                                    </p>
                                </div>
                            )}
                        </div>

                        {/* Reversal Relations */}
                        {reject.reversal_of && (
                            <div className="p-2 rounded bg-info/10 border border-info/20 text-info">
                                Dokumen ini membalik:{" "}
                                <span className="font-mono font-bold">
                                    {reject.reversal_of.document_number}
                                </span>
                            </div>
                        )}
                        {reject.reversed_by && (
                            <div className="p-2 rounded bg-warning/10 border border-warning/20 text-warning">
                                Dokumen ini telah dibalik oleh:{" "}
                                <span className="font-mono font-bold">
                                    {reject.reversed_by.document_number}
                                </span>
                            </div>
                        )}

                        {/* Attachments */}
                        <div>
                            <span className="text-[10px] uppercase font-extrabold text-muted-foreground block tracking-wider mb-1.5">
                                Lampiran ({reject.attachments.length})
                            </span>
                            {reject.attachments.length === 0 ? (
                                <p className="text-muted-foreground italic text-xs">
                                    Tidak ada lampiran.
                                </p>
                            ) : (
                                <div className="space-y-1.5">
                                    {reject.attachments.map((att) => (
                                        <div
                                            key={att.slug}
                                            className="flex items-center justify-between p-2 rounded border border-border bg-card"
                                        >
                                            <div className="flex items-center gap-2 truncate">
                                                <FileText className="h-4 w-4 text-muted-foreground shrink-0" />
                                                <span className="font-medium truncate">
                                                    {att.title || att.original_name}
                                                </span>
                                                <span className="text-[10px] text-muted-foreground">
                                                    ({(att.size_bytes / 1024).toFixed(1)} KB)
                                                </span>
                                            </div>
                                            <Button
                                                variant="outline"
                                                size="xs"
                                                onClick={() => handleDownloadAttachment(att.slug)}
                                                disabled={downloadingSlug === att.slug}
                                            >
                                                {downloadingSlug === att.slug ? (
                                                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                                ) : (
                                                    <Download className="h-3.5 w-3.5" />
                                                )}
                                                <span className="ml-1">Unduh</span>
                                            </Button>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>

                        {/* Reversal action form */}
                        {isReversing && (
                            <div className="p-3 bg-destructive/5 border border-destructive/20 rounded-md space-y-2 mt-2">
                                <span className="font-bold text-destructive block">
                                    Konfirmasi Pembalikan (Reverse)
                                </span>
                                <p className="text-muted-foreground text-[11px]">
                                    Pembalikan dokumen akan mengembalikan saldo dari REJECT ke GOOD. Tindakan ini tidak dapat dibatalkan.
                                </p>
                                <Textarea
                                    value={reverseReason}
                                    onChange={(e) => setReverseReason(e.target.value)}
                                    placeholder="Tuliskan alasan pembalikan dokumen ini..."
                                    className="text-xs"
                                    rows={2}
                                />
                                {reverseError && (
                                    <p className="text-destructive font-medium text-[11px]">
                                        {reverseError}
                                    </p>
                                )}
                                <div className="flex justify-end gap-2 pt-1">
                                    <Button
                                        variant="outline"
                                        size="xs"
                                        onClick={() => {
                                            setIsReversing(false);
                                            setReverseReason("");
                                            setReverseError(null);
                                        }}
                                        disabled={reverse.isPending}
                                    >
                                        Batal
                                    </Button>
                                    <Button
                                        size="xs"
                                        onClick={handleConfirmReverse}
                                        disabled={reverse.isPending}
                                        className="bg-destructive hover:bg-destructive/90 text-destructive-foreground font-bold shadow-none"
                                    >
                                        {reverse.isPending ? (
                                            <>
                                                <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />
                                                Memproses...
                                            </>
                                        ) : (
                                            "Konfirmasi Balik Dokumen"
                                        )}
                                    </Button>
                                </div>
                            </div>
                        )}
                    </div>
                )}

                <DialogFooter className="mt-4 gap-2 sm:gap-0 border-t pt-4">
                    {isReversable && !isReversing && (
                        <Can perm={PERMISSIONS.inventory.fgStockReverseReject}>
                            <Button
                                variant="outline"
                                size="sm"
                                className="font-bold text-destructive hover:bg-destructive/10 border-destructive/25 mr-auto"
                                onClick={() => setIsReversing(true)}
                            >
                                <RotateCcw className="h-4 w-4 mr-1.5" />
                                Balik Dokumen (Reverse)
                            </Button>
                        </Can>
                    )}
                    <Button
                        variant="outline"
                        size="sm"
                        onClick={() => onOpenChange(false)}
                    >
                        Tutup
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
