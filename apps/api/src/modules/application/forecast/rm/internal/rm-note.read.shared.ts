import type { PrismaClient } from "@prisma/client";
import type { ResponseRmNoteDTO } from "@erp/shared/forecast/rm/note.schema";

// RM notes of one month for one page of RM (plan N3, D09). The RM list reader and the Discontinue
// material service call it once per page; it never runs per row. Rules: docs/modules/forecast/rm-notes/.
export type RmNoteReadDb = Pick<PrismaClient, "rmPlanningNote">;

export async function readRmNotes(
    db: RmNoteReadDb,
    rmIds: readonly string[],
    month: number,
    year: number,
): Promise<Map<string, ResponseRmNoteDTO>> {
    const notes = new Map<string, ResponseRmNoteDTO>();
    if (rmIds.length === 0) return notes;
    const rows = await db.rmPlanningNote.findMany({
        where: { rm_id: { in: [...rmIds] }, month, year },
        select: { rm_id: true, note: true, version: true, updated_by: true, updated_at: true },
    });
    for (const row of rows) {
        notes.set(row.rm_id, { text: row.note, version: row.version, updated_by: row.updated_by, updated_at: row.updated_at });
    }
    return notes;
}
