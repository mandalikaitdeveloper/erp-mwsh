import type { ResponseRMDTO } from "@erp/shared/inventory/rm/rm.schema";

// IM5: Trash moves the item out of every menu. A dual-role item also sits in Daftar Produk, so the dialog asks
// about both menus (ui.md "Wording", mirrored from the FG list).
export const deleteDescription = ({ name, roles }: Pick<ResponseRMDTO, "name" | "roles">): string =>
    roles.includes("FG")
        ? "Barang ini juga ada di Daftar Produk. Pindahkan ke Sampah dari kedua menu?"
        : `Pindahkan bahan baku "${name}" ke Sampah? Data masih bisa dipulihkan dari Sampah.`;
