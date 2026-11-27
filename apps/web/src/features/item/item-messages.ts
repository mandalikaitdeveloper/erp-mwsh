// Messages shared by the item create and edit forms (FG Builder and RM side panel).
import { apiErrorCode } from "@/lib/api";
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
