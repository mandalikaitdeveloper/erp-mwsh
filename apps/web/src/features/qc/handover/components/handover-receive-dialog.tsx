import { useEffect, useId, useState } from "react";
import { useForm } from "react-hook-form";
import { Warehouse } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { SelectForm } from "@/components/ui/form/select";
import { usePermissions } from "@/features/auth/use.permissions";
import { useDebounce } from "@/shared/hooks";
import { PERMISSIONS } from "@/shared/permissions";
import { RequestQCHandoverSchema, validateQCHandoverRequest, type ResponseQCHandoverDTO } from "@erp/shared/qc/handover/handover.schema";
import { useHandoverReceive, useQCSurrenderOptions } from "../use.handover";
import { handoverReceiptCheck } from "../handover-forms";
import { applyQCIssues, showQCApiError } from "@/features/qc/qc-form";
import { useQCDialogSession } from "@/features/qc/use.qc-dialog-session";
import { QCDialogHeader, QCForm, QCFormError, qty } from "@/features/qc/components/qc-ui";

// matches holds the receipt check that the officer confirmed (handoverReceiptCheck), or "" when not confirmed.
type Values = { surrendered_by_user_slug: string; matches: string };
const fieldPath = (path: string): "surrendered_by_user_slug" | null => (path === "surrendered_by_user_slug" ? path : null);

const ReceiveCheckSchema = RequestQCHandoverSchema
  .pick({ surrendered_by_user_slug: true, items: true })
  .required({ surrendered_by_user_slug: true })
  .superRefine(validateQCHandoverRequest);

// Physical receipt in the RM warehouse: one full transfer QC GOOD → RM GOOD (QC-18). A different physical
// quantity is not received here: QC revises the document and it goes through both approvals again (spec A5).
export function HandoverReceiveDialog({ open, onOpenChange, handover }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  handover: ResponseQCHandoverDTO;
}) {
  const matchesId = useId();
  const { has } = usePermissions();
  const receive = useHandoverReceive(handover.slug);
  const form = useForm<Values>({ defaultValues: { surrendered_by_user_slug: "", matches: "" } });
  const startRequest = useQCDialogSession(open);
  // The API searches the accounts; the list shows one page, so an officer after it is found by a search.
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebounce(search, 300);
  const surrender = useQCSurrenderOptions({
    enabled: open,
    canReadUsers: has(PERMISSIONS.user.read),
    search: debouncedSearch,
    selected: form.watch("surrendered_by_user_slug"),
    approvals: handover.approvals ?? [],
  });
  const { errors, isSubmitting } = form.formState;
  // A reload after a 409 can bring a new revision, destination, lot, or quantity. The confirmation of the
  // goods that the officer checked before then no longer applies, so the box shows as not ticked.
  const check = handoverReceiptCheck(handover);
  const confirmed = form.watch("matches") === check;

  useEffect(() => {
    if (!open) return;
    form.reset({ surrendered_by_user_slug: "", matches: "" });
    setSearch("");
  }, [open, form]);

  // README handover-to-fg: a handover of kind FG posts the paired FG stock 1:1.
  const toFg = handover.destination_kind === "FG";

  const submit = form.handleSubmit(async (values) => {
    if (values.matches !== check) {
      form.setError("matches", { type: "validate", message: "Konfirmasi jumlah dan identitas barang fisik sesuai dokumen" });
      return;
    }
    // The physical quantities equal the document; the API refuses any difference.
    const body = {
      surrendered_by_user_slug: values.surrendered_by_user_slug,
      items: (handover.items ?? []).map((item) => ({ lot_slug: item.lot.slug, expected_lot_version: item.lot.version, qty: item.qty })),
    };
    const checked = ReceiveCheckSchema.safeParse(body);
    if (!checked.success) {
      applyQCIssues(checked.error.issues, form.setError, fieldPath);
      return;
    }
    const isCurrent = startRequest();
    try {
      await receive.mutateAsync({ ...body, expected_version: handover.version, expected_revision: handover.revision });
      if (!isCurrent()) return;
      onOpenChange(false);
    } catch (error) {
      if (isCurrent()) showQCApiError(error, form.setError, fieldPath);
    }
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <QCDialogHeader
          icon={Warehouse}
          title={toFg ? "Terima di Gudang FG" : "Terima di Gudang RM"}
          description={toFg
            ? `${handover.handover_number} revisi ${handover.revision} ke ${handover.destination_warehouse.name}. Penerimaan memindahkan GOOD dari QC menjadi stok FG pasangannya 1:1, sekali.`
            : `${handover.handover_number} revisi ${handover.revision} ke ${handover.destination_warehouse.name}. Penerimaan memindahkan GOOD dari QC ke RM sekali.`}
        />
        <QCForm methods={form} onSubmit={submit} className="flex flex-col gap-3">
          <ul className="flex flex-col gap-1 rounded-md border border-border p-3 text-xs">
            {(handover.items ?? []).map((item) => (
              <li key={item.slug} className="flex justify-between gap-2">
                <span>{item.lot.rm.name} · <span className="font-mono">{item.lot.lot_code}</span>{item.lot.supplier_batch && <> · batch {item.lot.supplier_batch}</>}
                  {item.fg && <span className="block text-[10px] font-semibold text-info">→ FG {item.fg.code} · {item.fg.name}</span>}
                </span>
                <span className="font-mono font-bold tabular-nums">{qty(item.qty, item.lot.rm.uom)}</span>
              </li>
            ))}
          </ul>
          <SelectForm
            name="surrendered_by_user_slug"
            control={form.control}
            label="Petugas penyerah"
            options={surrender.options}
            placeholder="Pilih petugas penyerah"
            canSearching
            onSearchChange={setSearch}
            onValueChange={surrender.pick}
            isLoading={surrender.isLoading}
            error={errors.surrendered_by_user_slug}
            description={surrender.options.length === 0 ? "Tidak ada petugas yang dapat dipilih. Hubungi admin pengguna." : undefined}
          />
          <div className="flex flex-col gap-1">
            <div className="flex items-start gap-2">
              <Checkbox
                id={matchesId}
                checked={confirmed}
                onCheckedChange={(checked) => {
                  // matches is not a registered field, so handleSubmit never clears its error.
                  form.setValue("matches", checked === true ? check : "");
                  form.clearErrors("matches");
                }}
                aria-invalid={Boolean(errors.matches)}
              />
              <label htmlFor={matchesId} className="text-xs font-semibold text-foreground">
                Jumlah dan identitas barang fisik sesuai dokumen. Jika berbeda, jangan terima; minta QC merevisi dokumen.
              </label>
            </div>
            {errors.matches?.message && <p role="alert" className="text-xs text-destructive">{errors.matches.message}</p>}
          </div>
          <QCFormError message={errors.root?.message} />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => onOpenChange(false)}>
              Batal
            </Button>
            <Button type="submit" size="sm" variant="success" disabled={isSubmitting}>
              {isSubmitting ? "Memproses..." : "Konfirmasi Terima"}
            </Button>
          </div>
        </QCForm>
      </DialogContent>
    </Dialog>
  );
}
