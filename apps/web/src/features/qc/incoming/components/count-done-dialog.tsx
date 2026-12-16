import { ClipboardCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { QCDialogHeader } from "../../components/qc-ui";

/** A count dialog without a lot to work on, for example after another user counted the last one (ui.md → States). */
export function CountDoneDialog({ title, message, onClose }: { title: string; message: string; onClose: () => void }) {
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="sm:max-w-md">
        <QCDialogHeader icon={ClipboardCheck} title={title} description={message} />
        <div className="flex justify-end"><Button type="button" variant="outline" size="sm" onClick={onClose}>Tutup</Button></div>
      </DialogContent>
    </Dialog>
  );
}
