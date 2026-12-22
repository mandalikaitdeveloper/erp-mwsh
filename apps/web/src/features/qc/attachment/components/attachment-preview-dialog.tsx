import { useEffect, useState, type ComponentProps } from "react";
import { useSetAtom } from "jotai";
import { Download, ExternalLink } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import type { ResponseQCAttachmentDTO } from "@erp/shared/qc/attachment/attachment.schema";
import type { QCAttachmentOwnerTypeDTO } from "@erp/shared/enums";
import { QC_DOCUMENT_TYPE } from "@/features/qc/components/qc-labels";
import { errorAtom } from "@/shared/store";
import { useAttachmentDownload } from "../use.attachment";
import { navigateToAttachment } from "./attachment-download";

type AttachmentPreviewDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  attachment: ResponseQCAttachmentDTO;
  ownerType: QCAttachmentOwnerTypeDTO;
  ownerSlug: string;
  onCloseAutoFocus?: ComponentProps<typeof DialogContent>["onCloseAutoFocus"];
};

export function AttachmentPreviewDialog({
  open,
  onOpenChange,
  attachment,
  ownerType,
  ownerSlug,
  onCloseAutoFocus,
}: AttachmentPreviewDialogProps) {
  const download = useAttachmentDownload(ownerType, ownerSlug);
  const setError = useSetAtom(errorAtom);
  const [url, setUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);

  const loadPreview = () => {
    setLoading(true);
    setFailed(false);
    setUrl(null);
    download.mutate(
      { attachment_slug: attachment.slug, disposition: "inline" },
      {
        onSuccess: ({ url: signedUrl }) => {
          setUrl(signedUrl);
          setLoading(false);
        },
        onError: () => {
          setFailed(true);
          setLoading(false);
        },
      },
    );
  };

  useEffect(() => {
    if (!open) {
      setUrl(null);
      setFailed(false);
      setLoading(false);
      return;
    }
    loadPreview();
  }, [open, attachment.slug, ownerSlug, ownerType]);

  const downloadAttachment = () => {
    download.mutate(
      { attachment_slug: attachment.slug, disposition: "attachment" },
      {
        onSuccess: ({ url: signedUrl }) => navigateToAttachment(signedUrl),
        onError: (error) => setError({ message: error.message }),
      },
    );
  };

  const openPreviewInNewTab = async () => {
    const tab = window.open("", "_blank");
    if (!tab) {
      setError({ message: "Browser memblokir jendela baru. Izinkan pop-up untuk membuka dokumen." });
      return;
    }
    tab.opener = null;
    try {
      const { url: signedUrl } = await download.mutateAsync({ attachment_slug: attachment.slug, disposition: "inline" });
      tab.location.href = signedUrl;
    } catch (error) {
      tab.close();
      setError({ message: error instanceof Error ? error.message : "Gagal membuka lampiran." });
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent onCloseAutoFocus={onCloseAutoFocus} className="flex max-h-[90vh] w-full flex-col overflow-hidden sm:max-w-4xl max-sm:fixed max-sm:inset-0 max-sm:top-0 max-sm:left-0 max-sm:h-dvh max-sm:max-h-dvh max-sm:max-w-none max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-none">
        <DialogHeader className="shrink-0 text-left">
          <DialogTitle>Pratinjau Lampiran</DialogTitle>
          <DialogDescription>
            {attachment.title}
            {ownerType === "INCOMING" && <> · {QC_DOCUMENT_TYPE[attachment.document_type]}</>}
            {" · "}{attachment.original_name}
          </DialogDescription>
        </DialogHeader>
        <div className="min-h-0 flex-1 overflow-auto rounded-md border border-border bg-muted">
          {loading && <Skeleton className="h-[60vh] w-full" />}
          {failed && (
            <Alert variant="destructive" className="m-3 w-auto">
              <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
                <span>Lampiran gagal dimuat. Coba lagi.</span>
                <Button type="button" variant="outline" size="sm" onClick={loadPreview} disabled={download.isPending}>Coba Lagi</Button>
              </AlertDescription>
            </Alert>
          )}
          {url && attachment.mime_type === "application/pdf" && (
            <iframe title={`Pratinjau ${attachment.title}`} src={url} className="h-[60vh] w-full border-0" />
          )}
          {url && attachment.mime_type.startsWith("image/") && (
            <img src={url} alt={attachment.title} className="mx-auto max-h-[60vh] max-w-full object-contain" />
          )}
        </div>
        <div className="flex shrink-0 flex-wrap justify-end gap-2">
          <Button type="button" variant="outline" onClick={openPreviewInNewTab} disabled={!url || download.isPending}>
            <ExternalLink aria-hidden /> Buka di Tab Baru
          </Button>
          <Button type="button" onClick={downloadAttachment} disabled={download.isPending}>
            <Download aria-hidden /> Unduh
          </Button>
          <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Tutup</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
