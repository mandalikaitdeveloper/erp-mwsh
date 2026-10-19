import { useState } from "react";
import { Download, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { ResponseQCAttachmentDTO } from "@erp/shared/qc/attachment/attachment.schema";
import { AttachmentDeleteDialog } from "./attachment-delete-dialog";
import { formatFileSize } from "../qc-attachment-files";

export function AttachmentList({
  attachments = [],
  ownerType,
  ownerSlug,
  ownerVersion,
  onDownload,
  isDownloading = false,
}: {
  attachments?: ResponseQCAttachmentDTO[];
  ownerType: "INCOMING" | "ISSUE" | "HANDOVER";
  ownerSlug: string;
  ownerVersion: number;
  onDownload?: (slug: string) => Promise<void>;
  isDownloading?: boolean;
}) {
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [selectedAttachment, setSelectedAttachment] = useState<ResponseQCAttachmentDTO | null>(null);

  if (!attachments || attachments.length === 0) {
    return <p className="text-xs text-muted-foreground">Tidak ada lampiran</p>;
  }

  const handleDownload = async (slug: string) => {
    if (onDownload) {
      await onDownload(slug);
    }
  };

  return (
    <>
      <div className="rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Judul</TableHead>
              <TableHead>Ukuran</TableHead>
              <TableHead>Tipe File</TableHead>
              <TableHead className="text-right">Aksi</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {attachments.map((attachment) => (
              <TableRow key={attachment.slug}>
                <TableCell className="font-medium text-sm">{attachment.title}</TableCell>
                <TableCell className="text-sm">{formatFileSize(attachment.size_bytes)}</TableCell>
                <TableCell className="text-sm text-muted-foreground">{attachment.mime_type}</TableCell>
                <TableCell className="text-right">
                  <div className="flex justify-end gap-1">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => handleDownload(attachment.slug)}
                      disabled={isDownloading}
                      title="Unduh file"
                    >
                      <Download className="size-4" aria-hidden />
                      <span className="sr-only">Unduh {attachment.title}</span>
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setSelectedAttachment(attachment);
                        setDeleteOpen(true);
                      }}
                      title="Hapus lampiran"
                      className="text-destructive hover:text-destructive"
                    >
                      <Trash2 className="size-4" aria-hidden />
                      <span className="sr-only">Hapus {attachment.title}</span>
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      {selectedAttachment && (
        <AttachmentDeleteDialog
          open={deleteOpen}
          onOpenChange={setDeleteOpen}
          attachment={selectedAttachment}
          ownerType={ownerType}
          ownerSlug={ownerSlug}
          ownerVersion={ownerVersion}
        />
      )}
    </>
  );
}
