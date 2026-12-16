import { ClipboardCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { IncomingCountCorrectionDialog } from "./incoming-count-correction-dialog";
import { IncomingCountDialog } from "./incoming-count-dialog";
import type { IncomingCorrectionTarget } from "./incoming-history-row";

// The count part of the Incoming page. The page decides who may count; the button and the dialogs live here.

export function IncomingCountButton({ onClick }: { onClick: () => void }) {
  return (
    <Button type="button" size="sm" onClick={onClick}>
      <ClipboardCheck className="mr-1.5 size-3.5" aria-hidden /> Hitung Kuantitas
    </Button>
  );
}

/** Mount it at the page root: the correction opens from another tab than the count. */
export function IncomingCountDialogs({ incoming, open, onOpenChange, correction, onCorrectionClose }: {
  incoming: ResponseQCIncomingDTO;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  correction: IncomingCorrectionTarget | null;
  onCorrectionClose: () => void;
}) {
  return (
    <>
      <IncomingCountDialog open={open} onOpenChange={onOpenChange} incoming={incoming} />
      {correction?.kind === "COUNT" && (
        <IncomingCountCorrectionDialog open onOpenChange={(next) => { if (!next) onCorrectionClose(); }} incoming={incoming} target={correction} />
      )}
    </>
  );
}
