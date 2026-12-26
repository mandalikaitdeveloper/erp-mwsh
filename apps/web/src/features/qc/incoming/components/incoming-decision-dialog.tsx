import { useLayoutEffect, useState } from "react";
import { ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";
import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS } from "@/shared/permissions";
import { QCFormError } from "@/features/qc/components/qc-ui";
import { qty } from "@/features/qc/qc-format";
import { useFocusFirstError } from "@/features/qc/use.focus-first-error";
import { presentQualityHold } from "../incoming-ba-state";
import { baHoldOf, canRecheck, defectSum, savesSortResult, sortResultBlocker, type DecisionLotRow } from "../incoming-decision-forms";
import { decisionReloadMessage } from "../incoming-errors";
import { useIncomingDecisionForm, type DecisionDraft } from "../use.incoming-decision-form";
import type { DecisionRecovery } from "../use.incoming-decision-recovery";
import { useLotDialogGuard } from "../use.lot-dialog-guard";
import { useBaUpload } from "./ba-upload-provider";
import { DecisionHoldPanel } from "./decision-hold-panel";
import { useHoldAction } from "./hold-action-provider";
import { HoldRecheckCard, ReleaseKeyNotice } from "./hold-recheck-card";
import { IncomingDefectPhotoDialog, type ShownDefectPhoto } from "./defect-photo-dialog";
import { DecisionLotForm, DecisionPlanCard, decisionSummary, EarlierIssues, RecheckReasonInput } from "./incoming-decision-lot";
import { DecisionStandardField } from "./incoming-decision-standard";
import { DecisionPlanAlert, DecisionStatusNotice } from "./incoming-decision-status";
import { useStandardSearch } from "./incoming-sampling-standard-combobox";
import { qualityChecks } from "./lot-check-view";
import { LotBaDialogs, type HoldDialog } from "./lot-ba-section";
import { LotDialogFrame, LotSaveActions } from "./lot-dialog-frame";
import { LotDiscardDialog } from "./lot-discard-dialog";
import { LotDraftMessage, LotDraftNotice } from "./lot-draft-notice";
import { SortResultForm } from "./sort-result-form";
import { SpecialTestSection } from "./special-test-card";
import { SupplierBatchAlert } from "./supplier-batch-alert";

const lotLabel = ({ item, lot }: DecisionLotRow) => ({ slug: lot.slug, label: `${lot.lot_code} · ${item.item.name}` });

type IncomingDecisionDialogProps = DecisionRecovery & {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The lot that the user chose on the page. */
  initialLot?: string | undefined;
  /** The last lot was released: "Keputusan Akhir" follows. */
  onFinal: (lotSlug?: string) => void;
  /** Closes this dialog and opens "Ubah Terima Fisik"; undefined without its keys (final-decision BR46). */
  onEditBatch?: (() => void) | undefined;
  incoming: ResponseQCIncomingDTO;
};

/** "Cek Kualitas": one lot per view (ui.md → D1, D2, D12). It stays mounted, so a sent save without a shown answer can show its entries again. */
export function IncomingDecisionDialog({ open, onOpenChange, onFinal, onEditBatch, incoming, initialLot, ...recovery }: IncomingDecisionDialogProps) {
  const [draft, setDraft] = useState<DecisionDraft | null>(null);
  if (!open) return null;
  return <OpenDecisionDialog incoming={incoming} initialLot={initialLot} recovery={recovery} draft={recovery.command.attempt ? draft : null} onDraft={setDraft}
    onClose={() => onOpenChange(false)} onFinal={onFinal} onEditBatch={onEditBatch} />;
}

type OpenDecisionDialogProps = {
  incoming: ResponseQCIncomingDTO;
  recovery: DecisionRecovery;
  draft: DecisionDraft | null;
  onDraft: (draft: DecisionDraft) => void;
  initialLot: string | undefined;
  onClose: () => void;
  onFinal: (lotSlug?: string) => void;
  onEditBatch: (() => void) | undefined;
};

function OpenDecisionDialog({ incoming, recovery, draft, onDraft, initialLot, onClose, onFinal, onEditBatch }: OpenDecisionDialogProps) {
  const { has } = usePermissions();
  // The combobox lists versions through qc:sampling-standard:read (sampling-standard-simplify ui.md → Elements).
  const canChoose = has(PERMISSIONS.qc.incomingSamplingChoose) && has(PERMISSIONS.qc.samplingStandardRead);
  // final-decision BR36: only Kepala QC, or another holder of the key, releases or rejects a held lot.
  const canRelease = has(PERMISSIONS.qc.incomingRelease);
  const decision = useIncomingDecisionForm({ incoming, recovery, canChoose, draft, onDraft, initialLot, onClose, onFinal });
  const { form, values, row, rows, context, plan, busy, uncertain, warning, standard } = decision;
  const guard = useLotDialogGuard({ dirty: decision.dirty && !decision.kept, uncertain, busy, onClose });
  const [photo, setPhoto] = useState<ShownDefectPhoto | null>(null);
  const [holdDialog, setHoldDialog] = useState<HoldDialog | null>(null);
  const [pickerFor, setPickerFor] = useState<string | null>(null);
  // "Putuskan tanpa hasil" drops the typed result, also the entries that a close keeps, so it asks first (DS-M03).
  const [droppingResult, setDroppingResult] = useState(false);
  const [entries, focusFirstError] = useFocusFirstError<HTMLDivElement>(busy || uncertain);

  const picks = canChoose && context?.stage === "FIRST" && standard.defaultStandard !== null;
  const pickerOpen = picks && (values.standard !== "" || pickerFor === row?.lot.slug);
  // The cards of the special tests pick from the same list; one picker is open at a time (special-test ui.md → Standar).
  const specialPicks = canChoose && Boolean(context?.special.offered) && values.has_special_tests && (values.special_tests?.length ?? 0) > 0;
  const search = useStandardSearch(pickerOpen || specialPicks);
  // "Simpan" waits for the version list of the active search too (sampling-standard-simplify ui.md → States). An upload or a save
  // of the BA texts with an unknown result can change the version of the lot, so the decision waits for it (DS-M07).
  const upload = useBaUpload();
  const holdAction = useHoldAction();
  const baUncertain = upload.uncertain || holdAction.uncertain;
  const waiting = baUncertain || decision.waiting || (pickerOpen && search.list.isError);
  // BR11: the lines must add up to Total Reject. The text under the lines says so.
  const unbalanced = context !== null && defectSum(values, context)?.matches === false;
  const save = () => { if (!baUncertain && !unbalanced && (warning || !waiting)) void decision.save(); };

  // DS-O04: the first field with an error gets the focus, else the message of the form. A disabled control takes no focus, so
  // the line message that names it (data-field-error) takes its place, in document order. A layout effect, so the focus moves in the same turn as the render of the errors.
  useLayoutEffect(() => {
    if (decision.refusals > 0) focusFirstError();
  }, [decision.refusals, focusFirstError]);

  const rootError = form.formState.errors.root?.message;
  // special-test BR21: the samples of all tests above the undecided quantity. The notice sits above "Simpan", which stays on (DS-O04).
  const specialError = form.formState.errors.special_tests;
  const sampleError = specialError?.root?.message ?? specialError?.message;
  const lots = (row && !rows.some(({ lot }) => lot.slug === row.lot.slug) ? [row, ...rows] : rows).map(lotLabel);
  const fact = context && row && (context.stage === "HOLD" ? `Ditahan ${qty(row.lot.hold_qty, context.uom)}` : `Cek ke-${context.check_number} · ${context.counted ? "Hasil hitung" : "Jumlah diterima"} ${qty(row.lot.hold_qty, context.uom)}`);
  // full-inspection: a HOLD that waits for its sort opens on the result, until Kepala QC decides without it (BR5, BR10).
  const sorting = context !== null && savesSortResult(values, context);
  const sortBlocked = sorting && sortResultBlocker(context) !== null;
  const onHold = context?.stage === "HOLD" && !sorting;
  const closedHold = onHold && !canRelease;
  const ba = row && context?.hold ? presentQualityHold(incoming, row.lot.slug, context.hold.slug) : undefined;
  const view = sorting
    ? { title: "Hasil Sortir 100%", tab: "Hasil Sortir", description: "Sortir semua sisa lot, lalu isi jumlah yang diperiksa dan total issue." }
    : onHold
      ? { title: "Tindak Lanjut Hold", tab: "Tindak Lanjut", description: `Lot tetap di Gudang QC sampai ada keputusan. Pilih ${row && canRecheck(row) ? "cek lagi atau " : ""}kelanjutan lot.` }
      : { title: "Cek Kualitas", tab: undefined, description: "Ambil sampel dari box yang dibuka, lalu isi total issue." };
  const withoutResult = sorting && canRelease && (
    <Button type="button" variant="outline" size="sm" disabled={busy || waiting} onClick={() => (decision.dirty ? setDroppingResult(true) : decision.decideWithoutResult())}>
      Putuskan tanpa hasil
    </Button>
  );
  const changeLot = (next: DecisionLotRow | undefined) => guard.requestLot(() => decision.openLot(next ?? null, values));
  return (
    <>
      <LotDialogFrame
        icon={ShieldCheck} title={view.title} currentTab={view.tab} description={view.description}
        lots={lots} lot={row?.lot.slug ?? ""} fact={fact} checks={row && context ? qualityChecks(row.lot, context.uom, setPhoto) : undefined} onClose={guard.requestClose}
        onLotChange={(slug) => changeLot(rows.find(({ lot }) => lot.slug === slug))}
        methods={form} onSubmit={(event) => { event.preventDefault(); if (!decision.opening && !closedHold && !sortBlocked) save(); }}
        locked={uncertain || busy} loading={decision.moving} opening={decision.opening}
        notice={uncertain ? <DecisionStatusNotice canResend={recovery.command.canResend} busy={busy} reload={decision.reloadPlans} />
          : !decision.moving && <>
            <DecisionPlanAlert alertRef={decision.alert} warning={warning} planChanged={recovery.planChanged} refresh={decision.refresh}
              refreshing={decision.refreshing} onAccept={decision.acceptPlans} onReload={() => void decision.reloadPlans()} />
            {decision.restored && !busy && <LotDraftNotice onRestart={decision.restart} />}
            <LotDraftMessage unused={decision.unused} failed={decision.draftFailed} />
          </>}
        summary={context && !decision.opening && decisionSummary(values, context)}
        actions={row && ((!closedHold && !sortBlocked) || uncertain)
          ? <LotSaveActions saveLabel="Simpan" busy={busy} waiting={waiting || unbalanced || decision.rejectBlocked}
            uncertain={uncertain} canResend={recovery.command.canResend} onResend={() => void decision.resend()} onClose={guard.requestClose} kept={onHold} alternative={withoutResult} />
          : <>{withoutResult}<Button type="button" variant="outline" size="sm" onClick={guard.requestClose}>Tutup</Button></>}
      >
        <div ref={entries} className="flex flex-col gap-4">
          {!row && <p className="text-sm text-muted-foreground">Tidak ada lot yang menunggu cek kualitas.</p>}
          {row && context && (
            <>
              <EarlierIssues context={context} />
              {onHold && <DecisionHoldPanel incoming={incoming} context={context} ba={ba} uncertain={uncertain} onOpen={setHoldDialog} onOpenPhoto={setPhoto}
                notice={decision.batchMissing && !closedHold && !uncertain && (
                  // The read of a refusal in the refresh cycle: the entries stay through a failed read (L472), and the
                  // plan status above shows that failure with "Coba Lagi" (BR2-F2).
                  <SupplierBatchAlert alertRef={decision.batchAlert} lotCode={row.lot.lot_code} onReload={decision.reloadBatch}
                    onEditBatch={onEditBatch && (() => guard.requestLot(onEditBatch))} />
                )} />}
              {onHold && canRecheck(row) && <HoldRecheckCard checkNumber={context.check_number} example="Pakai bila supplier sudah mengganti atau memperbaiki barang."
                disabled={waiting || busy || uncertain} onStart={decision.startRecheck} />}
              {context.replaces_hold && <RecheckReasonInput form={form} />}
              {context.stage !== "HOLD" && context.special.offered && <h3 className="text-sm font-bold text-primary">Uji Visual</h3>}
              {context.stage !== "HOLD" && (
                <DecisionPlanCard plan={plan} context={context} isDefault={context.stage === "FIRST" && values.standard === ""} changed={decision.changed} loading={standard.loading}>
                  {picks && standard.defaultStandard && (
                    <DecisionStandardField form={form} id="decision-standard" label="Standar sampling" reasonName="standard_reason"
                      picker={{ value: standard.value, defaultStandard: standard.defaultStandard, selectedName: standard.selectedName }} chosen={standard.value !== ""}
                      loading={standard.loading} readFailed={standard.readFailed} onChoose={standard.choose} onRetry={standard.retry}
                      open={pickerOpen} onOpen={() => setPickerFor(row.lot.slug)} disabled={uncertain || busy} search={search} />
                  )}
                </DecisionPlanCard>
              )}
              {sorting && <SortResultForm form={form} values={values} context={context} lot={row.lot} onPreparing={decision.onPreparing} onOpenPhoto={setPhoto} />}
              {closedHold && <ReleaseKeyNotice />}
              {!sorting && !closedHold && <DecisionLotForm form={form} values={values} context={context} lot={row.lot} onPreparing={decision.onPreparing} onOpenPhoto={setPhoto}
                rejectOff={decision.batchMissing}
                special={<SpecialTestSection form={form} values={values} context={context} special={decision.special} canChoose={canChoose} search={search}
                  disabled={uncertain || busy} onPreparing={decision.onPreparing} onOpenPhoto={setPhoto} />} />}
            </>
          )}
          {sampleError && <div data-field-error tabIndex={-1}><QCFormError message={sampleError} /></div>}
          {rootError && (
            <div data-form-error tabIndex={-1}>
              {rootError === decisionReloadMessage ? <MutationOutcomeNotice title={rootError} /> : <QCFormError message={rootError} />}
            </div>
          )}
        </div>
      </LotDialogFrame>
      {row && context && holdDialog && <LotBaDialogs dialog={holdDialog} hold={ba && baHoldOf(ba, ba.hold)} onClose={() => setHoldDialog(null)} />}
      {photo && <IncomingDefectPhotoDialog {...photo} incomingSlug={incoming.slug} onClose={() => setPhoto(null)} />}
      <LotDiscardDialog {...guard.discard} />
      <LotDiscardDialog {...guard.leave} />
      <LotDiscardDialog open={droppingResult} onOpenChange={setDroppingResult} uncertain={false}
        onConfirm={() => { setDroppingResult(false); decision.decideWithoutResult(); }} />
    </>
  );
}
