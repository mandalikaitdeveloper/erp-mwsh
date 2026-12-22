import type { ReactNode } from "react";
import { Undo2 } from "lucide-react";
import { Can } from "@/components/auth/can";
import { Button } from "@/components/ui/button";
import type { PermissionKey } from "@/shared/permissions";
import type { QCIncomingCorrectionKindDTO } from "@erp/shared/enums";

// The count part and the decision part of the lot history share this row and its "Koreksi" button.
export type IncomingCountCorrectionTarget = { kind: "COUNT"; sourceSlug: string; lotSlug: string; label: string };
export type IncomingReasonCorrectionTarget = { kind: "RECEIVE" | "DECISION"; sourceSlug: string; label: string };
export type IncomingCorrectionTarget = IncomingCountCorrectionTarget | IncomingReasonCorrectionTarget;

export type IncomingHistoryActions = {
  correctable: (kind: QCIncomingCorrectionKindDTO) => boolean;
  correctionPermissions: (kind: QCIncomingCorrectionKindDTO) => PermissionKey[];
  onCorrect: (target: IncomingCorrectionTarget) => void;
};

/** One change of stored text: it moved no stock, so it has no "Koreksi". It keeps the spaces and the line breaks of the text. */
export function IncomingChangeRow({ children }: { children: ReactNode }) {
  return <li className="rounded-md bg-muted/40 px-3 py-2.5 text-xs whitespace-pre-wrap break-words">{children}</li>;
}

/** One transaction of a lot. `corrected`: a correction reversed it, so it offers no second one. */
export function IncomingHistoryRow({ target, corrected, correctable, correctionPermissions, onCorrect, children }: IncomingHistoryActions & {
  target: IncomingCorrectionTarget;
  corrected: boolean;
  children: ReactNode;
}) {
  return (
    <li className="flex items-start justify-between gap-2 rounded-md bg-muted/40 px-3 py-1.5 text-xs">
      <span className="min-w-0 break-words py-1">
        {children}
        {corrected && <span className="ml-2 font-semibold text-destructive">(dikoreksi)</span>}
      </span>
      {!corrected && correctable(target.kind) && (
        <Can allOf={correctionPermissions(target.kind)}>
          <Button type="button" variant="ghost" size="sm" className="h-7 shrink-0 px-2 text-xs max-sm:h-11" aria-label={`Koreksi ${target.label}`} onClick={() => onCorrect(target)}>
            <Undo2 className="mr-1 size-3.5" aria-hidden /> Koreksi
          </Button>
        </Can>
      )}
    </li>
  );
}
