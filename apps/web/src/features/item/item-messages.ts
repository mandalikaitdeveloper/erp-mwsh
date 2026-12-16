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
    + ` ${upperFirst(noun)} yang punya data issuance atau riwayat stok tetap di Sampah.`
    + " Item yang punya resep atau dipakai di resep tetap di Sampah. SKU-nya bisa dipakai lagi.";
}

/** Shown when Hapus Permanen answers 409 ITEM_HAS_ISSUANCE (BR13, AC19). */
export function itemHasIssuanceMessage(noun: string, sku: string): string {
  return `${upperFirst(noun)} ${sku} punya data issuance, jadi tidak bisa dihapus permanen.`;
}

/** Shown when Hapus Permanen answers 409 ITEM_HAS_STOCK: the item has stock history (BR19, AC21). */
export function itemHasStockMessage(noun: string, sku: string): string {
  return `${upperFirst(noun)} ${sku} punya riwayat stok, jadi tidak bisa dihapus permanen.`;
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

/** A component of a refused Rencanakan Pembelian batch, with the recipes that use it (BR30). */
export interface ComponentUsedRow {
  sku: string;
  recipes: string[];
  total: number;
}

/** The text of the Hapus confirm when the recipe delete answers 409 STALE_VERSION (BR36, AC81). */
export const TRASH_RECIPE_STALE_MESSAGE = "Data produk atau resepnya sudah diubah orang lain. Muat ulang daftar, lalu coba lagi.";
/** The text of the Hapus confirm when the recipe delete answers 403 (BR36, AC79). */
export const TRASH_RECIPE_FORBIDDEN_MESSAGE = "Anda tidak punya izin menghapus resep. Hapus tanpa resep, atau minta izin ke admin.";

/** The `details` object of an API error reply, or undefined when the reply has none. */
function replyDetails(error: ApiClientError): object | undefined {
  const body = error.body;
  if (typeof body !== "object" || body === null || !("details" in body)) return undefined;
  return typeof body.details === "object" && body.details !== null ? body.details : undefined;
}

function stringList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

/** Lists at most three SKUs and counts the rest: "A, B, C, dan 2 lainnya" (BR26, BR30, AC42, AC56). */
function recipeSkuList(skus: readonly string[], total: number): string {
  const shown = skus.slice(0, 3);
  if (shown.length === 0) return "";
  const rest = total - shown.length;
  if (rest > 0) return `${shown.join(", ")}, dan ${rest} lainnya`;
  if (shown.length === 2) return shown.join(" dan ");
  const last = shown[shown.length - 1] ?? "";
  return shown.length === 1 ? last : `${shown.slice(0, -1).join(", ")}, dan ${last}`;
}

/** The text of a refused permanent delete of an FG item that has a recipe (BR26, AC41). */
export function itemHasRecipeMessage(sku: string): string {
  return `Produk ${sku} punya resep, jadi tidak bisa dihapus permanen. Pulihkan produk, hapus resepnya, lalu hapus lagi.`;
}

/** The text of a refused permanent delete of a component. `subject` is "Item" for FG and "Bahan baku" for RM (AC42). */
export function itemInRecipeMessage(subject: string, sku: string, recipes: readonly string[], recipesTotal: number): string {
  return `${subject} ${sku} dipakai di resep ${recipeSkuList(recipes, recipesTotal)}, jadi tidak bisa dihapus permanen.`;
}

/** The recipes that use a component, from the 409 ITEM_IN_RECIPE reply (BR26). Undefined means another error. */
export function itemInRecipeDetails(error: unknown): { recipes: string[]; total: number } | undefined {
  if (!(error instanceof ApiClientError) || apiErrorCode(error) !== "ITEM_IN_RECIPE") return undefined;
  const details = replyDetails(error);
  const recipes = details !== undefined && "recipes" in details ? stringList(details.recipes) : [];
  const total = details !== undefined && "recipes_total" in details && typeof details.recipes_total === "number"
    ? details.recipes_total
    : recipes.length;
  return { recipes, total };
}

/**
 * The text of a refused permanent delete (AC19, AC41, AC42). `noun` names the item in the issuance text; `subject`
 * starts the recipe text. Undefined means the reply is not a known refusal, so the caller shows its own text.
 */
export function permanentDeleteRefusalText(error: unknown, sku: string, noun: string, subject: string): string | undefined {
  const code = apiErrorCode(error);
  if (code === "ITEM_HAS_ISSUANCE") return itemHasIssuanceMessage(noun, sku);
  if (code === "ITEM_HAS_STOCK") return itemHasStockMessage(noun, sku);
  if (code === "ITEM_HAS_RECIPE") return itemHasRecipeMessage(sku);
  const inRecipe = itemInRecipeDetails(error);
  return inRecipe === undefined ? undefined : itemInRecipeMessage(subject, sku, inRecipe.recipes, inRecipe.total);
}

/**
 * The server reason of a refused Trash (409 ITEM_HAS_ACTIVE_OPNAME, ITEM_HAS_ACTIVE_TRANSFER, or ITEM_HAS_OPEN_PURCHASE, AC66). The reply names the open
 * opname, transfer, or purchase document, so no retry text follows. Undefined means another error: the caller shows its own text.
 */
export function trashActiveWorkText(error: unknown): string | undefined {
  const code = apiErrorCode(error);
  if (code !== "ITEM_HAS_ACTIVE_OPNAME" && code !== "ITEM_HAS_ACTIVE_TRANSFER" && code !== "ITEM_HAS_OPEN_PURCHASE") return undefined;
  return error instanceof ApiClientError ? error.message : undefined;
}

/**
 * The server text of a write refused because the item belongs to an OPEN Projection (409 "Item dikelola Prodev: <Projection>",
 * S9a BR14). The reply names the Projection, so no retry text follows. Undefined means another error.
 */
export function prodevManagedText(error: unknown): string | undefined {
  if (!(error instanceof ApiClientError) || error.status !== 409 || !error.message.startsWith("Item dikelola Prodev")) return undefined;
  return error.message;
}

/**
 * The server text of a refused item edit that drops a unit a recipe line uses (409 UNIT_IN_RECIPE_LINE, BR47). The reply names
 * the unit and the recipes, so no retry text follows. Undefined means another error: the caller shows its own text.
 */
export function unitInRecipeLineText(error: unknown): string | undefined {
  if (!(error instanceof ApiClientError) || error.status !== 409 || apiErrorCode(error) !== "UNIT_IN_RECIPE_LINE") return undefined;
  return error.message;
}

function usedInRow(entry: unknown): ComponentUsedRow | undefined {
  if (typeof entry !== "object" || entry === null || !("sku" in entry) || typeof entry.sku !== "string") return undefined;
  const recipes = "recipes" in entry ? stringList(entry.recipes) : [];
  const total = "recipes_total" in entry && typeof entry.recipes_total === "number" ? entry.recipes_total : recipes.length;
  return { sku: entry.sku, recipes, total };
}

/** The components of a refused Rencanakan Pembelian (409 COMPONENT_USED_IN_RECIPE, BR30). Undefined means another error. */
export function componentUsedRefusal(error: unknown): ComponentUsedRow[] | undefined {
  if (!(error instanceof ApiClientError) || apiErrorCode(error) !== "COMPONENT_USED_IN_RECIPE") return undefined;
  const details = replyDetails(error);
  const usedIn: unknown[] = details !== undefined && "used_in" in details && Array.isArray(details.used_in) ? details.used_in : [];
  return usedIn.flatMap((entry) => usedInRow(entry) ?? []);
}

/** The Alert text of a refused Rencanakan Pembelian by a recipe (BR30, AC56, AC58). */
export function componentUsedMessage(used: readonly ComponentUsedRow[]): string {
  const head = "Rencanakan Pembelian tidak bisa dimatikan.";
  const tail = "Keluarkan bahan itu dari resep dulu.";
  const [only] = used;
  if (used.length === 0 || only === undefined) return `${head} Bahan ini masih dipakai di resep. ${tail}`;
  if (used.length === 1) return `${head} ${only.sku} dipakai di resep ${recipeSkuList(only.recipes, only.total)}. ${tail}`;
  return `${head} ${recipeSkuList(used.map((row) => row.sku), used.length)} dipakai di resep. ${tail}`;
}

/** The Hapus confirm line of an FG item with a recipe. A user who may only read the recipe gets the reason (BR36, AC79). */
export function recipeNoteText(lineCount: number, canDeleteRecipe: boolean): string {
  const note = `Produk ini punya Resep (BOM) dengan ${lineCount} bahan.`;
  return canDeleteRecipe ? note : `${note} Resep tetap tersimpan karena Anda tidak punya izin menghapusnya.`;
}

/** The Alert text of a refused recipe delete from the Hapus confirm (BR36, AC79, AC81). Undefined means another error. */
export function trashRecipeRefusalText(error: unknown): string | undefined {
  if (apiErrorCode(error) === "STALE_VERSION") return TRASH_RECIPE_STALE_MESSAGE;
  if (error instanceof ApiClientError && error.status === 403) return TRASH_RECIPE_FORBIDDEN_MESSAGE;
  return undefined;
}

/** The Alert text of a recipe delete whose answer was lost: the Trash may have run (FS12). */
export const TRASH_RECIPE_UNCERTAIN_MESSAGE = "Status pemindahan belum pasti. Muat ulang daftar untuk memastikan status produk dan resepnya.";

/** The Alert text of a recipe delete from the Hapus confirm: a refusal, a lost answer, or undefined for other errors. */
export function trashRecipeOutcomeText(error: unknown): string | undefined {
  const refusal = trashRecipeRefusalText(error);
  if (refusal !== undefined) return refusal;
  return classifyMutationOutcome(error) === "uncertain" ? TRASH_RECIPE_UNCERTAIN_MESSAGE : undefined;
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
