import { useState } from "react";
import { FileText } from "lucide-react";
import type { ResponseQCAttachmentDTO } from "@erp/shared/qc/attachment/attachment.schema";
import type { ResponseQCPenyerahanLotDTO } from "@erp/shared/qc/penyerahan/penyerahan.schema";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { AttachmentPreviewDialog } from "@/features/qc/attachment/components/attachment-preview-dialog";
import { formatFileSize } from "@/features/qc/attachment/qc-attachment-files";
import { QCDialogHeader, QCError, QCLoading } from "@/features/qc/components/qc-ui";
import { findLot } from "@/features/qc/incoming/incoming-ba-state";
import { activeBaFiles } from "@/features/qc/incoming/incoming-decision-forms";
import { useIncomingDetail } from "@/features/qc/incoming/use.incoming";
import type { RowHold } from "../penyerahan-hold";

type BaFilesDialogProps = { row: ResponseQCPenyerahanLotDTO; hold: RowHold; onClose: () => void };

/** "Lihat BA": the signed files of one HOLD. The list has only their number, so it reads the Incoming. */
export function BaFilesDialog({ row, hold, onClose }: BaFilesDialogProps) {
  const { data, isLoading, isError, refetch } = useIncomingDetail(row.incoming.slug);
  const [file, setFile] = useState<ResponseQCAttachmentDTO | null>(null);
  const lot = data && findLot(data, row.slug)?.lot;
  const files = lot ? activeBaFiles([...lot.decisions, ...lot.counts].find(({ slug }) => slug === hold.slug)) : [];
  return (
    <>
      <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md">
          <QCDialogHeader icon={FileText} title={`BA ${hold.ba_number}`} description={`${row.item.name} · ${row.lot_code}`} />
          {isLoading ? <QCLoading /> : isError ? <QCError message="Gagal memuat file BA." onRetry={() => void refetch()} /> : files.length === 0 ? (
            <p className="text-sm text-muted-foreground">File BA sudah dihapus. Muat ulang daftar.</p>
          ) : (
            <ul aria-label="File BA" className="flex flex-col gap-1">
              {files.map((entry) => (
                <li key={entry.slug} className="flex items-center justify-between gap-2 rounded-md border border-border px-2 py-1">
                  <Button type="button" variant="link" size="sm" className="min-w-0 px-0 text-xs max-sm:h-11" aria-label={`Lihat ${entry.original_name}`} onClick={() => setFile(entry)}>
                    <span className="truncate">{entry.original_name}</span>
                  </Button>
                  <span className="shrink-0 text-xs text-muted-foreground">{formatFileSize(entry.size_bytes)}</span>
                </li>
              ))}
            </ul>
          )}
          <div className="flex justify-end"><Button type="button" variant="outline" size="sm" className="max-sm:h-11" onClick={onClose}>Tutup</Button></div>
        </DialogContent>
      </Dialog>
      {file && <AttachmentPreviewDialog open onOpenChange={(open) => { if (!open) setFile(null); }} attachment={file} ownerType={hold.owner} ownerSlug={hold.slug} />}
    </>
  );
}
