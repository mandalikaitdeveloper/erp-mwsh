import { useState } from "react";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { useReturnFocus } from "@/features/qc/incoming/use.return-focus";

/** The close of a dialog whose last save has an unknown result: it asks first (DS-M07). The page keeps the attempt. */
export function useLeaveUnknownSave(uncertain: boolean, onClose: () => void) {
  const [asking, setAsking] = useState(false);
  return {
    requestClose: () => (uncertain ? setAsking(true) : onClose()),
    question: { open: asking && uncertain, onOpenChange: setAsking, onConfirm: onClose },
  };
}

type LeaveUnknownSaveProps = ReturnType<typeof useLeaveUnknownSave>["question"];

export function LeaveUnknownSave(question: LeaveUnknownSaveProps) {
  const returnFocus = useReturnFocus(question.open);
  return <ConfirmDialog {...question} title="Tutup tanpa memastikan status?" description="Status penyimpanan terakhir belum pasti. Periksa hasilnya di halaman ini." confirmLabel="Tutup" onCloseAutoFocus={returnFocus} />;
}
