import { useEffect, type ReactNode } from "react";
import { useFieldArray, useForm, useWatch, type Control } from "react-hook-form";
import { useSetAtom } from "jotai";
import { Trash2 } from "lucide-react";
import type { ResponseQCPenyerahanDTO, ResponseQCPenyerahanLineDTO } from "@erp/shared/qc/penyerahan/penyerahan.schema";
import { Button } from "@/components/ui/button";
import { InputForm } from "@/components/ui/form/input";
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ApiClientError } from "@/lib/api";
import { errorAtom } from "@/shared/store";
import { QCItemName, qcItemUnitText, qcLineUnit, qcQty, qcSku } from "@/features/qc/components/qc-item-display";
import { QCForm, QCFormError } from "@/features/qc/components/qc-ui";
import { applyQCIssues, showQCApiError, syncRows } from "@/features/qc/qc-form";
import { isPenyerahanQtyFieldError, penyerahanToastMessage } from "../penyerahan-errors";
import {
  draftFormValues,
  penyerahanFormSchema,
  remainingGoodBySlug,
  toPenyerahanSubmitRequest,
  type PenyerahanFormValues,
} from "../penyerahan-form.schema";
import { useActionSubmitPenyerahan } from "../use.penyerahan";

export const PENYERAHAN_HEAD = "border border-border bg-muted px-2 py-1.5 text-[9px] uppercase text-muted-foreground";
export const PENYERAHAN_CELL = "border border-border px-2 py-1.5 text-xs align-top";

type FormLine = PenyerahanFormValues["lines"][number];

// lines.<i>.qty is the only form field of a row; every other wire path goes to the form message.
const qtyPath = (path: string): `lines.${number}.qty` | null => (/^lines\.\d+\.qty$/.test(path) ? (path as `lines.${number}.qty`) : null);

const hasValidationDetails = (error: unknown): boolean =>
  error instanceof ApiClientError
  && (error.status === 400 || error.status === 422)
  && typeof error.body === "object" && error.body !== null && "details" in error.body && Array.isArray(error.body.details);

function QtyEquivalent({ control, index, line }: { control: Control<PenyerahanFormValues>; index: number; line: ResponseQCPenyerahanLineDTO }) {
  const value = useWatch({ control, name: `lines.${index}.qty` });
  const text = qcItemUnitText(line, value);
  return text ? <span className="block text-xs text-muted-foreground">{text}</span> : null;
}

// The editable DRAFT: one qty field per line, "Hapus baris", and the one-step "Ajukan" (BR40). `header` receives the
// "Ajukan" button, so the page header holds the one primary action and the button still submits this form.
export function PenyerahanLinesForm({ penyerahan, header }: {
  penyerahan: ResponseQCPenyerahanDTO;
  header: (action: ReactNode) => ReactNode;
}) {
  const submitDraft = useActionSubmitPenyerahan(penyerahan.slug);
  const notifyError = useSetAtom(errorAtom);
  const form = useForm<PenyerahanFormValues>({ defaultValues: draftFormValues(penyerahan) });
  const { fields, remove, replace } = useFieldArray({ control: form.control, name: "lines" });
  const { errors, isSubmitting } = form.formState;
  const lineBySlug = new Map(penyerahan.lines.map((line) => [line.slug, line]));

  // A 409 reload can change the lines. Keep each typed qty on its own line; a line that came back starts at its remaining GOOD.
  const documentKey = penyerahan.lines.map((line) => `${line.slug}:${line.remaining_good_qty}`).join(",");
  useEffect(() => {
    const rows = form.getValues("lines");
    const blank = (slug: string): FormLine => ({ line_slug: slug, qty: lineBySlug.get(slug)?.remaining_good_qty ?? null });
    const next = syncRows(rows, penyerahan.lines.map((line) => line.slug), (row) => row.line_slug, blank);
    if (next !== rows) replace([...next]);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- documentKey stands for the lines of the document
  }, [documentKey]);

  const submit = form.handleSubmit(async (values) => {
    const checked = penyerahanFormSchema(remainingGoodBySlug(penyerahan)).safeParse(values);
    if (!checked.success) {
      applyQCIssues(checked.error.issues, form.setError, qtyPath);
      return;
    }
    try {
      await submitDraft.mutateAsync(toPenyerahanSubmitRequest(checked.data, penyerahan.version));
    } catch (error) {
      if (hasValidationDetails(error)) showQCApiError(error, form.setError, qtyPath);
      else if (isPenyerahanQtyFieldError(error) && values.lines.length === 1) form.setError("lines.0.qty", { type: "server", message: penyerahanToastMessage(error) });
      else if (isPenyerahanQtyFieldError(error)) form.setError("root", { type: "server", message: penyerahanToastMessage(error) });
      else notifyError({ message: penyerahanToastMessage(error) });
    }
  });

  const action = (
    <Button type="submit" size="sm" disabled={isSubmitting}>
      {isSubmitting ? "Mengajukan..." : "Ajukan"}
    </Button>
  );

  return (
    <QCForm methods={form} onSubmit={submit} className="flex w-full flex-col gap-5">
      {header(action)}
      <QCFormError message={errors.root?.message} />
      <div className="overflow-x-auto rounded-md border border-border">
        <Table>
          <TableCaption className="sr-only">Baris Penyerahan</TableCaption>
          <TableHeader>
            <TableRow>
              {["SKU", "Nama", "Lot", "Sisa GOOD", "Qty", ""].map((label, index) => (
                <TableHead key={label || index} className={PENYERAHAN_HEAD}>{label}</TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {fields.map((field, index) => {
              const line = lineBySlug.get(field.line_slug);
              if (!line) return null;
              return (
                <TableRow key={field.id}>
                  <TableCell className={`${PENYERAHAN_CELL} font-mono font-bold`}>{qcSku(line)}</TableCell>
                  <TableCell className={PENYERAHAN_CELL}><QCItemName row={line} className="font-bold" /></TableCell>
                  <TableCell className={PENYERAHAN_CELL}>
                    <span className="block font-mono">{line.lot.lot_code}</span>
                    {line.lot.supplier_batch && <span className="block text-[10px] text-muted-foreground">{line.lot.supplier_batch}</span>}
                  </TableCell>
                  <TableCell className={`${PENYERAHAN_CELL} text-right font-mono tabular-nums`}>{qcQty(line, line.remaining_good_qty)}</TableCell>
                  <TableCell className={`${PENYERAHAN_CELL} min-w-40`}>
                    <InputForm
                      name={`lines.${index}.qty`}
                      control={form.control}
                      type="number"
                      step="0.01"
                      min="0"
                      blankNumberValue={null}
                      aria-label={`Qty baris ${index + 1}`}
                    />
                    <span className="block text-[10px] text-muted-foreground">{qcLineUnit(line)}</span>
                    <QtyEquivalent control={form.control} index={index} line={line} />
                  </TableCell>
                  <TableCell className={PENYERAHAN_CELL}>
                    <Button type="button" size="sm" variant="ghost" disabled={fields.length <= 1} onClick={() => remove(index)}>
                      <Trash2 className="mr-1.5 size-3.5" aria-hidden /> Hapus baris
                    </Button>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
    </QCForm>
  );
}
