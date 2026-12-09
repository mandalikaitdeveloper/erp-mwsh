import type { ResponseRmNoteDTO } from "@erp/shared/forecast/rm/note.schema";

// Read-only "Catatan" cell of the Discontinue material view (BR21). The note belongs to the old RM
// until slice S9: the note endpoints take an item, so this cell has no edit and no history, and no call.
export function MaterialNoteText({ note }: { note: ResponseRmNoteDTO | null | undefined }) {
    if (!note) return <span className="text-xs text-muted-foreground">—</span>;
    return <span className="block max-w-64 whitespace-pre-wrap text-sm wrap-anywhere">{note.text}</span>;
}
