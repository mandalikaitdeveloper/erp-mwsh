import { useEffect, useRef, useState } from "react";
import { ShieldCheck } from "lucide-react";
import type { ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { Button } from "@/components/ui/button";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";
import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS } from "@/shared/permissions";
import { QCFormError } from "../../components/qc-ui";
import { qty } from "../../qc-format";
import { entryResult, waitsForBa, type DecisionLotRow } from "../incoming-decision-forms";
import { decisionReloadMessage } from "../incoming-errors";
import { useIncomingDecisionForm, type DecisionDraft } from "../use.incoming-decision-form";
import type { DecisionRecovery } from "../use.incoming-decision-recovery";
import { renderBaHoldPrint } from "../prints/ba-hold-print";
import { useLotDialogGuard } from "../use.lot-dialog-guard";
import { useActionLotPrint } from "../use.lot-print";
import { useBaUpload } from "./ba-upload-provider";
import { DecisionHoldDialogs, DecisionHoldPanel, type HoldDialog } from "./decision-hold-panel";
import { DecisionSamples } from "./decision-samples";
import { IncomingDefectPhotoDialog, type ShownDefectPhoto } from "./defect-photo-dialog";
import { DecisionLotForm, DecisionPlanLine, decisionSummary } from "./incoming-decision-lot";
import { DecisionStandardField } from "./incoming-decision-standard";
import { DecisionPlanAlert, DecisionStatusNotice } from "./incoming-decision-status";
import { useStandardSearch } from "./incoming-sampling-standard-combobox";
import { LotDialogFrame, LotSaveActions } from "./lot-dialog-frame";
import { LotDiscardDialog } from "./lot-discard-dialog";
import { LotSpkButton } from "./lot-spk-button";

const lotLabel = ({ item, lot }: DecisionLotRow) => ({ slug: lot.slug, label: `${lot.lot_code} · ${item.rm.name}` });

type IncomingDecisionDialogProps = DecisionRecovery & { open: boolean; onOpenChange: (open: boolean) => void; incoming: ResponseQCIncomingDTO };

/** "Keputusan Kualitas": one lot per view (ui.md → D1, D2, D12). It stays mounted, so an unknown save can show its entries again. */
export function IncomingDecisionDialog({ open, onOpenChange, incoming, ...recovery }: IncomingDecisionDialogProps) {
  const [draft, setDraft] = useState<DecisionDraft | null>(null);
  if (!open) return null;
  return <OpenDecisionDialog incoming={incoming} recovery={recovery} draft={recovery.command.attempt?.replay ? draft : null} onDraft={setDraft}
    onClose={() => onOpenChange(false)} />;
}

type OpenDecisionDialogProps = {
  incoming: ResponseQCIncomingDTO;
  recovery: DecisionRecovery;
  draft: DecisionDraft | null;
  onDraft: (draft: DecisionDraft) => void;
  onClose: () => void;
};

function OpenDecisionDialog({ incoming, recovery, draft, onDraft, onClose }: OpenDecisionDialogProps) {
  const { has } = usePermissions();
  // The combobox lists versions through qc:sampling-standard:read (sampling-standard-simplify ui.md → Elements).
  const canChoose = has(PERMISSIONS.qc.incomingSamplingChoose) && has(PERMISSIONS.qc.samplingStandardRead);
  const decision = useIncomingDecisionForm({ incoming, recovery, canChoose, draft, onDraft, onClose });
  const { form, values, row, rows, context, plan, busy, uncertain, warning, standard } = decision;
  const guard = useLotDialogGuard({ dirty: decision.dirty, uncertain, busy, onClose });
  const [photo, setPhoto] = useState<ShownDefectPhoto | null>(null);
  const [holdDialog, setHoldDialog] = useState<HoldDialog | null>(null);
  const { print, isPending: printing } = useActionLotPrint();
  const [pickerFor, setPickerFor] = useState<string | null>(null);
  const entries = useRef<HTMLDivElement>(null);

  const picks = canChoose && context?.stage === "FIRST" && standard.defaultStandard !== null;
  const pickerOpen = picks && (values.standard !== "" || pickerFor === row?.lot.slug);
  const search = useStandardSearch(pickerOpen);
  // "Simpan" waits for the version list of the active search too (sampling-standard-simplify ui.md → States). An upload with
  // an unknown result can change the version of the lot, so the decision waits for it (DS-M07).
  const { uncertain: baUncertain } = useBaUpload();
  const waiting = baUncertain || decision.waiting || (pickerOpen && search.list.isError);
  const save = (after: "next" | "close") => { if (!baUncertain && (warning || !waiting)) void decision.save(after); };

  // DS-O04: the first field with an error gets the focus, else the message of the form.
  useEffect(() => {
    if (decision.refusals === 0) return;
    (entries.current?.querySelector<HTMLElement>("[aria-invalid=true]") ?? entries.current?.querySelector<HTMLElement>("[data-form-error]"))?.focus();
  }, [decision.refusals]);

  const rootError = form.formState.errors.root?.message;
  const lots = (row && !rows.some(({ lot }) => lot.slug === row.lot.slug) ? [row, ...rows] : rows).map(lotLabel);
  const holds = context !== null && entryResult(values, context) === "HOLD";
  const fact = context && row && `${context.stage === "HOLD" ? "HOLD" : "Belum diputuskan"} ${qty(row.lot.hold_qty, context.uom)}`;
  const onNext = !holds && decision.hasNext;
  const onHold = context?.stage === "HOLD";
  // Nothing can be decided here until the signed BA is stored (BR53).
  const needsBa = context !== null && waitsForBa(context);
  const changeLot = (next: DecisionLotRow | undefined) => guard.requestLot(() => decision.openLot(next ?? null, values));
  // The next lot in the order of the lot select, and the first one after the last.
  const place = rows.findIndex(({ lot }) => lot.slug === row?.lot.slug);
  const nextLot = [...rows.slice(place + 1), ...rows.slice(0, Math.max(place, 0))][0];
  return (
    <>
      <LotDialogFrame
        icon={ShieldCheck} title="Keputusan Kualitas" description={onHold ? "Unggah BA bertanda tangan, lalu tentukan tindakan untuk lot ini." : "Catat cacat sampel, lalu putuskan satu lot."}
        lots={lots} lot={row?.lot.slug ?? ""} fact={fact} tools={row && <LotSpkButton incoming={incoming} lotSlug={row.lot.slug} />} onClose={guard.requestClose}
        onLotChange={(slug) => changeLot(rows.find(({ lot }) => lot.slug === slug))}
        methods={form} onSubmit={(event) => { event.preventDefault(); save(onNext ? "next" : "close"); }}
        locked={uncertain || busy} loading={decision.moving}
        notice={uncertain ? <DecisionStatusNotice canResend={recovery.command.canResend} busy={busy} reload={decision.reloadPlans} />
          : !decision.moving && <DecisionPlanAlert alertRef={decision.alert} warning={warning} planChanged={recovery.planChanged} refresh={decision.refresh}
            refreshing={decision.refreshing} onAccept={decision.acceptPlans} onReload={() => void decision.reloadPlans()} />}
        summary={context && decisionSummary(values, context)}
        actions={row && (!needsBa || uncertain)
          ? <LotSaveActions saveLabel={holds ? "Tahan Lot" : "Simpan Keputusan"} onSaveStay={onNext ? () => save("close") : undefined} busy={busy} waiting={waiting}
            uncertain={uncertain} canResend={recovery.command.canResend} onResend={() => void decision.resend()} onClose={guard.requestClose} />
          : (
            <>
              {row && nextLot && <Button type="button" size="sm" disabled={decision.moving} onClick={() => changeLot(nextLot)}>Lot Berikutnya</Button>}
              <Button type="button" variant="outline" size="sm" onClick={guard.requestClose}>Tutup</Button>
            </>
          )}
      >
        <div ref={entries} className="flex flex-col gap-4">
          {!row && <p className="text-sm text-muted-foreground">Tidak ada lot terhitung yang belum diputuskan.</p>}
          {row && context && (
            <>
              {onHold && <DecisionHoldPanel form={form} context={context} row={row} onOpen={setHoldDialog} onOpenPhoto={setPhoto} printing={printing}
                onPrint={(hold) => void print(() => renderBaHoldPrint({ incoming, item: row.item, lot: row.lot, hold }))} />}
              {!onHold && <DecisionPlanLine plan={plan} isDefault={context.stage === "FIRST" && values.standard === ""} changed={decision.changed} loading={standard.loading} />}
              {picks && <DecisionStandardField form={form} standard={standard} open={pickerOpen} onOpen={() => setPickerFor(row.lot.slug)} disabled={uncertain || busy} search={search} />}
              {(!onHold || (values.action !== "" && !needsBa)) && (
                <DecisionLotForm form={form} values={values} context={context} lot={row.lot} onPreparing={decision.onPreparing} onOpenPhoto={setPhoto}
                  samples={has(PERMISSIONS.qc.issueWrite) && <DecisionSamples key={row.lot.slug} form={form} uom={context.uom} />} />
              )}
            </>
          )}
          {rootError && (
            <div data-form-error tabIndex={-1}>
              {rootError === decisionReloadMessage ? <MutationOutcomeNotice title={rootError} /> : <QCFormError message={rootError} />}
            </div>
          )}
        </div>
      </LotDialogFrame>
      {row && context && holdDialog && <DecisionHoldDialogs dialog={holdDialog} row={row} context={context} onClose={() => setHoldDialog(null)} />}
      {photo && <IncomingDefectPhotoDialog {...photo} incomingSlug={incoming.slug} onClose={() => setPhoto(null)} />}
      <LotDiscardDialog {...guard.discard} />
      <LotDiscardDialog {...guard.leave} />
    </>
  );
}
