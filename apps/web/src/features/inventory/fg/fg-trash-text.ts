import type { ResponseFGDTO } from "./fg.schema";

// The paired RM moves to trash and back with its FG (plan N7). Name it in the confirm dialogs.
export const deleteDescription = ({ name, paired_rm }: ResponseFGDTO): string => {
    const base = `Pindahkan produk "${name}" ke trash? Data masih bisa dipulihkan dari menu Trash.`;
    if (!paired_rm || paired_rm.is_deleted) return base;
    const barcode = paired_rm.barcode === null ? "" : ` (${paired_rm.barcode})`;
    return `${base} RM pasangan "${paired_rm.name}"${barcode} juga dipindah ke trash.`;
};

export const restoreDescription = ({ name, paired_rm }: ResponseFGDTO): string => {
    const base = `Pulihkan produk "${name}" dari trash kembali ke daftar aktif?`;
    return paired_rm?.is_deleted ? `${base} RM pasangan "${paired_rm.name}" juga dipulihkan.` : base;
};
