import { z } from "zod";
import { QC_PENYERAHAN_MAX_LINES, QCPenyerahanLineInputSchema, type QCPenyerahanLineInputDTO, type ResponseQCPenyerahanLotDTO } from "@erp/shared/qc/penyerahan/penyerahan.schema";
import { formatQuantity } from "@/lib/utils";
import { qty } from "../qc-format";
import { parseQCNumber, QC_NUMBER_MESSAGE } from "../incoming/qc-number";

type Row = ResponseQCPenyerahanLotDTO;
// The quantity is text while QC types it. The lot follows the shared line (FA02).
const HandOverLineSchema = QCPenyerahanLineInputSchema.pick({ lot_slug: true }).extend({ qty: z.string() });
const HandOverValuesSchema = z.object({ lines: z.array(HandOverLineSchema) });
export type HandOverLine = z.infer<typeof HandOverLineSchema>;
export type HandOverValues = z.infer<typeof HandOverValuesSchema>;

/** Dapat diserahkan (BR12). A lot that waits for its release has none (BR14). */
export const leftOf = (row: Row): number => (row.status === "RELEASE" ? row.available_qty : 0);
const toFG = (row: Row): boolean => row.destination_warehouse?.kind === "FG";

/** Each quantity starts with Dapat diserahkan (D2). */
export const startLines = (rows: readonly Row[]): HandOverLine[] => rows.map((row) => ({ lot_slug: row.slug, qty: formatQuantity(leftOf(row)) }));

/** The quantities after a fresh read: a typed one stays, and one that nobody changed follows the new Dapat diserahkan. */
export function followLots(lines: readonly HandOverLine[], before: readonly Row[], now: readonly Row[]): HandOverLine[] {
  const started = new Map(startLines(before).map((line) => [line.lot_slug, line.qty]));
  const fresh = new Map(startLines(now).map((line) => [line.lot_slug, line.qty]));
  return lines.map((line) => (line.qty === started.get(line.lot_slug) ? { ...line, qty: fresh.get(line.lot_slug) ?? line.qty } : line));
}

function lineProblem(text: string, row: Row | undefined): string | null {
  const left = row ? leftOf(row) : 0;
  if (!row || left === 0) return `Tidak ada sisa lot ${row?.lot_code ?? ""}. Keluarkan lot ini.`;
  if (text.trim() === "") return "Isi lebih dari 0.";
  const value = parseQCNumber(text, 2);
  if (value === null) return QC_NUMBER_MESSAGE;
  if (value <= 0) return "Isi lebih dari 0.";
  if (toFG(row) && !Number.isInteger(value)) return "Jumlah harus bilangan bulat";
  return value > left ? `Paling banyak ${qty(left, row.unit.name)}.` : null;
}

/** The check before the request (BR15, BR17). The server checks every line again under its locks (FA01). */
export const handOverFormSchema = (rows: readonly Row[]) =>
  HandOverValuesSchema.superRefine(({ lines }, ctx) => {
    lines.forEach((line, index) => {
      const message = lineProblem(line.qty, rows.find(({ slug }) => slug === line.lot_slug));
      if (message) ctx.addIssue({ code: "custom", path: ["lines", index, "qty"], message });
    });
  });

export function toHandOverItems({ lines }: HandOverValues, rows: readonly Row[]): QCPenyerahanLineInputDTO[] {
  const versions = new Map(rows.map((row) => [row.slug, row.version]));
  return lines.map(({ lot_slug, qty: text }) => ({ lot_slug, expected_lot_version: versions.get(lot_slug) ?? 0, qty: parseQCNumber(text, 2) ?? 0 }));
}

/** What "Serahkan" of the toolbar can do with the selected lots (AC13, AC15). `lots` is empty when no dialog can open. */
export function checkSelection(selected: readonly Row[]): { lots: Row[]; message: string | null } {
  const lots = selected.filter((row) => row.status === "RELEASE");
  const waiting = selected.length - lots.length;
  const stop = (message: string) => ({ lots: [], message });
  const homeless = lots.find((row) => row.destination_warehouse === null);
  if (homeless) return stop(`${homeless.lot_code} tidak punya gudang tujuan.`);
  if (new Set(lots.map((row) => row.destination_warehouse?.slug)).size > 1) return stop("Pilih lot dengan gudang tujuan yang sama.");
  if (lots.length > QC_PENYERAHAN_MAX_LINES) return stop(`Pilih paling banyak ${QC_PENYERAHAN_MAX_LINES} lot.`);
  return { lots, message: waiting > 0 ? `${waiting} lot yang menunggu keputusan rilis tidak ikut.` : null };
}
