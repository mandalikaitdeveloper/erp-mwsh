// Messages shared by the item create and edit forms (FG Builder and RM side panel).
import { ApiClientError, apiErrorCode } from "@/lib/api";
import { classifyMutationOutcome } from "@/lib/mutation-outcome";

/** Shown on 409 STALE_VERSION: another user saved the item after this editor loaded it (BR5, AC20a). */
export const STALE_VERSION_MESSAGE = "Data sudah diubah pengguna lain. Muat ulang lalu coba lagi.";
/** Shown on a resend that answers 409 STALE_VERSION: the first send may have saved the user's own change (DS-M07). */
export const STALE_RESEND_MESSAGE = "Data sudah berubah. Muat Ulang untuk memeriksa data.";
/** Shown under the SKU field when the first send answers 409 SKU_TAKEN. */
export const SKU_TAKEN_MESSAGE = "SKU sudah dipakai item lain. Pakai SKU lain.";
/** Shown when a resend of a create answers 409 SKU_TAKEN: the first send may have saved the item (DS-M07). */
export const SKU_TAKEN_UNCERTAIN_MESSAGE = "SKU sudah dipakai. Item ini mungkin sudah tersimpan. Pilih Periksa Data untuk memastikan.";
/** Shown when a save fails and no field of the form can show the problem. */
export const FAILED_SAVE_MESSAGE = "Item belum tersimpan. Periksa isian lalu coba lagi.";
/** Shown when Muat Ulang cannot read the item again. */
export const RELOAD_FAILED_MESSAGE = "Data terbaru belum dimuat. Coba lagi.";
/** The question of a close or an in-app navigation with unsaved changes (DS-O05, BR11). */
export const DISCARD_TITLE = "Buang perubahan?";
export const DISCARD_CONFIRM_LABEL = "Buang";
export const DISCARD_CANCEL_LABEL = "Batal";
/** Shown in the FG size list when the typed text is not a whole number above 0 (BR9). */
export const SIZE_NOT_FOUND_MESSAGE = "Ukuran tidak ditemukan";

const upperFirst = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

/**
 * The text of the Kosongkan Sampah confirm (BR13, AC20). `noun` is the lowercase entity name ("produk", "bahan baku").
 * The filter clause shows only while a filter narrows Sampah (DS-B06).
 */
export function cleanTrashDescription(count: string, noun: string, hasFilters: boolean): string {
  const filterClause = hasFilters ? ", termasuk yang tidak tampil karena filter" : "";
  return `Kosongkan Sampah? ${count} ${noun} di Sampah dihapus permanen${filterClause}.`
    + ` ${upperFirst(noun)} yang punya data issuance tetap di Sampah. SKU-nya bisa dipakai lagi.`;
}

/**
 * The toast of a finished Clean Trash (AC20). `skipped` is optional on the wire (plan N4), so a missing value counts as 0.
 * The second sentence shows only when the server kept Trash items that have issuance.
 */
export function cleanTrashResultMessage(result: { count: number; skipped?: number }, noun: string): string {
  const deleted = `${result.count} ${noun} dihapus permanen`;
  const skipped = result.skipped ?? 0;
  return skipped > 0 ? `${deleted}. ${skipped} ${noun} tetap di Sampah karena punya data issuance.` : deleted;
}

/** Shown when Hapus Permanen answers 409 ITEM_HAS_ISSUANCE (BR13, AC19). */
export function itemHasIssuanceMessage(noun: string, sku: string): string {
  return `${upperFirst(noun)} ${sku} punya data issuance, jadi tidak bisa dihapus permanen.`;
}

/**
 * The SKUs of a refused Rencanakan Pembelian batch (409 ITEM_HAS_SUPPLIERS, BR10, AC19). The reply lists them in
 * `details.skus`. Undefined means the error is not this refusal.
 */
export function itemHasSuppliersSkus(error: unknown): string[] | undefined {
  if (!(error instanceof ApiClientError) || apiErrorCode(error) !== "ITEM_HAS_SUPPLIERS") return undefined;
  const body = error.body;
  if (typeof body !== "object" || body === null || !("details" in body)) return [];
  const details = body.details;
  if (typeof details !== "object" || details === null || !("skus" in details) || !Array.isArray(details.skus)) return [];
  return details.skus.filter((sku): sku is string => typeof sku === "string");
}

/** The warning of a save whose answer was lost (DS-M07, `docs/DESIGN.md`). */
export const UNCERTAIN_TITLE = "Status penyimpanan belum pasti";
export const UNCERTAIN_MESSAGE = "Server belum memberi jawaban yang dapat dibaca. Pilih Kirim Ulang untuk memastikan. Data tidak akan tersimpan dua kali.";
/** The question of a close while the save outcome is uncertain. */
export const UNCERTAIN_CLOSE_TITLE = "Tutup tanpa memastikan status?";
export const UNCERTAIN_CLOSE_DESCRIPTION = "Periksa daftar item sebelum menyimpan lagi agar tidak ganda.";

/** The save outcome that the form shows. `skuTaken` marks a resend that answered SKU_TAKEN. */
export type ItemSaveOutcome =
  | { status: "idle" }
  | { status: "uncertain"; skuTaken: boolean }
  | { status: "stale"; resend: boolean };

/** The stale-version text of a failed send. A resend gets the neutral text, because its first send may have saved. */
export function staleVersionMessage(resend: boolean): string {
  return resend ? STALE_RESEND_MESSAGE : STALE_VERSION_MESSAGE;
}

/** What a failed save means for the form. */
export type ItemSaveFailure = "stale" | "sku-taken" | "uncertain" | "other";

/** Reads a failed save. A lost answer, with no readable response, stays uncertain (DS-M07). */
export function itemSaveFailure(error: unknown): ItemSaveFailure {
  const code = apiErrorCode(error);
  if (code === "STALE_VERSION") return "stale";
  if (code === "SKU_TAKEN") return "sku-taken";
  if (classifyMutationOutcome(error) === "uncertain") return "uncertain";
  return "other";
}
