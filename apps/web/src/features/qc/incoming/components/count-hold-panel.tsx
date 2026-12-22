import { OctagonAlert } from "lucide-react";
import type { UseFormReturn } from "react-hook-form";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { TextareaForm } from "@/components/ui/form/text.area";
import type { CountFormValues } from "../incoming-count-form.schema";
import { baStateOf } from "../incoming-ba-state";
import { countResultText, type CountLot } from "../incoming-count-forms";
import { activeBaFiles, baCountHoldOf } from "../incoming-decision-forms";
import { renderCountPrint } from "../prints/count-report-print";
import type { LotPrint } from "../prints/lot-document";
import { useActionLotPrint } from "../use.lot-print";
import { HoldRecheckCard, ReleaseKeyNotice } from "./hold-recheck-card";
import { LotBaSection, type HoldDialog } from "./lot-ba-section";

type CountHoldPanelProps = {
  form: UseFormReturn<CountFormValues>;
  lot: CountLot;
  hold: NonNullable<CountLot["hold"]>;
  source: LotPrint;
  disabled: boolean;
  /** The save of the follow-up has an unknown result (DS-M07). */
  uncertain: boolean;
  /** The user holds the release key (final-decision BR36). */
  canRelease: boolean;
  onOpen: (dialog: HoldDialog) => void;
  onRecheck: () => void;
};

/** "Tindak Lanjut Hold" of Cek Kuantitas: the result of the HOLD, its BA, and the two ways on (final-decision BR34, BR35). */
export function CountHoldPanel({ form, lot, hold, source, disabled, uncertain, canRelease, onOpen, onRecheck }: CountHoldPanelProps) {
  const { print, isPending } = useActionLotPrint();
  return (
    <>
      <Alert variant="destructive" role="status" className="rounded-md border-destructive/25 bg-destructive/10">
        <OctagonAlert aria-hidden />
        <AlertTitle>Kuantitas lot ditahan.</AlertTitle>
        <AlertDescription><p>{countResultText(hold.expected_qty, hold.actual_qty, lot.unit)}{hold.note && ` · ${hold.note}`}</p></AlertDescription>
      </Alert>
      <LotBaSection hold={baCountHoldOf(source, hold)} state={baStateOf(source.lot, hold, true)} texts={hold.hold_action} category={source.incoming.po.category} files={activeBaFiles(hold)} uncertain={uncertain} onOpen={onOpen} printing={isPending}
        onPrint={() => void print(() => renderCountPrint({ ...source, count: hold }))} />
      <HoldRecheckCard checkNumber={lot.check_number} example="Pakai bila supplier sudah mengirim kekurangannya." disabled={disabled} onStart={onRecheck} />
      {!canRelease ? <ReleaseKeyNotice /> : <section aria-labelledby="hold-release" className="flex flex-col gap-3 rounded-md border border-border bg-muted/40 px-3 py-2.5">
        <div>
          <h3 id="hold-release" className="text-sm font-semibold text-foreground">Release tanpa cek lagi</h3>
          <p className="text-xs text-muted-foreground">Barang diterima sesuai hasil Hold: {countResultText(hold.expected_qty, hold.actual_qty, lot.unit)}.</p>
        </div>
        <TextareaForm name="release_reason" control={form.control} label="Alasan release" required maxLength={500}
          className="min-h-16 max-sm:text-base" error={form.formState.errors.release_reason} />
      </section>}
    </>
  );
}
