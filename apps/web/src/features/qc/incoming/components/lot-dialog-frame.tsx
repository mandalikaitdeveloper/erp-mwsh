import { useEffect, useRef, type ComponentProps, type ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { QCDialogHeader, QCForm, QCLoading } from "../../components/qc-ui";
import { focusOpenerOrTitle } from "../use.return-focus";

const FIRST_FIELD = "input, textarea, [role=combobox], [role=radio], [role=checkbox]";

type LotDialogFrameProps = Pick<ComponentProps<typeof QCForm>, "methods" | "onSubmit"> & {
  icon: LucideIcon;
  title: string;
  description: string;
  /** The lots that this dialog can still work on. One lot shows as text. */
  lots: readonly { slug: string; label: string }[];
  /** The slug of the shown lot. */
  lot: string;
  onLotChange: (slug: string) => void;
  /** The quantity that the work starts from, for example "Jumlah diterima 1.000 Pcs". */
  fact?: ReactNode;
  /** Actions on the shown lot that write nothing. They stay usable while the fields are locked. */
  tools?: ReactNode;
  /** Esc, the close button, and a click outside. The owner asks before it drops entries. */
  onClose: () => void;
  /** A save runs or its result is unknown: the fields are read-only. */
  locked: boolean;
  /** The fresh detail of the next lot loads. */
  loading?: boolean;
  /** A status with its own action, for example an uncertain save. It stays usable while the fields are locked. */
  notice?: ReactNode;
  /** The result of the entries (D7). */
  summary: ReactNode;
  actions: ReactNode;
  children: ReactNode;
};

/**
 * The frame of "Cek Kuantitas", "Koreksi Hitung", "Cek Kualitas", and "Keputusan Akhir" (ui.md → D1, D2, D7): one lot per view,
 * and only the body scrolls. Mount it while the dialog is open.
 */
export function LotDialogFrame({ icon, title, description, lots, lot, onLotChange, fact, tools, onClose, methods, onSubmit, locked, loading = false,
  notice, summary, actions, children }: LotDialogFrameProps) {
  const body = useRef<HTMLFieldSetElement>(null);
  const opener = useRef<Element | null>(null);
  const wasLoading = useRef(loading);
  const focusFirstField = () => {
    const field = body.current?.querySelector<HTMLElement>(FIRST_FIELD);
    field?.focus();
    return Boolean(field);
  };

  // "Simpan & Lanjut" waits for the next lot; its button lost the focus meanwhile.
  useEffect(() => {
    if (wasLoading.current && !loading) focusFirstField();
    wasLoading.current = loading;
  }, [loading]);

  const place = lots.findIndex((entry) => entry.slug === lot);
  const shown = lots[place];
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent
        className="flex max-h-[90vh] flex-col gap-0 overflow-hidden p-0 max-sm:h-dvh max-sm:max-h-none max-sm:max-w-none max-sm:rounded-none max-sm:border-0 sm:max-w-3xl"
        onOpenAutoFocus={(event) => {
          opener.current = document.activeElement;
          if (focusFirstField()) event.preventDefault();
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          focusOpenerOrTitle(opener.current);
        }}
      >
        <QCForm methods={methods} onSubmit={onSubmit} className="flex min-h-0 flex-1 flex-col">
          <div className="flex flex-col gap-3 border-b border-border px-6 pt-6 pb-3 max-sm:px-4 max-sm:pt-4">
            <QCDialogHeader icon={icon} title={title} description={description} />
            {shown && (
              <div className="flex flex-col gap-2 text-sm sm:flex-row sm:items-center sm:justify-between">
                {lots.length > 1 ? (
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="shrink-0 text-muted-foreground" aria-hidden>Lot {place + 1} dari {lots.length}</span>
                    <Select value={lot} onValueChange={onLotChange} disabled={locked || loading}>
                      <SelectTrigger className="min-w-0 flex-1 max-sm:h-11 max-sm:text-base" aria-label={`Lot ${place + 1} dari ${lots.length}`}><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {lots.map((entry) => <SelectItem key={entry.slug} value={entry.slug}>{entry.label}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                ) : <p className="min-w-0 break-words font-semibold text-foreground">{shown.label}</p>}
                <div className="flex shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-2">
                  {fact && <p className="tabular-nums text-foreground">{fact}</p>}
                  {tools}
                </div>
              </div>
            )}
          </div>
          <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-6 py-4 max-sm:px-4">
            {notice}
            {loading ? <QCLoading /> : (
              <fieldset ref={body} disabled={locked} className="flex min-w-0 flex-col gap-4">{children}</fieldset>
            )}
          </div>
          <div className="flex flex-col gap-3 border-t border-border px-6 py-3 max-sm:px-4 sm:flex-row sm:items-center sm:justify-between">
            <div aria-live="polite" className="text-sm font-semibold tabular-nums text-foreground">{summary}</div>
            <div className="flex flex-wrap gap-2 max-sm:[&>button]:h-11 max-sm:[&>button]:flex-1 sm:shrink-0 sm:justify-end">{actions}</div>
          </div>
        </QCForm>
      </DialogContent>
    </Dialog>
  );
}

type LotSaveActionsProps = {
  /** The name of the save on the last or only lot, for example "Simpan Koreksi". */
  saveLabel: string;
  /** Another lot follows: the submit is "Simpan & Lanjut", and this is "Simpan". */
  onSaveStay?: () => void;
  busy: boolean;
  /** A read must end before a save, for example the next lot. */
  waiting?: boolean;
  uncertain: boolean;
  canResend: boolean;
  onResend: () => void;
  onClose: () => void;
  /** The entries stay on this device, so a close cancels nothing: the button says "Tutup". */
  kept?: boolean;
};

/** The footer buttons of a save (D3). The primary is the submit of the form; an uncertain save offers its resend (DS-M07). */
export function LotSaveActions({ saveLabel, onSaveStay, busy, waiting = false, uncertain, canResend, onResend, onClose, kept = false }: LotSaveActionsProps) {
  if (uncertain) {
    return (
      <>
        {canResend && <Button type="button" size="sm" disabled={busy} onClick={onResend}>Kirim Ulang</Button>}
        <Button type="button" variant="outline" size="sm" disabled={busy} onClick={onClose}>Tutup</Button>
      </>
    );
  }
  return (
    <>
      <Button type="submit" variant="success" size="sm" disabled={busy || waiting}>
        {busy ? "Menyimpan…" : onSaveStay ? "Simpan & Lanjut" : saveLabel}
      </Button>
      {onSaveStay && <Button type="button" variant="outline" size="sm" disabled={busy || waiting} onClick={onSaveStay}>Simpan</Button>}
      <Button type="button" variant="outline" size="sm" disabled={busy} onClick={onClose}>{kept ? "Tutup" : "Batal"}</Button>
    </>
  );
}
