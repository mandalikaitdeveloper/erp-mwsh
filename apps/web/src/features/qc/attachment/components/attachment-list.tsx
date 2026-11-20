import { useState, type ReactNode } from "react";
import { useSetAtom } from "jotai";
import { Download, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Can } from "@/components/auth/can";
import { errorAtom } from "@/shared/store";
import type { PermissionKey } from "@/shared/permissions";
import type { ResponseQCAttachmentDTO } from "@erp/shared/qc/attachment/attachment.schema";
import type { QCAttachmentOwnerTypeDTO, QCIncomingStatusDTO } from "@erp/shared/enums";
import { QC_DOCUMENT_TYPE } from "@/features/qc/components/qc-labels";
import { formatAuditTime } from "@/features/qc/components/qc-ui";
import { useAttachmentDownload } from "../use.attachment";
import { AttachmentDeleteDialog } from "./attachment-delete-dialog";

function IconAction({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

const LAST_SJ_HINT = "Minimal satu file Surat Jalan harus ada";

export function AttachmentList({
  attachments,
  ownerType,
  ownerSlug,
  ownerVersion,
  incomingStatus,
  canDelete,
  deleteAllOf,
  canDownload = true,
}: {
  attachments: ResponseQCAttachmentDTO[];
  ownerType: QCAttachmentOwnerTypeDTO;
  ownerSlug: string;
  // Current version of the owner document, sent as expected_version on delete.
  ownerVersion: number;
  // Owner INCOMING only. A file is deleted only while the arrival awaits the receive (BR of the arrival SJ
  // document); with no status the list shows no Hapus. The API checks the same rule (FS01: UX only).
  incomingStatus?: QCIncomingStatusDTO;
  // The caller decides from the owner status (and, for ISSUE and HANDOVER, the owner write permission).
  canDelete: boolean;
  // Permission keys that all must be held to see Hapus, checked by <Can> (FS01). Owner INCOMING sets them.
  deleteAllOf?: PermissionKey[];
  // The caller decides from the read permission; owner INCOMING also needs the Purchase category read key.
  canDownload?: boolean;
}) {
  const download = useAttachmentDownload(ownerType, ownerSlug);
  const setError = useSetAtom(errorAtom);
  const [deleting, setDeleting] = useState<ResponseQCAttachmentDTO | null>(null);

  const isIncoming = ownerType === "INCOMING";
  const deletable = canDelete && (!isIncoming || incomingStatus === "AWAITING_RECEIPT");
  // The only active Surat Jalan file stays: the API refuses its delete (QC_SJ_DOCUMENT_REQUIRED).
  const activeSJ = attachments.filter((attachment) => attachment.deleted_at === null && attachment.document_type === "SURAT_JALAN");
  const lastSJSlug = isIncoming && activeSJ.length === 1 ? activeSJ[0]?.slug : undefined;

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
              {isIncoming && <TableHead>Tipe</TableHead>}
              <TableHead>Judul</TableHead>
              <TableHead>File</TableHead>
              <TableHead>Diunggah oleh</TableHead>
              <TableHead>Tanggal</TableHead>
              <TableHead className="text-right">Aksi</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {attachments.map((attachment) => (
              <TableRow key={attachment.slug}>
                {isIncoming && <TableCell className="text-sm text-muted-foreground">{QC_DOCUMENT_TYPE[attachment.document_type]}</TableCell>}
                <TableCell className="text-sm font-bold text-foreground">{attachment.title}</TableCell>
                <TableCell className="text-sm text-muted-foreground">{attachment.original_name}</TableCell>
                <TableCell className="text-sm text-muted-foreground">{attachment.uploaded_by}</TableCell>
                <TableCell className="whitespace-nowrap text-sm text-muted-foreground">{formatAuditTime(attachment.created_at)}</TableCell>
                <TableCell className="text-right">
                  <div className="flex justify-end gap-1">
                    {canDownload && (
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
                    )}
                    <Can allOf={deleteAllOf}>
                    {deletable && attachment.slug === lastSJSlug && (
                      <IconAction label={LAST_SJ_HINT}>
                        {/* A disabled button gets no pointer or focus events, so the focusable span carries the tooltip. */}
                        <span tabIndex={0} className="inline-flex">
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="size-8 text-destructive hover:text-destructive"
                            aria-label={`Hapus ${attachment.title}`}
                            disabled
                          >
                            <Trash2 className="size-4" aria-hidden />
                          </Button>
                        </span>
                      </IconAction>
                    )}
                    {deletable && attachment.slug !== lastSJSlug && (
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
                    </Can>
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
