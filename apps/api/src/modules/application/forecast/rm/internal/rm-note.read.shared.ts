import { Prisma, type PrismaClient } from "@prisma/client";
import type { ResponseRmNoteDTO } from "@erp/shared/forecast/rm/note.schema";

// RM notes of one month for one set of RM (plan N3, D09). The RM list reader and the Discontinue material service call
// it once per read; it never runs per row. The ids go in as one array parameter (`= ANY`), so a 50,000-row report stays
// one bound value, as in rm-open-po.shared.ts. Rules: docs/modules/forecast/rm-notes/.
export type RmNoteReadDb = Pick<PrismaClient, "$queryRaw">;

type NoteRow = { owner_id: string; note: string; version: number; updated_by: string; updated_at: Date };

const toNotes = (rows: readonly NoteRow[]): Map<string, ResponseRmNoteDTO> => {
    const notes = new Map<string, ResponseRmNoteDTO>();
    for (const row of rows) {
        notes.set(row.owner_id, { text: row.note, version: row.version, updated_by: row.updated_by, updated_at: row.updated_at });
    }
    return notes;
};

/** Notes of old RM rows (`rm_id`). Discontinue keeps reading them until S9 (BR16, BR21); the item readers never call it. */
export async function readRmNotes(
    db: RmNoteReadDb,
    rmIds: readonly string[],
    month: number,
    year: number,
): Promise<Map<string, ResponseRmNoteDTO>> {
    if (rmIds.length === 0) return new Map();
    return toNotes(await db.$queryRaw<NoteRow[]>(Prisma.sql`
        SELECT rm_id AS owner_id, note, version, updated_by, updated_at
        FROM rm_planning_notes
        WHERE rm_id = ANY(${[...rmIds]}::text[]) AND month = ${month} AND year = ${year}
    `));
}

/** Notes of items (`item_id`, BR3, BR16) for the read month, in one statement for the page. */
export async function readItemNotes(
    db: RmNoteReadDb,
    itemIds: readonly string[],
    month: number,
    year: number,
): Promise<Map<string, ResponseRmNoteDTO>> {
    if (itemIds.length === 0) return new Map();
    return toNotes(await db.$queryRaw<NoteRow[]>(Prisma.sql`
        SELECT item_id AS owner_id, note, version, updated_by, updated_at
        FROM rm_planning_notes
        WHERE item_id = ANY(${[...itemIds]}::text[]) AND month = ${month} AND year = ${year}
    `));
}
