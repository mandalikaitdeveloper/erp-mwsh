import { z } from "zod";
import type { QCPenyerahanStatusDTO, ResponseQCPenyerahanDTO } from "@erp/shared/qc/penyerahan/penyerahan.schema";
import { formatQuantity } from "@/lib/utils";
import { parseQCNumber, QC_NUMBER_MESSAGE } from "../incoming/qc-number";
import { qty } from "../qc-format";
import type { ReceivePayload } from "./use.penyerahan";

type Line = NonNullable<ResponseQCPenyerahanDTO["items"]>[number];

// The quantity is text while the warehouse types it (FA02).
const ReceiveValuesSchema = z.object({
  lines: z.array(z.object({ item_slug: z.string(), qty: z.string() })),
  reason: z.string().max(500, "Alasan maksimal 500 karakter"),
});
export type ReceiveValues = z.infer<typeof ReceiveValuesSchema>;

/** Each quantity starts with what QC sent. */
export const startReceive = (lines: readonly Line[]): ReceiveValues => ({
  lines: lines.map((line) => ({ item_slug: line.slug, qty: formatQuantity(line.qty) })),
  reason: "",
});

function lineProblem(text: string, line: Line, toFG: boolean): string | null {
  if (text.trim() === "") return "Isi 0 kalau barang tidak datang.";
  const value = parseQCNumber(text, 2);
  if (value === null || value < 0) return QC_NUMBER_MESSAGE;
  if (toFG && !Number.isInteger(value)) return "Jumlah harus bilangan bulat";
  return value > line.qty ? `Paling banyak ${qty(line.qty, line.unit.name)}.` : null;
}

/** What differs from the sent quantities. A line that is not a valid number yet does not count. */
export function receiveResult({ lines: entries }: Pick<ReceiveValues, "lines">, lines: readonly Line[]): { short: string | null; status: Extract<QCPenyerahanStatusDTO, "RECEIVED" | "REJECTED"> } {
  const values = lines.map((_line, index) => parseQCNumber(entries[index]?.qty ?? "", 2));
  const missing = new Map<string | null, number>();
  lines.forEach((line, index) => {
    const value = values[index] ?? line.qty;
    if (value < line.qty) missing.set(line.unit.name, (missing.get(line.unit.name) ?? 0) + line.qty - value);
  });
  return {
    short: missing.size > 0 ? [...missing].map(([uom, value]) => qty(Math.round(value * 100) / 100, uom)).join(" dan ") : null,
    status: values.length > 0 && values.every((value) => value === 0) ? "REJECTED" : "RECEIVED",
  };
}

/** The check before the request (final-decision BR38). The server checks every line again under its locks (FA01). */
export const receiveFormSchema = (document: ResponseQCPenyerahanDTO) => {
  const lines = document.items ?? [];
  return ReceiveValuesSchema.superRefine((values, ctx) => {
    lines.forEach((line, index) => {
      const message = lineProblem(values.lines[index]?.qty ?? "", line, document.destination_warehouse.kind === "FG");
      if (message) ctx.addIssue({ code: "custom", path: ["lines", index, "qty"], message });
    });
    if (receiveResult(values, lines).short && values.reason.trim() === "") ctx.addIssue({ code: "custom", path: ["reason"], message: "Alasan selisih wajib diisi" });
  });
};

export function toReceivePayload(values: ReceiveValues, document: ResponseQCPenyerahanDTO): ReceivePayload {
  const { short } = receiveResult(values, document.items ?? []);
  return {
    expected_version: document.version,
    items: values.lines.map((line) => ({ item_slug: line.item_slug, received_qty: parseQCNumber(line.qty, 2) ?? 0 })),
    // A reason typed before the quantities became equal again says nothing about this receipt.
    ...(short && { reason: values.reason.trim() }),
  };
}

/** The values of a sent attempt, so the dialog shows them again while its answer is unknown (DS-M07). */
export const sentReceive = (payload: ReceivePayload): ReceiveValues => ({
  lines: payload.items.map((item) => ({ item_slug: item.item_slug, qty: formatQuantity(item.received_qty) })),
  reason: payload.reason ?? "",
});
