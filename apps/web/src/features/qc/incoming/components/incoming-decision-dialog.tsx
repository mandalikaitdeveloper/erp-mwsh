import { useEffect, useRef, useState } from "react";
import { ShieldCheck } from "lucide-react";
import type { ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { Button } from "@/components/ui/button";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";
import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS } from "@/shared/permissions";
import { QCFormError, qty } from "../../components/qc-ui";
import { entryResult, type DecisionLotRow } from "../incoming-decision-forms";
import { decisionReloadMessage } from "../incoming-errors";
import { useIncomingDecisionForm, type DecisionDraft } from "../use.incoming-decision-form";
import type { DecisionRecovery } from "../use.incoming-decision-recovery";
import { useLotDialogGuard } from "../use.lot-dialog-guard";
import { IncomingDefectPhotoDialog, type ShownDefectPhoto } from "./defect-photo-dialog";
import { DecisionLotForm, DecisionPlanLine, decisionSummary } from "./incoming-decision-lot";
import { DecisionStandardField } from "./incoming-decision-standard";
import { DecisionPlanAlert, DecisionStatusNotice } from "./incoming-decision-status";
import { useStandardSearch } from "./incoming-sampling-standard-combobox";
import { LotDialogFrame, LotSaveActions } from "./lot-dialog-frame";
import { LotDiscardDialog } from "./lot-discard-dialog";

const lotLabel = ({ item, lot }: DecisionLotRow) => ({ slug: lot.slug, label: `${item.rm.name} · ${lot.lot_code}` });

/** "Keputusan Kualitas": one lot per view (ui.md → D1, D2, D12). It stays mounted, so an unknown save can show its entries again. */
export function IncomingDecisionDialog({ open, onOpenChange, incoming, ...recovery }: DecisionRecovery & {
  open: boolean; onOpenChange: (open: boolean) => void; incoming: ResponseQCIncomingDTO;
}) {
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
  const [pickerFor, setPickerFor] = useState<string | null>(null);
  const entries = useRef<HTMLDivElement>(null);

  const picks = canChoose && context?.stage === "FIRST" && standard.defaultStandard !== null;
  const pickerOpen = picks && (values.standard !== "" || pickerFor === row?.lot.slug);
  const search = useStandardSearch(pickerOpen);
  // "Simpan" waits for the version list of the active search too (sampling-standard-simplify ui.md → States).
  const waiting = decision.waiting || (pickerOpen && search.list.isError);
  const save = (after: "next" | "close") => { if (warning || !waiting) void decision.save(after); };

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
  return (
    <>
      <LotDialogFrame
        icon={ShieldCheck} title="Keputusan Kualitas" description="Catat cacat sampel, lalu putuskan satu lot."
        lots={lots} lot={row?.lot.slug ?? ""} fact={fact} onClose={guard.requestClose}
        onLotChange={(slug) => guard.requestLot(() => decision.openLot(rows.find(({ lot }) => lot.slug === slug) ?? null, values))}
        methods={form} onSubmit={(event) => { event.preventDefault(); save(onNext ? "next" : "close"); }}
        locked={uncertain || busy} loading={decision.moving}
        notice={uncertain ? <DecisionStatusNotice canResend={recovery.command.canResend} busy={busy} reload={decision.reloadPlans} />
          : !decision.moving && <DecisionPlanAlert alertRef={decision.alert} warning={warning} planChanged={recovery.planChanged} refresh={decision.refresh}
            refreshing={decision.refreshing} onAccept={decision.acceptPlans} onReload={() => void decision.reloadPlans()} />}
        summary={context && decisionSummary(values, context)}
        actions={row
          ? <LotSaveActions saveLabel={holds ? "Tahan Lot" : "Simpan Keputusan"} onSaveStay={onNext ? () => save("close") : undefined} busy={busy} waiting={waiting}
            uncertain={uncertain} canResend={recovery.command.canResend} onResend={() => void decision.resend()} onClose={guard.requestClose} />
          : <Button type="button" variant="outline" size="sm" onClick={guard.requestClose}>Tutup</Button>}
      >
        <div ref={entries} className="flex flex-col gap-4">
          {!row && <p className="text-sm text-muted-foreground">Tidak ada lot terhitung yang belum diputuskan.</p>}
          {row && context && (
            <>
              <DecisionPlanLine plan={plan} isDefault={context.stage === "FIRST" && values.standard === ""} changed={decision.changed} loading={standard.loading} />
              {picks && <DecisionStandardField form={form} standard={standard} open={pickerOpen} onOpen={() => setPickerFor(row.lot.slug)} disabled={uncertain || busy} search={search} />}
              <DecisionLotForm form={form} values={values} context={context} lot={row.lot} onPreparing={decision.onPreparing} onOpenPhoto={setPhoto} />
            </>
          )}
          {rootError && (
            <div data-form-error tabIndex={-1}>
              {rootError === decisionReloadMessage ? <MutationOutcomeNotice title={rootError} /> : <QCFormError message={rootError} />}
            </div>
          )}
        </div>
      </LotDialogFrame>
      {photo && <IncomingDefectPhotoDialog {...photo} incomingSlug={incoming.slug} onClose={() => setPhoto(null)} />}
      <LotDiscardDialog {...guard.discard} />
      <LotDiscardDialog {...guard.leave} />
    </>
  );
}
