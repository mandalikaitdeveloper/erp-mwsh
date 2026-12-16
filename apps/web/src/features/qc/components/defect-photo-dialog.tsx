import { useState } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { useReturnFocusToPage } from "@/features/qc/incoming/use.return-focus";

/** "Foto 1: Tutup bocor": the photo and the reason, for the buttons and the title (ui.md → Accessibility). */
export const defectPhotoTitle = (index: number, reason: string): string =>
  `Foto ${index + 1}${reason.trim() ? `: ${reason.trim()}` : ""}`;

type DefectPhotoDialogProps = {
  /** For example "Foto 1: Tutup bocor". */
  title: string;
  fileName: string;
  /** The address of the picture. Null while it loads or after it failed. */
  url: string | null;
  failed?: boolean;
  /** A read of the link runs, so an old address is not shown. */
  loading?: boolean;
  onRetry?: () => void;
  onClose: () => void;
};

/**
 * One photo of a baris cacat (lot-inspection ui.md → Foto cacat dialog). The owner reads the link, because the Incoming and the
 * PO detail use their own endpoint. Mount it while the photo is open.
 */
export function DefectPhotoDialog({ title, fileName, url, failed = false, loading = false, onRetry, onClose }: DefectPhotoDialogProps) {
  const returnFocus = useReturnFocusToPage(true);
  // The link can answer while its picture does not, for example after the link ended. A retry reads a new link.
  const [brokenUrl, setBrokenUrl] = useState<string | null>(null);
  const broken = url !== null && url === brokenUrl;
  const retry = onRetry && (() => { setBrokenUrl(null); onRetry(); });
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl" onCloseAutoFocus={returnFocus}>
        <DialogHeader className="pr-6 text-left">
          <DialogTitle className="break-words text-base font-bold">{title}</DialogTitle>
          <DialogDescription className="break-all text-xs">{fileName}</DialogDescription>
        </DialogHeader>
        {loading ? <Skeleton className="h-[40vh] w-full" aria-label="Memuat foto" /> : failed || broken ? (
          <Alert variant="destructive">
            <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
              <span>{onRetry ? "Foto gagal dimuat. Coba lagi." : "Foto gagal dimuat. Pilih foto lain."}</span>
              {retry && <Button type="button" variant="outline" size="sm" className="max-sm:h-11" onClick={retry}>Coba Lagi</Button>}
            </AlertDescription>
          </Alert>
        ) : url ? <img key={url} src={url} alt={title} onError={() => setBrokenUrl(url)} className="mx-auto max-h-[60vh] max-w-full rounded-md object-contain" />
          : <Skeleton className="h-[40vh] w-full" aria-label="Memuat foto" />}
        <div className="flex justify-end">
          <Button type="button" variant="outline" size="sm" className="max-sm:h-11" onClick={onClose}>Tutup</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
