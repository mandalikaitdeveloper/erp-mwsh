import { ClipboardCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription } from "@/components/ui/dialog";
import { QCDialogHeader, QCFormError } from "@/features/qc/components/qc-ui";

/**
 * A count dialog without a lot to work on, for example after another user counted the last one (ui.md → States). It can
 * replace the form, so the owner of both dialogs knows the opener (`useReturnFocusToPage`).
 */
export function CountDoneDialog({ title, message, refusal, onClose, onCloseAutoFocus }: {
  title: string;
  message: string;
  /** The answer of a refused save whose form is gone. It stands above `message` (FS12). */
  refusal?: string | null;
  onClose: () => void;
  onCloseAutoFocus: (event: Event) => void;
}) {
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="sm:max-w-md" onCloseAutoFocus={onCloseAutoFocus}>
        <QCDialogHeader icon={ClipboardCheck} title={title} description={refusal ? undefined : message} />
        {refusal && (
          <>
            <QCFormError message={refusal} />
            <DialogDescription className="text-xs text-muted-foreground">{message}</DialogDescription>
          </>
        )}
        <div className="flex justify-end"><Button type="button" variant="outline" size="sm" onClick={onClose}>Tutup</Button></div>
      </DialogContent>
    </Dialog>
  );
}
