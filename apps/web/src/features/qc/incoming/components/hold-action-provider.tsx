import { createContext, useContext, type ReactNode } from "react";
import { useSetAtom } from "jotai";
import { QCCommandNotice, QCSavedNotice } from "@/features/qc/components/qc-command-notice";
import { useQCRefusal } from "@/features/qc/use.qc-command";
import { errorAtom } from "@/shared/store";
import type { IncomingHoldAction } from "../use.incoming-hold-action";
import { HoldActionDialog } from "./hold-action-dialog";

const HoldActionContext = createContext<IncomingHoldAction | null>(null);

/** The "Isi Berita Acara" of the page. Each opener below the provider uses the same dialog and the same attempt. */
export function useHoldAction(): IncomingHoldAction {
  const holdAction = useContext(HoldActionContext);
  if (!holdAction) throw new Error("useHoldAction needs a HoldActionProvider");
  return holdAction;
}

/** `visible`: the page shows its detail. A hidden detail hides the texts in the same render, also while a send runs (FS12). */
type HoldActionProviderProps = { holdAction: IncomingHoldAction; visible?: boolean; children: ReactNode };

export function HoldActionProvider({ holdAction, visible = true, children }: HoldActionProviderProps) {
  return (
    <HoldActionContext value={holdAction}>
      {children}
      {visible && holdAction.shown && holdAction.session
        ? <HoldActionDialog holdAction={holdAction} session={holdAction.session} />
        : <ClosedHoldActionRefusal holdAction={holdAction} />}
    </HoldActionContext>
  );
}

/** A refusal that comes without the dialog ends the attempt too. Its message can name the lot, so the user reads only that nothing was saved. */
function ClosedHoldActionRefusal({ holdAction }: { holdAction: IncomingHoldAction }) {
  const setError = useSetAtom(errorAtom);
  useQCRefusal(holdAction, () => {
    holdAction.drop();
    setError({ message: "Isi Berita Acara tidak tersimpan." });
  });
  return null;
}

/** The unknown or unread result of a save while its dialog is closed (DS-M07). */
export function HoldActionNotice() {
  const holdAction = useHoldAction();
  if (holdAction.shown) return null;
  if (holdAction.uncertain) {
    return <QCCommandNotice command={holdAction.command} subject="isi Berita Acara" onCheck={() => void holdAction.check()} open={{ label: "Lihat Isi Berita Acara", onClick: holdAction.reopen }} />;
  }
  return holdAction.saved === "failed" ? <QCSavedNotice what="Isi BA" onReload={() => void holdAction.check()} /> : null;
}
