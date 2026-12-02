import type { ResponseItemStockImportStatusDTO } from "@erp/shared/warehouse/item-stock/import/import.schema";
export const itemStockImportTemplateFileName = (type: "fg" | "rm"): string => `template-saldo-awal-${type}.csv`;
export const importProgressPercent = (processed: number, total: number): number => total === 0 ? 0 : Math.round(processed / total * 100);
export const importResultMessage = (status: ResponseItemStockImportStatusDTO): string => `Saldo awal selesai. ${status.posted} diposting, ${status.skipped} dilewati, ${status.failed} gagal.`;
