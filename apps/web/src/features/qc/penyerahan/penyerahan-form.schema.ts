import { z } from "zod";
import {
  QCPenyerahanSubmitLineSchema,
  type RequestQCPenyerahanSubmitDTO,
  type ResponseQCPenyerahanDTO,
} from "@erp/shared/qc/penyerahan/penyerahan.schema";
import { formatQuantity } from "@/lib/utils";

// The submit form of a DRAFT (BR40). A row holds the line slug and the typed qty (null while the field is empty).
// The remaining GOOD of each line is read from the document, so a reload that changes it applies to the next submit.
export type PenyerahanFormValues = {
  lines: Array<{ line_slug: string; qty: number | null }>;
};

const EPSILON = 1e-9;
const hasTwoDecimals = (value: number): boolean => Math.abs(value * 100 - Math.round(value * 100)) < 1e-6;

// Same line shape as the wire (line_slug, qty), with the qty rules of ui.md: above 0, at most the remaining GOOD,
// 2 decimals. The server checks them again (BR39, BR15).
const lineSchema = (remaining: ReadonlyMap<string, number>) =>
  QCPenyerahanSubmitLineSchema.extend({
    qty: z.number("Qty wajib diisi").gt(0, "Qty harus lebih dari 0"),
  }).superRefine((line, ctx) => {
    if (!hasTwoDecimals(line.qty)) {
      ctx.addIssue({ code: "custom", path: ["qty"], message: "Maksimal 2 angka desimal" });
      return;
    }
    const max = remaining.get(line.line_slug);
    if (max !== undefined && line.qty > max + EPSILON) {
      ctx.addIssue({ code: "custom", path: ["qty"], message: `Qty maksimal sama dengan sisa GOOD (${formatQuantity(max)})` });
    }
  });

export const penyerahanFormSchema = (remaining: ReadonlyMap<string, number>) =>
  z.object({ lines: z.array(lineSchema(remaining)).min(1, "Minimal 1 baris") });

export const remainingGoodBySlug = (penyerahan: Pick<ResponseQCPenyerahanDTO, "lines">): ReadonlyMap<string, number> =>
  new Map(penyerahan.lines.map((line) => [line.slug, line.remaining_good_qty]));

// A DRAFT line starts at its remaining GOOD (AC49).
export const draftFormValues = (penyerahan: Pick<ResponseQCPenyerahanDTO, "lines">): PenyerahanFormValues => ({
  lines: penyerahan.lines.map((line) => ({ line_slug: line.slug, qty: line.remaining_good_qty })),
});

// The hook owns idempotency_key (useQCMutation); the converter returns the rest of the wire body (FF02).
export const toPenyerahanSubmitRequest = (
  values: z.output<ReturnType<typeof penyerahanFormSchema>>,
  expectedVersion: number,
): Omit<RequestQCPenyerahanSubmitDTO, "idempotency_key"> => ({
  expected_version: expectedVersion,
  lines: values.lines.map((line) => ({ line_slug: line.line_slug, qty: line.qty })),
});
