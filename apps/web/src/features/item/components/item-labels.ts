import { GENDER, ITEM_STATUS } from "@erp/shared/enums";
import { ITEM_VIEW, type ResponseItemDTO } from "@erp/shared/item/item.schema";

export type ItemListType = "fg" | "rm";
export type ItemView = (typeof ITEM_VIEW)[number];
export type ItemStatus = ResponseItemDTO["status"];
export type ItemGender = NonNullable<ResponseItemDTO["gender"]>;

export const ITEM_LIST_TITLE: Record<ItemListType, string> = {
  fg: "Finish Goods",
  rm: "Raw Material",
};

export const ITEM_STATUS_LABEL: Record<ItemStatus, string> = {
  ACTIVE: "Active",
  NEW_LAUNCHING: "New Launching",
  DISCONTINUE: "Discontinue",
};

export const ITEM_STATUS_OPTIONS: ReadonlyArray<{ value: ItemStatus; label: string }> = ITEM_STATUS.map((value) => ({
  value,
  label: ITEM_STATUS_LABEL[value],
}));

export const ITEM_GENDER_LABEL: Record<ItemGender, string> = {
  WOMEN: "Wanita",
  MEN: "Pria",
  UNISEX: "Unisex",
};

export const ITEM_GENDER_OPTIONS: ReadonlyArray<{ value: ItemGender; label: string }> = GENDER.map((value) => ({
  value,
  label: ITEM_GENDER_LABEL[value],
}));

export const ITEM_VIEW_TABS: ReadonlyArray<{ view: ItemView; label: string }> = [
  { view: "main", label: "Daftar Utama" },
  { view: "discontinue", label: "Discontinue" },
  { view: "trash", label: "Sampah" },
];

/** Sentence case for messages and empty states: the first letter in capitals (W02). */
export function sentenceCase(text: string) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export const ITEM_ENTITY_LABEL: Record<ItemListType, string> = {
  fg: "Produk",
  rm: "Bahan Baku",
};

/** The row action that opens the edit flow of one item (DS-G04). */
export const ITEM_EDIT_LABEL: Record<ItemListType, string> = {
  fg: "Ubah Produk",
  rm: "Ubah Bahan Baku",
};
