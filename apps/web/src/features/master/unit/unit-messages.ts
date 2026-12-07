// Messages of the unit form side panel (BR8, BR9, DS-M07). Wording matches `features/item/item-messages.ts`.

/** Shown when a send answers 409 UNIT_NAME_TAKEN and the reply has no field detail. */
export const UNIT_NAME_TAKEN_MESSAGE = "Nama unit sudah ada";
/** Shown when a resend answers 409 UNIT_NAME_TAKEN: the first send may have saved the unit (BR9). */
export const UNIT_NAME_TAKEN_UNCERTAIN_MESSAGE = "Nama unit sudah ada. Unit ini mungkin sudah tersimpan. Pilih Periksa Data untuk memastikan.";
/** The warning of a save whose answer was lost (DS-M07, `docs/DESIGN.md`). */
export const UNCERTAIN_TITLE = "Status penyimpanan belum pasti";
export const UNCERTAIN_MESSAGE = "Server belum memberi jawaban yang dapat dibaca. Pilih Kirim Ulang untuk memastikan. Data tidak akan tersimpan dua kali.";
/** The question of a close while the save outcome is uncertain. */
export const UNCERTAIN_CLOSE_TITLE = "Tutup tanpa memastikan status?";
export const UNCERTAIN_CLOSE_DESCRIPTION = "Periksa daftar unit sebelum menyimpan lagi agar tidak ganda.";
/** The question of a close with a changed name (DS-O05). */
export const DISCARD_TITLE = "Buang perubahan?";
export const DISCARD_DESCRIPTION = "Nama unit yang belum disimpan akan hilang.";
/** Shown when a save fails and no field of the form can show the problem. */
export const FAILED_SAVE_MESSAGE = "Unit belum tersimpan. Coba lagi.";
