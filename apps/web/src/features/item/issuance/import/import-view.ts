import {
  ITEM_ISSUANCE_IMPORT_HEADERS,
  type ResponseItemIssuanceImportPreviewDTO,
  type ResponseItemIssuanceImportPreviewRowDTO,
  type ResponseItemIssuanceImportStatusDTO,
} from "@erp/shared/item/issuance/import/import.schema";

/** The "Hasil" text of a preview row (api.md → CSV and import format). */
export const ISSUANCE_IMPORT_RESULT_LABEL: Record<ResponseItemIssuanceImportPreviewRowDTO["result"], string> = {
  write: "Ditulis",
  unchanged: "Tanpa perubahan",
  locked: "Dilewati: terkunci",
  error: "Eror",
};

/** Single: `SKU,QTY`. Multi: `SKU` plus the codes of the active channels (ui.md → Unduh Template). Header row only. */
export function buildIssuanceImportTemplateCsv(channelCodes: readonly string[] | null): string {
  const columns = channelCodes === null
    ? [ITEM_ISSUANCE_IMPORT_HEADERS.sku, ITEM_ISSUANCE_IMPORT_HEADERS.qty]
    : [ITEM_ISSUANCE_IMPORT_HEADERS.sku, ...channelCodes];
  return `${columns.join(",")}\n`;
}

/** The first line of CSV text, without its line break. */
export const firstCsvLine = (text: string): string => text.split(/\r?\n/, 1)[0] ?? "";

/** The header cells of the first line: BOM and quotes removed, each trimmed. The server checks the real file again (BR8). */
export function importFileHeaders(text: string): string[] {
  return firstCsvLine(text.replace(/^﻿/, "")).split(",").map((cell) => cell.trim().replace(/^"(.*)"$/, "$1").trim());
}

/** Reads the first 8 KiB of the file as text, enough for the header row. */
export function readFileHead(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : "");
    reader.onerror = () => reject(reader.error);
    reader.readAsText(file.slice(0, 8192));
  });
}

/** Entries that execute can write: every entry that is not an error. Locked entries are skipped with a warning (AC15). */
export const importExecutableCount = (preview: Pick<ResponseItemIssuanceImportPreviewDTO, "total" | "invalid">): number =>
  preview.total - preview.invalid;

/** The share of processed entries in percent, rounded. An empty file shows 0. */
export function importProgressPercent(processed: number, total: number): number {
  if (total === 0) return 0;
  return Math.round((processed / total) * 100);
}

/** The completion sentence of ui.md → Import page. */
export const importResultMessage = (status: ResponseItemIssuanceImportStatusDTO): string =>
  `Import selesai. ${status.written} ditulis, ${status.skipped_locked} dilewati karena terkunci, ${status.unchanged} tanpa perubahan, ${status.failed} gagal.`;
