import { useState, type ReactNode } from "react";
import { useSetAtom } from "jotai";
import { Download, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { errorAtom } from "@/shared/store";
import type { ResponseQCAttachmentDTO } from "@erp/shared/qc/attachment/attachment.schema";
import type { QCAttachmentOwnerTypeDTO } from "@erp/shared/enums";
import { useAttachmentDownload } from "../use.attachment";
import { formatFileSize } from "../qc-attachment-files";
import { AttachmentDeleteDialog } from "./attachment-delete-dialog";

function IconAction({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

export function AttachmentList({
  attachments,
  ownerType,
  ownerSlug,
  ownerVersion,
  canDelete,
}: {
  attachments: ResponseQCAttachmentDTO[];
  ownerType: QCAttachmentOwnerTypeDTO;
  ownerSlug: string;
  // Current version of the owner document, sent as expected_version on delete.
  ownerVersion: number;
  // The caller decides from the owner write permission and the owner status.
  canDelete: boolean;
}) {
  const download = useAttachmentDownload(ownerType, ownerSlug);
  const setError = useSetAtom(errorAtom);
  const [deleting, setDeleting] = useState<ResponseQCAttachmentDTO | null>(null);

  const open = (attachment: ResponseQCAttachmentDTO) => {
    // Open the tab inside the click so that the popup blocker allows it, then point it at the signed URL.
    const tab = window.open("", "_blank");
    if (!tab) {
      setError({ message: "Browser memblokir jendela baru. Izinkan pop-up untuk membuka lampiran." });
      return;
    }
    tab.opener = null;
    download.mutate(
      { attachment_slug: attachment.slug },
      {
        onSuccess: ({ url }) => {
          tab.location.href = url;
        },
        onError: (error) => {
          tab.close();
          setError({ message: error.message });
        },
      },
    );
  };

  if (attachments.length === 0) return <p className="text-xs text-muted-foreground">Tidak ada lampiran</p>;

  return (
    <>
      <div className="overflow-x-auto rounded-md border border-border">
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
                <TableCell className="text-sm font-bold text-foreground">{attachment.title}</TableCell>
                <TableCell className="text-sm tabular-nums">{formatFileSize(attachment.size_bytes)}</TableCell>
                <TableCell className="text-sm text-muted-foreground">{attachment.mime_type}</TableCell>
                <TableCell className="text-right">
                  <div className="flex justify-end gap-1">
                    <IconAction label="Unduh file">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="size-8"
                        aria-label={`Unduh ${attachment.title}`}
                        disabled={download.isPending}
                        onClick={() => open(attachment)}
                      >
                        <Download className="size-4" aria-hidden />
                      </Button>
                    </IconAction>
                    {canDelete && (
                      <IconAction label="Hapus lampiran">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="size-8 text-destructive hover:text-destructive"
                          aria-label={`Hapus ${attachment.title}`}
                          onClick={() => setDeleting(attachment)}
                        >
                          <Trash2 className="size-4" aria-hidden />
                        </Button>
                      </IconAction>
                    )}
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      {deleting && (
        <AttachmentDeleteDialog
          open
          onOpenChange={(value) => {
            if (!value) setDeleting(null);
          }}
          attachment={deleting}
          ownerType={ownerType}
          ownerSlug={ownerSlug}
          ownerVersion={ownerVersion}
        />
      )}
    </>
  );
}
