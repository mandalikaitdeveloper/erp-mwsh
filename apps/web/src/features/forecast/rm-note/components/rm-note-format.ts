import type { ResponseRmNoteHistoryDTO } from "@erp/shared/forecast/rm/note.schema";

const NOTE_TIME = new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "short" });

export function formatNoteTime(value: Date | string): string {
    return NOTE_TIME.format(new Date(value));
}

/** Action label of one revision (ui.md): no before-text = created, no after-text = removed. */
export function revisionAction(item: Pick<ResponseRmNoteHistoryDTO, "text_before" | "text_after">): "Dibuat" | "Dihapus" | "Diubah" {
    if (item.text_before === null) return "Dibuat";
    if (item.text_after === null) return "Dihapus";
    return "Diubah";
}
