import { ApiClientError, apiErrorCode } from "@/lib/api";

// Texts of the Catat page (ui.md → Catat page).

export const NO_CHANGE_MESSAGE = "Tidak ada perubahan";
export const DISCARD_TITLE = "Buang perubahan?";
export const DISCARD_DESCRIPTION = "Qty yang belum disimpan akan hilang.";
export const CLOSE_UNCERTAIN_TITLE = "Tutup tanpa memastikan status?";
export const CLOSE_UNCERTAIN_DESCRIPTION = "Periksa daftar issuance sebelum menyimpan lagi agar tidak ganda.";
export const LOCKED_MESSAGE = "Data issuance terkunci dan tidak bisa diubah. Muat ulang untuk melihat kunci terbaru.";
export const FAILED_SAVE_MESSAGE = "Issuance belum tersimpan. Periksa isian lalu coba lagi.";
export const LOAD_FAILED_MESSAGE = "Data issuance gagal dimuat";

/** The page message of a confirmed failure that no field can show (400, 404, 409). */
export function catatFailureMessage(error: unknown): string {
  if (apiErrorCode(error) === "ISSUANCE_LOCKED") return LOCKED_MESSAGE;
  return error instanceof ApiClientError && error.message ? error.message : FAILED_SAVE_MESSAGE;
}
