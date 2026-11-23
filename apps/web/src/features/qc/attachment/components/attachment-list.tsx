import { useState, type ReactNode } from "react";
import { useSetAtom } from "jotai";
import { Download, Eye, MoreHorizontal, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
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
import { AttachmentPreviewDialog } from "./attachment-preview-dialog";
import { navigateToAttachment } from "./attachment-download";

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
  const [previewing, setPreviewing] = useState<ResponseQCAttachmentDTO | null>(null);

  const isIncoming = ownerType === "INCOMING";
  const deletable = canDelete && (!isIncoming || incomingStatus === "AWAITING_RECEIPT");
  // The only active Surat Jalan file stays: the API refuses its delete (QC_SJ_DOCUMENT_REQUIRED).
  const activeSJ = attachments.filter((attachment) => attachment.deleted_at === null && attachment.document_type === "SURAT_JALAN");
  const lastSJSlug = isIncoming && activeSJ.length === 1 ? activeSJ[0]?.slug : undefined;

  const downloadAttachment = (attachment: ResponseQCAttachmentDTO) => {
    download.mutate(
      { attachment_slug: attachment.slug, disposition: "attachment" },
      {
        onSuccess: ({ url }) => navigateToAttachment(url),
        onError: (error) => setError({ message: error.message }),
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
                      <IconAction label="Lihat lampiran">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="size-8"
                          aria-label={`Lihat ${attachment.title}`}
                          onClick={() => setPreviewing(attachment)}
                        >
                          <Eye className="size-4" aria-hidden />
                        </Button>
                      </IconAction>
                    )}
                    {deletable ? (
                      <Can
                        allOf={deleteAllOf}
                        fallback={canDownload ? (
                          <IconAction label="Unduh lampiran">
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="size-8"
                              aria-label={`Unduh ${attachment.title}`}
                              disabled={download.isPending}
                              onClick={() => downloadAttachment(attachment)}
                            >
                              <Download className="size-4" aria-hidden />
                            </Button>
                          </IconAction>
                        ) : null}
                      >
                        <Tooltip>
                          <DropdownMenu>
                            <TooltipTrigger asChild>
                              <DropdownMenuTrigger asChild>
                                <Button type="button" variant="ghost" size="icon" className="size-8" aria-label={`Aksi lainnya ${attachment.title}`}>
                                  <MoreHorizontal className="size-4" aria-hidden />
                                </Button>
                              </DropdownMenuTrigger>
                            </TooltipTrigger>
                          <DropdownMenuContent align="end">
                            {canDownload && (
                              <DropdownMenuItem disabled={download.isPending} onSelect={() => downloadAttachment(attachment)}>
                                <Download aria-hidden /> Unduh
                              </DropdownMenuItem>
                            )}
                            {canDownload && <DropdownMenuSeparator />}
                            {attachment.slug === lastSJSlug ? (
                              <DropdownMenuItem disabled className="flex-col items-start gap-0.5">
                                <span><Trash2 aria-hidden /> Hapus</span>
                                <span className="text-xs text-muted-foreground">{LAST_SJ_HINT}</span>
                              </DropdownMenuItem>
                            ) : (
                              <DropdownMenuItem variant="destructive" onSelect={() => setDeleting(attachment)}>
                                <Trash2 aria-hidden /> Hapus
                              </DropdownMenuItem>
                            )}
                          </DropdownMenuContent>
                          </DropdownMenu>
                          <TooltipContent>Aksi lainnya</TooltipContent>
                        </Tooltip>
                      </Can>
                    ) : canDownload ? (
                      <IconAction label="Unduh lampiran">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="size-8"
                          aria-label={`Unduh ${attachment.title}`}
                          disabled={download.isPending}
                          onClick={() => downloadAttachment(attachment)}
                        >
                          <Download className="size-4" aria-hidden />
                        </Button>
                      </IconAction>
                    ) : null}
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
      {previewing && (
        <AttachmentPreviewDialog
          open
          onOpenChange={(value) => {
            if (!value) setPreviewing(null);
          }}
          attachment={previewing}
          ownerType={ownerType}
          ownerSlug={ownerSlug}
        />
      )}
    </>
  );
}
