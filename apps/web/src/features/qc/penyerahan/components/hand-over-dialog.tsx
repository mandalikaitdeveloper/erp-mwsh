import { useEffect, useRef, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { PackageCheck, X } from "lucide-react";
import { useFieldArray, useForm, type Resolver } from "react-hook-form";
import type { ResponseQCPenyerahanDTO, ResponseQCPenyerahanLotDTO } from "@erp/shared/qc/penyerahan/penyerahan.schema";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { InputForm } from "@/components/ui/form/input";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";
import { usePanelGuard } from "@/hooks/use-panel-guard";
import { apiErrorCode } from "@/lib/api";
import { formatNumber } from "@/lib/utils";
import { QCDialogHeader, QCForm, QCFormError, qty } from "../../components/qc-ui";
import { LotSaveActions } from "../../incoming/components/lot-dialog-frame";
import { showQCApiError } from "../../qc-form";
import { followLots, handOverFormSchema, leftOf, startLines, toHandOverItems, type HandOverLine, type HandOverValues } from "../penyerahan-form.schema";
import type { PenyerahanCreate } from "../use.penyerahan";
import { HandOverNotice } from "./hand-over-notice";

/** The lots of the dialog with their quantities. The page keeps the sent ones while the answer is unknown (DS-M07). */
export type HandOverDraft = { rows: ResponseQCPenyerahanLotDTO[]; lines: HandOverLine[] };

type HandOverDialogProps = {
  draft: HandOverDraft;
  create: PenyerahanCreate;
  onSent: (draft: HandOverDraft) => void;
  onSaved: (document: ResponseQCPenyerahanDTO) => void;
  onClose: () => void;
};

const linePath = (path: string) => (/^items\.\d+\.qty$/.test(path) ? (path.replace("items", "lines") as `lines.${number}.qty`) : null);
// The lot itself changed, so the dialog reads the lots again.
const LOT_CHANGED = ["STALE_VERSION", "QC_STATE_INVALID"];

/** "Serahkan ke …" (D2, D4): one quantity per lot. Mount it while it is open. */
export function HandOverDialog({ draft, create, onSent, onSaved, onClose }: HandOverDialogProps) {
  const { command, readLots } = create;
  const [rows, setRows] = useState(draft.rows);
  const [read, setRead] = useState<"loading" | "failed" | "ready" | null>(null);
  const shown = useRef(rows);
  const resolver: Resolver<HandOverValues> = (values, context, options) => zodResolver(handOverFormSchema(shown.current))(values, context, options);
  const form = useForm<HandOverValues>({ defaultValues: { lines: draft.lines }, resolver });
  const { fields, remove } = useFieldArray({ control: form.control, name: "lines" });
  const lines = form.watch("lines");
  const [refusals, setRefusals] = useState(0);
  const body = useRef<HTMLDivElement>(null);

  const uncertain = Boolean(command.attempt?.replay);
  const busy = command.isSaving;
  const locked = uncertain || busy;
  const dirty = JSON.stringify(lines) !== JSON.stringify(startLines(draft.rows));
  const guard = usePanelGuard({ dirty: dirty || locked, onClose });
  const warehouse = rows[0]?.destination_warehouse;

  async function reload() {
    setRead("loading");
    try {
      const fresh = await readLots(shown.current);
      form.setValue("lines", followLots(form.getValues("lines"), shown.current, fresh));
      shown.current = fresh;
      setRows(fresh);
      setRead("ready");
      await form.trigger();
    } catch {
      setRead("failed");
    }
  }

  const refusal = command.firstSendFailure ?? command.postReplayRejection;
  useEffect(() => {
    if (!refusal || !command.acknowledge(refusal.key)) return;
    const code = apiErrorCode(refusal.error) ?? "";
    // A stale version has its own text above the lines.
    if (code !== "STALE_VERSION") showQCApiError(refusal.error, form.setError, linePath);
    if (LOT_CHANGED.includes(code)) void reload();
    setRefusals((count) => count + 1);
  }, [refusal, command.acknowledge, form]);

  // The focus goes to the first refused line (DS-O04).
  useEffect(() => {
    if (refusals > 0) body.current?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus();
  }, [refusals]);

  const save = form.handleSubmit(async (values) => {
    if (locked || read === "loading") return;
    onSent({ rows: shown.current, lines: values.lines });
    const result = await command.submit({ items: toHandOverItems(values, shown.current) }).catch(() => null);
    if (result?.sent) onSaved(result.response);
  });
  const resend = async () => {
    const result = await command.resend().catch(() => null);
    if (result?.sent) onSaved(result.response);
  };

  return (
    <>
      <Dialog open onOpenChange={(open) => { if (!open && !busy) guard.requestClose(); }}>
        <DialogContent className="flex max-h-[90vh] flex-col overflow-hidden sm:max-w-2xl">
          <QCDialogHeader icon={PackageCheck} title={`Serahkan ke ${warehouse?.name ?? "gudang tujuan"}`} description="Stok langsung pindah dari Gudang QC setelah disimpan." />
          <QCForm methods={form} onSubmit={save} className="flex min-h-0 flex-1 flex-col gap-3">
            <div ref={body} className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto">
              {uncertain && <HandOverNotice create={create} />}
              {read !== null && !uncertain && (
                <MutationOutcomeNotice title="Data lot berubah. Periksa lagi jumlahnya." description={read === "loading" ? "Memuat data lot…" : read === "failed" ? "Data lot terbaru gagal dimuat." : undefined}
                  {...(read === "failed" && { actionLabel: "Muat Ulang", onAction: () => void reload() })} />
              )}
              <fieldset disabled={locked} className="flex min-w-0 flex-col gap-2">
                {fields.map((field, index) => {
                  const row = rows.find(({ slug }) => slug === field.lot_slug);
                  if (!row) return null;
                  return (
                    <div key={field.id} role="group" aria-label={row.lot_code} className="flex flex-col gap-2 rounded-md border border-border p-3 sm:flex-row sm:items-start sm:justify-between">
                      <div className="min-w-0 text-sm">
                        <p className="font-mono font-bold text-foreground">{row.lot_code}</p>
                        <p className="break-words text-foreground">{row.rm.name}</p>
                        {row.fg && <p className="break-words text-xs text-muted-foreground">Menjadi FG: {row.fg.name}</p>}
                        <p className="text-xs tabular-nums text-muted-foreground">Dapat diserahkan {qty(leftOf(row), row.rm.uom)}</p>
                      </div>
                      <div className="flex items-start gap-2 sm:w-56 sm:shrink-0">
                        <InputForm name={`lines.${index}.qty`} control={form.control} label="Jumlah diserahkan" inputMode="decimal" autoComplete="off" className="text-right max-sm:h-11 max-sm:text-base"
                          suffix={row.rm.uom && <span className="text-xs text-muted-foreground">{row.rm.uom}</span>} />
                        {fields.length > 1 && (
                          <Button type="button" variant="ghost" size="icon" className="mt-5 size-9 shrink-0 max-sm:size-11" aria-label={`Hapus ${row.lot_code}`} onClick={() => remove(index)}>
                            <X className="size-4" aria-hidden />
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </fieldset>
              <QCFormError message={form.formState.errors.root?.message} />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
              <p aria-live="polite" className="text-sm font-semibold tabular-nums text-foreground">{formatNumber(fields.length)} lot</p>
              <div className="flex flex-wrap gap-2 max-sm:[&>button]:h-11">
                <LotSaveActions saveLabel="Serahkan" busy={busy} waiting={read === "loading"} uncertain={uncertain} canResend={command.canResend} onResend={() => void resend()} onClose={guard.requestClose} />
              </div>
            </div>
          </QCForm>
        </DialogContent>
      </Dialog>
      <LeaveQuestion {...guard.discard} uncertain={locked} />
      <LeaveQuestion {...guard.leave} uncertain={locked} />
    </>
  );
}

type LeaveQuestionProps = { uncertain: boolean; open: boolean; onOpenChange: (open: boolean) => void; onConfirm: () => void };

/** The question before the dialog drops quantities (DS-O05), or leaves a save with an unknown result (DS-M07). */
function LeaveQuestion({ uncertain, ...question }: LeaveQuestionProps) {
  return uncertain
    ? <ConfirmDialog {...question} title="Tutup tanpa memastikan status?" description="Status penyerahan terakhir belum pasti. Periksa hasilnya di tab Riwayat." confirmLabel="Tutup" />
    : <ConfirmDialog {...question} title="Buang perubahan?" description="Jumlah yang belum disimpan akan hilang." confirmLabel="Buang" variant="destructive" />;
}
