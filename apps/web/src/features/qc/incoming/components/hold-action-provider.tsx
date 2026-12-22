import { createContext, useContext, type ReactNode } from "react";
import { QCCommandNotice, QCSavedNotice } from "@/features/qc/components/qc-command-notice";
import type { IncomingHoldAction } from "../use.incoming-hold-action";
import { HoldActionDialog } from "./hold-action-dialog";

const HoldActionContext = createContext<IncomingHoldAction | null>(null);

/** The "Isi Berita Acara" of the page. Each opener below the provider uses the same dialog and the same attempt. */
export function useHoldAction(): IncomingHoldAction {
  const holdAction = useContext(HoldActionContext);
  if (!holdAction) throw new Error("useHoldAction needs a HoldActionProvider");
  return holdAction;
}

type HoldActionProviderProps = { holdAction: IncomingHoldAction; children: ReactNode };

export function HoldActionProvider({ holdAction, children }: HoldActionProviderProps) {
  return (
    <HoldActionContext value={holdAction}>
      {children}
      {holdAction.shown && holdAction.session && <HoldActionDialog holdAction={holdAction} session={holdAction.session} />}
    </HoldActionContext>
  );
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
