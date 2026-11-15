import type { ResponseFGDTO } from "./fg.schema";

// IM5: Trash moves the item out of every menu. A dual-role item also sits in Daftar RM, so the dialog asks
// about both menus (ui.md "Wording").
export const deleteDescription = ({ name, roles }: Pick<ResponseFGDTO, "name" | "roles">): string =>
    roles.includes("RM")
        ? "Barang ini juga ada di Daftar RM. Pindahkan ke Sampah dari kedua menu?"
        : `Pindahkan produk "${name}" ke Sampah? Data masih bisa dipulihkan dari Sampah.`;

export const restoreDescription = ({ name }: Pick<ResponseFGDTO, "name">): string =>
    `Pulihkan produk "${name}" dari Sampah kembali ke daftar aktif?`;
