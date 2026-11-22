// A file chosen in a QC dialog (Catat Kedatangan, Tambah Lampiran). The id is random per choice (N5):
// useQCMutation tells files apart by name, size, type, and date only, so the id makes a file chosen
// again a new payload.
export type QCFileSelection = { id: string; file: File };
export const selectQCFile = (file: File): QCFileSelection => ({ id: crypto.randomUUID(), file });
