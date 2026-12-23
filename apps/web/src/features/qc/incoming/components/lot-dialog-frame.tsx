import { useEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { QCDialogHeader, QCForm, QCLoading } from "@/features/qc/components/qc-ui";
import { focusOpenerOrTitle } from "../use.return-focus";
import type { LotCheck } from "./lot-check-view";

const FIRST_FIELD = "input, textarea, [role=combobox], [role=radio], [role=checkbox]";
/** The tab of the check that QC fills in now. */
const CURRENT = "current";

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
  /** The earlier checks of the lot, oldest first. With one, each check is a tab, and the form is the last tab (final-decision BR27). */
  checks?: readonly LotCheck[];
  /** The name of the last tab when it is no check, for example "Tindak Lanjut". */
  currentTab?: string | undefined;
  /** Esc, the close button, and a click outside. The owner asks before it drops entries. */
  onClose: () => void;
  /** A save runs or its result is unknown: the fields are read-only. */
  locked: boolean;
  /** The fresh detail of the next lot loads. */
  loading?: boolean;
  /** The draft of the lot is not read yet: the form takes no entry, but QC can still choose another lot (full-inspection BR20). */
  opening?: boolean;
  /** A status with its own action, for example an uncertain save. It stays usable while the fields are locked. */
  notice?: ReactNode;
  /** Read-only content above the fields, for example the stored documents. It stays usable while the fields are locked. */
  reference?: ReactNode;
  /** The result of the entries (D7). */
  summary: ReactNode;
  actions: ReactNode;
  children: ReactNode;
};

/**
 * The frame of "Cek Kuantitas", "Koreksi Hitung", "Cek Kualitas", and "Keputusan Akhir" (ui.md → D1, D2, D7): one lot per view,
 * and only the body scrolls. Mount it while the dialog is open.
 */
export function LotDialogFrame({ icon, title, description, lots, lot, onLotChange, fact, checks = [], currentTab, onClose, methods, onSubmit, locked, loading = false, opening = false,
  notice, reference, summary, actions, children }: LotDialogFrameProps) {
  const body = useRef<HTMLFieldSetElement>(null);
  const opener = useRef<Element | null>(null);
  const wasLoading = useRef(loading);
  /** The dialog opened without its fields, so the first field takes the focus when they show. */
  const focusWaits = useRef(false);
  // A locked field cannot take the focus; the dialog then keeps its own first focus (FU05).
  const focusFirstField = () => {
    const field = body.current?.querySelector<HTMLElement>(FIRST_FIELD);
    field?.focus();
    return field !== null && field !== undefined && document.activeElement === field;
  };

  // The next check of a Cek ulang waits for the fresh Incoming; its button lost the focus meanwhile.
  useEffect(() => {
    if (!loading && !opening && (wasLoading.current || focusWaits.current)) {
      focusWaits.current = false;
      focusFirstField();
    }
    wasLoading.current = loading;
  }, [loading, opening]);

  // A new check or another lot opens on its form. A save that runs or is uncertain shows its own entries.
  const view = `${lot}:${checks.length}`;
  const [picked, setPicked] = useState({ view, tab: CURRENT });
  const earlier = locked || loading || opening || picked.view !== view ? undefined : checks.find((check) => check.slug === picked.tab);
  const showTab = (tab: string) => setPicked({ view, tab });
  const currentName = currentTab ?? `Cek ${checks.length + 1}`;
  const fields = <fieldset ref={body} disabled={locked} className="flex min-w-0 flex-col gap-4">{children}</fieldset>;

  const place = lots.findIndex((entry) => entry.slug === lot);
  const shown = lots[place];
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent
        className="flex max-h-[90vh] flex-col gap-0 overflow-hidden p-0 max-sm:h-dvh max-sm:max-h-none max-sm:max-w-none max-sm:rounded-none max-sm:border-0 sm:max-w-3xl"
        onOpenAutoFocus={(event) => {
          opener.current = document.activeElement;
          if (focusFirstField()) event.preventDefault();
          else focusWaits.current = opening;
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
                    <Select value={lot} onValueChange={(slug) => { focusWaits.current = false; onLotChange(slug); }} disabled={locked || loading}>
                      <SelectTrigger className="min-w-0 flex-1 max-sm:h-11 max-sm:text-base" aria-label={`Lot ${place + 1} dari ${lots.length}`}><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {lots.map((entry) => <SelectItem key={entry.slug} value={entry.slug}>{entry.label}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                ) : <p className="min-w-0 break-words font-semibold text-foreground">{shown.label}</p>}
                {fact && <p className="shrink-0 tabular-nums text-foreground">{fact}</p>}
              </div>
            )}
          </div>
          <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-6 py-4 max-sm:px-4">
            {notice}
            {reference}
            {loading || opening ? <QCLoading /> : checks.length === 0 ? fields : (
              <Tabs value={earlier?.slug ?? CURRENT} onValueChange={showTab} className="gap-4">
                <TabsList aria-label="Riwayat cek" className="max-w-full justify-start overflow-x-auto max-sm:h-11">
                  {checks.map((check, index) => <TabsTrigger key={check.slug} value={check.slug} disabled={locked} className="flex-none px-3">Cek {index + 1} · {check.outcome}</TabsTrigger>)}
                  <TabsTrigger value={CURRENT} className="flex-none px-3">{currentName}{!currentTab && " · Sekarang"}</TabsTrigger>
                </TabsList>
                {checks.map((check) => <TabsContent key={check.slug} value={check.slug}>{check.content}</TabsContent>)}
                {/* The form stays mounted, so its entries stay while QC reads an earlier check. */}
                <TabsContent value={CURRENT} forceMount hidden={earlier !== undefined}>{fields}</TabsContent>
              </Tabs>
            )}
          </div>
          <div className="flex flex-col gap-3 border-t border-border px-6 py-3 max-sm:px-4 sm:flex-row sm:items-center sm:justify-between">
            <div aria-live="polite" className="text-sm font-semibold tabular-nums text-foreground">{earlier ? null : summary}</div>
            <div className="flex flex-wrap gap-2 max-sm:[&>button]:h-11 max-sm:[&>button]:flex-1 sm:shrink-0 sm:justify-end">
              {earlier ? <Button type="button" variant="outline" size="sm" onClick={() => showTab(CURRENT)}>Kembali ke {currentName}</Button> : actions}
            </div>
          </div>
        </QCForm>
      </DialogContent>
    </Dialog>
  );
}

type LotSaveActionsProps = {
  /** The name of the save, for example "Simpan Koreksi". */
  saveLabel: string;
  busy: boolean;
  /** A read must end before a save, for example the next lot. */
  waiting?: boolean;
  uncertain: boolean;
  canResend: boolean;
  onResend: () => void;
  onClose: () => void;
  /** The entries stay on this device, so a close cancels nothing: the button says "Tutup". */
  kept?: boolean;
  /** Another way on, between the save and the close, for example "Putuskan tanpa hasil". An uncertain save hides it. */
  alternative?: ReactNode;
};

/** The footer buttons of a save (D3). The primary is the submit of the form; an uncertain save offers its resend (DS-M07). */
export function LotSaveActions({ saveLabel, busy, waiting = false, uncertain, canResend, onResend, onClose, kept = false, alternative }: LotSaveActionsProps) {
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
        {busy ? "Menyimpan…" : saveLabel}
      </Button>
      {alternative}
      <Button type="button" variant="outline" size="sm" disabled={busy} onClick={onClose}>{kept ? "Tutup" : "Batal"}</Button>
    </>
  );
}
