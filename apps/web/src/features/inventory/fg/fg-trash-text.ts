import type { ResponseFGDTO } from "./fg.schema";

// The paired RM moves to trash and back with its FG (plan N7). Name it in the confirm dialogs.
// README TD1, TD2: with the option off the paired RM stays live and the pair is released.
export const deleteDescription = ({ name, paired_rm }: ResponseFGDTO, trashPairedRm = true): string => {
    const base = `Pindahkan produk "${name}" ke trash? Data masih bisa dipulihkan dari menu Trash.`;
    if (!paired_rm || paired_rm.is_deleted) return base;
    if (!trashPairedRm) return `${base} RM pasangan "${paired_rm.name}" tetap aktif dan dilepas dari produk ini.`;
    const barcode = paired_rm.barcode === null ? "" : ` (${paired_rm.barcode})`;
    return `${base} RM pasangan "${paired_rm.name}"${barcode} juga dipindah ke trash.`;
};

export const restoreDescription = ({ name, paired_rm }: ResponseFGDTO): string => {
    const base = `Pulihkan produk "${name}" dari trash kembali ke daftar aktif?`;
    return paired_rm?.is_deleted ? `${base} RM pasangan "${paired_rm.name}" juga dipulihkan.` : base;
};
