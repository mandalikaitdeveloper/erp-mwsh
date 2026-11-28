import { useMemo, useRef, useState } from "react";
import { useNavigate, useRouter } from "@tanstack/react-router";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { latestClosedPeriod } from "@erp/shared/lib/period-month";
import type { QueryItemIssuanceEntryDTO } from "@erp/shared/item/issuance/issuance.schema";
import { usePageTitle } from "@/components/providers/page-title";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { Form } from "@/components/ui/form/main";
import { MonthPicker } from "@/components/ui/form/month-picker";
import { Label } from "@/components/ui/label";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";
import { Skeleton } from "@/components/ui/skeleton";
import { useSingleFlight } from "@/hooks/use-single-flight";
import { handleApiFormError } from "@/lib/utils/error";
import { classifyMutationOutcome } from "@/lib/mutation-outcome";
import { ItemPanelGuardDialogs } from "../../components/item-panel-guard-dialogs";
import { UNCERTAIN_MESSAGE, UNCERTAIN_TITLE } from "../../item-messages";
import { useItemPanelGuard } from "../../use-item-panel-guard";
import { IssuanceItemPicker, type IssuanceItemChoice } from "../components/issuance-item-picker";
import { ISSUANCE_TITLE, type IssuancePeriod } from "../components/issuance-labels";
import type { ItemIssuanceType } from "../issuance.service";
import { useFormItemIssuance, useItemIssuanceEntry } from "../use.issuance";
import {
  CLOSE_UNCERTAIN_DESCRIPTION, CLOSE_UNCERTAIN_TITLE, DISCARD_DESCRIPTION, DISCARD_TITLE, LOAD_FAILED_MESSAGE,
  NO_CHANGE_MESSAGE, catatFailureMessage,
} from "./catat-messages";
import { CatatChannelTable } from "./catat-channel-table";
import {
  EMPTY_CATAT_FORM, catatFormSchema, catatTotal, mapCatatServerPath, toCatatFormValues, toCatatSaveRequest,
  type CatatFormValues, type CatatSaveAttempt,
} from "./catat.schema";

interface CatatPageProps {
  type: ItemIssuanceType;
  /** The validated search of the route: an item and a period, all optional (`validateIssuanceCatatSearch`). */
  search: Partial<QueryItemIssuanceEntryDTO>;
}

// The list route validates its search, so a leave without history gives it the default one.
const LIST_SEARCH = { page: 1, take: 25, sortBy: "total_qty", sortOrder: "desc" } as const;

interface Selection {
  itemId: string | undefined;
  period: IssuancePeriod;
}

/** BR4: a period after the latest closed period opens as the latest closed period. */
function clampPeriod(year: number | undefined, month: number | undefined): IssuancePeriod {
  const closed = latestClosedPeriod();
  if (year === undefined || month === undefined) return closed;
  return year * 12 + month > closed.year * 12 + closed.month ? closed : { year, month };
}

/**
 * The Catat page: the quantities of one item for one period, one row per channel (ui.md → Catat page, AC1).
 * "Simpan" sends only the changed channels. A change of item or period, and a close, ask before they drop typed
 * quantities (DS-O05). A lost answer keeps the form read-only until "Kirim Ulang" or a close (DS-M07).
 */
export function CatatPage({ type, search }: CatatPageProps) {
  usePageTitle(`Catat ${ISSUANCE_TITLE[type]}`);
  const router = useRouter();
  const navigate = useNavigate();
  const { save } = useFormItemIssuance(type);
  // From a row the item is read-only text; without one the user picks it (ui.md).
  const [itemFromRow] = useState(search.item_id !== undefined);
  const [picked, setPicked] = useState<IssuanceItemChoice | null>(null);
  const [selection, setSelection] = useState<Selection>(() => ({ itemId: search.item_id, period: clampPeriod(search.year, search.month) }));
  const [pendingChange, setPendingChange] = useState<Partial<Selection> & { picked?: IssuanceItemChoice } | null>(null);
  const [pageMessage, setPageMessage] = useState<string | null>(null);
  const [noChange, setNoChange] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [askUncertainClose, setAskUncertainClose] = useState(false);
  const attemptRef = useRef<CatatSaveAttempt | null>(null);

  const { itemId, period } = selection;
  const entry = useItemIssuanceEntry(type, itemId ? { item_id: itemId, year: period.year, month: period.month } : undefined);
  const loaded = entry.data;

  // The form follows the loaded entry. Typed values stay when a refetch brings the same record again.
  const values = useMemo(() => (loaded ? toCatatFormValues(loaded) : EMPTY_CATAT_FORM), [loaded]);
  const form = useForm<CatatFormValues>({
    resolver: zodResolver(catatFormSchema(type)),
    defaultValues: EMPTY_CATAT_FORM,
    values,
    resetOptions: { keepDirtyValues: true },
  });
  const watched = form.watch();
  const dirty = form.formState.isDirty;

  const leave = () => {
    if (router.history.canGoBack()) router.history.back();
    else void navigate({ to: type === "fg" ? "/item/issuance/fg" : "/item/issuance/rm", search: LIST_SEARCH });
  };
  const guard = useItemPanelGuard({ dirty: dirty || uncertain, onClose: leave });
  const closePage = () => (uncertain ? setAskUncertainClose(true) : guard.requestClose());

  const applyChange = (next: Partial<Selection>, choice?: IssuanceItemChoice) => {
    setSelection((current) => ({ ...current, ...next }));
    if (choice) setPicked(choice);
    form.reset(EMPTY_CATAT_FORM);
    setPageMessage(null);
    setNoChange(false);
  };
  const requestChange = (next: Partial<Selection>, choice?: IssuanceItemChoice) => {
    if (dirty) setPendingChange({ ...next, picked: choice });
    else applyChange(next, choice);
  };

  const showFailure = (error: unknown, attempt: CatatSaveAttempt) => {
    // A lost answer is not a failure: the save may have committed (DS-M07).
    if (classifyMutationOutcome(error) === "uncertain") {
      setUncertain(true);
      return;
    }
    setUncertain(false);
    attemptRef.current = null;
    const handled = handleApiFormError(error, form.setError, {
      mapPath: (path) => mapCatatServerPath(path, attempt.formIndexes),
      onUnmappedIssue: setPageMessage,
    });
    if (!handled) setPageMessage(catatFailureMessage(error));
  };

  // A second click before the next render sends nothing. A resend sends the body of the first attempt.
  const submit = useSingleFlight(async (input: CatatFormValues, resend: boolean) => {
    if (!loaded || !itemId) return;
    setPageMessage(null);
    setNoChange(false);
    const attempt = resend && attemptRef.current
      ? attemptRef.current
      : toCatatSaveRequest({ item_id: itemId, year: period.year, month: period.month }, loaded.channels, input);
    if (attempt.body.channels.length === 0) {
      setNoChange(true);
      return;
    }
    attemptRef.current = attempt;
    try {
      await save.mutateAsync(attempt.body);
      // The save is ours: the guard must not ask about the data it just saved.
      guard.allowLeave();
      leave();
    } catch (error) {
      showFailure(error, attempt);
    }
  });

  const busy = save.isPending;
  const itemText = loaded ? `${loaded.sku} — ${loaded.name}` : "Memuat...";

  return (
    <div className="flex w-full flex-col gap-5">
      <header>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">Catat {ISSUANCE_TITLE[type]}</h1>
      </header>

      <Form methods={form} onSubmit={form.handleSubmit((input) => submit(input, false))} className="flex flex-col gap-5">
        {uncertain && <MutationOutcomeNotice title={UNCERTAIN_TITLE} description={UNCERTAIN_MESSAGE} />}
        {pageMessage && (
          <Alert variant="destructive" className="rounded-md">
            <AlertDescription className="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
              <span>{pageMessage}</span>
              <Button type="button" variant="outline" size="sm" onClick={() => void entry.refetch()}>Muat Ulang</Button>
            </AlertDescription>
          </Alert>
        )}

        <div className="grid max-w-xl gap-4">
          <div className="grid gap-1.5">
            <Label>Item *</Label>
            {itemFromRow
              ? <p className="text-sm font-medium text-foreground">{itemText}</p>
              : <IssuanceItemPicker type={type} value={picked} disabled={uncertain || busy}
                  onChange={(choice) => requestChange({ itemId: choice.item_id }, choice)} />}
          </div>
          <div className="grid gap-1.5">
            <Label>Periode *</Label>
            <MonthPicker value={period} onChange={(next) => requestChange({ period: next })}
              className="w-full" disabled={uncertain || busy} max={latestClosedPeriod()} />
          </div>
        </div>

        <section aria-label="Qty per Channel" className="flex flex-col gap-2">
          <h2 className="text-sm font-bold text-foreground">Qty per Channel</h2>
          {!itemId && <p className="text-sm text-muted-foreground">Pilih item untuk memuat qty per channel.</p>}
          {itemId && entry.isLoading && <Skeleton className="h-40 w-full" />}
          {itemId && entry.isError && (
            <Alert variant="destructive" className="rounded-md">
              <AlertDescription className="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
                <span>{LOAD_FAILED_MESSAGE}</span>
                <Button type="button" variant="outline" size="sm" onClick={() => void entry.refetch()}>Muat Ulang</Button>
              </AlertDescription>
            </Alert>
          )}
          {loaded && (
            <div className="overflow-auto rounded border">
              <CatatChannelTable type={type} channels={loaded.channels} control={form.control} total={catatTotal(type, watched)} frozen={uncertain || busy} />
            </div>
          )}
        </section>

        {noChange && <p role="status" className="text-sm text-muted-foreground">{NO_CHANGE_MESSAGE}</p>}

        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" disabled={busy} onClick={closePage}>Batal</Button>
          {uncertain ? (
            <Button type="button" variant="success" disabled={busy} onClick={() => void submit(form.getValues(), true)}>
              {busy ? "Menyimpan..." : "Kirim Ulang"}
            </Button>
          ) : (
            <Button type="submit" variant="success" disabled={!loaded || busy}>{busy ? "Menyimpan..." : "Simpan"}</Button>
          )}
        </div>
      </Form>

      <ItemPanelGuardDialogs guard={guard} discardDescription={DISCARD_DESCRIPTION} />
      <ConfirmDialog
        open={pendingChange !== null}
        onOpenChange={(open) => { if (!open) setPendingChange(null); }}
        title={DISCARD_TITLE}
        description={DISCARD_DESCRIPTION}
        confirmLabel="Buang"
        cancelLabel="Batal"
        variant="destructive"
        onConfirm={() => {
          if (pendingChange) applyChange({ itemId: pendingChange.itemId ?? itemId, period: pendingChange.period ?? period }, pendingChange.picked);
          setPendingChange(null);
        }}
      />
      <ConfirmDialog
        open={askUncertainClose}
        onOpenChange={setAskUncertainClose}
        title={CLOSE_UNCERTAIN_TITLE}
        description={CLOSE_UNCERTAIN_DESCRIPTION}
        confirmLabel="Tutup"
        cancelLabel="Batal"
        onConfirm={() => { guard.allowLeave(); leave(); }}
      />
    </div>
  );
}
