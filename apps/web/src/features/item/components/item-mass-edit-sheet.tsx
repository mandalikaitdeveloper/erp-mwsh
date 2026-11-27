import { useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm, useWatch } from "react-hook-form";
import { z } from "zod";
import { ITEM_BULK_STATUS_MAX_IDS, type ResponseItemDTO } from "@erp/shared/item/item.schema";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { Form } from "@/components/ui/form/main";
import { SelectForm } from "@/components/ui/form/select";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useSingleFlight } from "@/hooks/use-single-flight";
import { formatNumber } from "@/lib/utils";
import { ITEM_STATUS_OPTIONS } from "./item-labels";

/** The value that keeps every row as it is. It is the first option and the preselected value of mixed rows. */
const KEEP = "KEEP";
const STATUS_OPTIONS = [{ value: KEEP, label: "Pertahankan Nilai" }, ...ITEM_STATUS_OPTIONS];
const OTHERS_OPTIONS = [
  { value: KEEP, label: "Pertahankan Nilai" },
  { value: "ACTIVE", label: "Aktif" },
  { value: "INACTIVE", label: "Nonaktif" },
];

/** The select's field name. SelectForm uses it as the element id, so it must be unique on the list page. */
const FIELD = "massEditValue";
const MassEditFormSchema = z.object({ massEditValue: z.string() });

/** The one shared mass-edit target. `current` is the value every selected row shares, or "mixed". */
export type MassEditTarget =
  | { kind: "status"; ids: string[]; current: ResponseItemDTO["status"] | "mixed" }
  | { kind: "others"; ids: string[]; current: boolean | "mixed" };

/** One change the panel sends. A kept value sends nothing. */
export type MassEditChange =
  | { kind: "status"; ids: string[]; status: ResponseItemDTO["status"] }
  | { kind: "others"; ids: string[]; isOthers: boolean };

interface ItemMassEditSheetProps {
  /** The rows to change, or null when the panel is closed. */
  target: MassEditTarget | null;
  isPending: boolean;
  onClose: () => void;
  onApply: (change: MassEditChange) => Promise<unknown>;
}

/**
 * One side panel for Ubah Status and Ubah Others (DS-F04, DS-O02). Pertahankan Nilai comes first and is
 * preselected for mixed values; Simpan waits for a different value; a changed panel asks before it closes (DS-O05).
 */
export function ItemMassEditSheet({ target, isPending, onClose, onApply }: ItemMassEditSheetProps) {
  if (target === null) return null;
  return <MassEditPanel target={target} isPending={isPending} onClose={onClose} onApply={onApply} />;
}

/** The value all rows share, or "mixed" when the values differ or a selected row is not on screen. */
export function sharedItemValue<T>(
  ids: readonly string[],
  items: readonly ResponseItemDTO[],
  pick: (item: ResponseItemDTO) => T,
): T | "mixed" {
  const selected = items.filter((item) => ids.includes(item.id));
  if (ids.length === 0 || selected.length !== ids.length) return "mixed";
  const values = selected.map(pick);
  const [first] = values;
  return values.every((value) => value === first) ? first : "mixed";
}

function initialValueOf(target: MassEditTarget): string {
  if (target.kind === "status") return target.current === "mixed" ? KEEP : target.current;
  if (target.current === "mixed") return KEEP;
  return target.current ? "ACTIVE" : "INACTIVE";
}

function changeOf(target: MassEditTarget, chosen: string): MassEditChange | null {
  if (chosen === KEEP) return null;
  if (target.kind === "status") {
    const status = ITEM_STATUS_OPTIONS.find((option) => option.value === chosen)?.value;
    return status ? { kind: "status", ids: target.ids, status } : null;
  }
  if (chosen === "ACTIVE" || chosen === "INACTIVE") return { kind: "others", ids: target.ids, isOthers: chosen === "ACTIVE" };
  return null;
}

function MassEditPanel({ target, isPending, onClose, onApply }: Omit<ItemMassEditSheetProps, "target"> & { target: MassEditTarget }) {
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const initial = initialValueOf(target);
  const form = useForm<z.infer<typeof MassEditFormSchema>>({
    resolver: zodResolver(MassEditFormSchema),
    defaultValues: { massEditValue: initial },
  });
  const value = useWatch({ control: form.control, name: FIELD });
  const busy = isPending || form.formState.isSubmitting;
  const dirty = value !== initial;
  const overLimit = target.ids.length > ITEM_BULK_STATUS_MAX_IDS;
  const change = changeOf(target, value);
  const canSave = dirty && change !== null && !overLimit && !busy;

  const isStatus = target.kind === "status";
  const title = isStatus ? "Ubah Status" : "Ubah Others";
  const fieldLabel = isStatus ? "Status baru" : "Others";

  // F-1: a double click sends one change. The isPending prop updates too late to block a second click.
  const apply = useSingleFlight(async (chosen: string) => {
    const next = changeOf(target, chosen);
    if (!next || overLimit) return;
    try {
      await onApply(next);
      onClose();
    } catch {
      // The action hook shows the error; the panel stays open so the user can retry.
    }
  });

  function requestClose() {
    if (busy) return;
    if (dirty) {
      setConfirmDiscard(true);
      return;
    }
    onClose();
  }

  return (
    <>
      <Sheet open onOpenChange={(open) => { if (!open) requestClose(); }}>
        <SheetContent className="sm:max-w-md">
          <Form methods={form} onSubmit={form.handleSubmit(({ massEditValue: chosen }) => apply(chosen))} className="flex min-h-0 flex-1 flex-col">
            <SheetHeader>
              <SheetTitle>{title}</SheetTitle>
              <SheetDescription>{`Perubahan berlaku untuk ${formatNumber(target.ids.length)} item.`}</SheetDescription>
            </SheetHeader>

            <div className="flex flex-col gap-4 px-4">
              {overLimit && (
                <Alert variant="destructive" className="rounded-md">
                  <AlertDescription>
                    {`Maksimal ${formatNumber(ITEM_BULK_STATUS_MAX_IDS)} item per perubahan. Kurangi pilihan, lalu ubah lagi.`}
                  </AlertDescription>
                </Alert>
              )}
              <SelectForm
                name={FIELD}
                label={fieldLabel}
                options={isStatus ? STATUS_OPTIONS : OTHERS_OPTIONS}
                error={form.formState.errors.massEditValue}
                disabled={busy}
              />
            </div>

            <SheetFooter className="flex-row justify-end">
              <Button type="button" variant="outline" disabled={busy} onClick={requestClose}>Batal</Button>
              <Button type="submit" variant="success" disabled={!canSave}>
                {busy ? "Menyimpan..." : "Simpan"}
              </Button>
            </SheetFooter>
          </Form>
        </SheetContent>
      </Sheet>

      <ConfirmDialog
        open={confirmDiscard}
        onOpenChange={setConfirmDiscard}
        title="Buang perubahan?"
        description={`Perubahan pada ${fieldLabel} belum disimpan.`}
        confirmLabel="Buang"
        cancelLabel="Batal"
        variant="destructive"
        onConfirm={onClose}
      />
    </>
  );
}
