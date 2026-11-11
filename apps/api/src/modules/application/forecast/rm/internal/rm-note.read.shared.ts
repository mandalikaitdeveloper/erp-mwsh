import { Prisma, type PrismaClient } from "@prisma/client";
import type { ResponseRmNoteDTO } from "@erp/shared/forecast/rm/note.schema";

// RM notes of one month for one set of RM (plan N3, D09). The RM list reader and the Discontinue
// material service call it once per read; it never runs per row. The ids go in as one array
// parameter (`= ANY`), so a 50,000-row report stays one bound value, as in rm-open-po.shared.ts.
// Rules: docs/modules/forecast/rm-notes/.
export type RmNoteReadDb = Pick<PrismaClient, "$queryRaw">;

type NoteRow = { rm_id: string; note: string; version: number; updated_by: string; updated_at: Date };

export async function readRmNotes(
    db: RmNoteReadDb,
    rmIds: readonly string[],
    month: number,
    year: number,
): Promise<Map<string, ResponseRmNoteDTO>> {
    const notes = new Map<string, ResponseRmNoteDTO>();
    if (rmIds.length === 0) return notes;
    const rows = await db.$queryRaw<NoteRow[]>(Prisma.sql`
        SELECT rm_id, note, version, updated_by, updated_at
        FROM rm_planning_notes
        WHERE rm_id = ANY(${[...rmIds]}::text[]) AND month = ${month} AND year = ${year}
    `);
    for (const row of rows) {
        notes.set(row.rm_id, { text: row.note, version: row.version, updated_by: row.updated_by, updated_at: row.updated_at });
    }
    return notes;
}
