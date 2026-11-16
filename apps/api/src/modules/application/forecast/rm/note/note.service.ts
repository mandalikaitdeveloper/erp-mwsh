import type { Prisma } from "@prisma/client";
import prisma from "../../../../../config/prisma.js";
import { ConflictError } from "../../../../../lib/errors.js";
import { isPrismaUniqueError } from "../../../../../lib/prisma-errors.js";
import { itemNotFound } from "../../../inventory/shared/item-access.shared.js";
import { resolveItemId } from "../../../inventory/shared/item-resolve.shared.js";
import { lockRmItem } from "../internal/rm-item-lock.shared.js";
import { liveRmItemWhere } from "../internal/rm-forecast.types.shared.js";
import { GetPagination } from "../../../../../lib/utils/pagination.js";
import type {
    QueryRmNoteHistoryDTO,
    RequestRmNoteSaveDTO,
    ResponseRmNoteListHistoryDTO,
    ResponseRmNoteSaveDTO,
} from "./note.schema.js";

// RM note per month: docs/modules/forecast/rm-notes/ (BR1–BR9), save order in flow.md and plan N3.

const NOTE_SELECT = { id: true, note: true, version: true, updated_by: true, updated_at: true } satisfies Prisma.RmPlanningNoteSelect;
type NoteRow = Prisma.RmPlanningNoteGetPayload<{ select: typeof NOTE_SELECT }>;

const toResponse = (row: NoteRow) => ({ text: row.note, version: row.version, updated_by: row.updated_by, updated_at: row.updated_at });

/** `changed` is false for a BR6 no-op: nothing was written, so the controller writes no activity log. */
export type RmNoteSaveOutcome = { note: ResponseRmNoteSaveDTO; changed: boolean };

const changedByOther = () => new ConflictError("Catatan sudah diubah pengguna lain. Muat ulang data.");
const RM_NOT_FOUND = "RM tidak ditemukan";

/** A read: canonical slug, then the legacy RM slug (IM21); the item must be live with an active RM role. */
async function findRmId(rmSlug: string): Promise<string> {
    const id = await resolveItemId(prisma, rmSlug, "RM");
    const rm = id === null ? null : await prisma.item.findFirst({ where: { id, ...liveRmItemWhere() }, select: { id: true } });
    if (!rm) throw itemNotFound(RM_NOT_FOUND);
    return rm.id;
}

/**
 * Creates, changes, or clears the note of one RM and month (BR3–BR6). In one transaction: read the
 * current note, return it unchanged when the trimmed text is the same (BR6), refuse a stale
 * version (BR5), then write with a `version` guard and append one revision (BR4). A parallel
 * change gives 0 rows or P2002; both answer 409.
 */
export const save = async (rmSlug: string, body: RequestRmNoteSaveDTO, actorEmail: string): Promise<RmNoteSaveOutcome> => {
    const text = body.text.trim();
    const { month, year, version } = body;
    try {
        return await prisma.$transaction(async (tx) => {
            // N3: the item lock comes before the role is read; the note write follows under it.
            const { id: rmId } = await lockRmItem(tx, rmSlug, RM_NOT_FOUND);
            const current = await tx.rmPlanningNote.findUnique({
                where: { rm_id_month_year: { rm_id: rmId, month, year } },
                select: NOTE_SELECT,
            });
            if (!current && text === "") return { note: null, changed: false };
            if (current && current.note === text) return { note: toResponse(current), changed: false };
            if (version !== (current?.version ?? 0)) throw changedByOther();

            const revision = { rm_id: rmId, month, year, changed_by: actorEmail };
            if (!current) {
                const created = await tx.rmPlanningNote.create({
                    data: { rm_id: rmId, month, year, note: text, created_by: actorEmail, updated_by: actorEmail },
                    select: NOTE_SELECT,
                });
                await tx.rmPlanningNoteRevision.create({ data: { ...revision, note_before: null, note_after: text, version_after: 1 } });
                return { note: toResponse(created), changed: true };
            }
            if (text === "") {
                const removed = await tx.rmPlanningNote.deleteMany({ where: { id: current.id, version } });
                if (removed.count === 0) throw changedByOther();
                await tx.rmPlanningNoteRevision.create({ data: { ...revision, note_before: current.note, note_after: null, version_after: 0 } });
                return { note: null, changed: true };
            }
            const updated = await tx.rmPlanningNote.updateMany({
                where: { id: current.id, version },
                data: { note: text, version: { increment: 1 }, updated_by: actorEmail },
            });
            if (updated.count === 0) throw changedByOther();
            await tx.rmPlanningNoteRevision.create({ data: { ...revision, note_before: current.note, note_after: text, version_after: version + 1 } });
            return { note: toResponse(await tx.rmPlanningNote.findUniqueOrThrow({ where: { id: current.id }, select: NOTE_SELECT })), changed: true };
        });
    } catch (error) {
        if (isPrismaUniqueError(error)) throw changedByOther();
        throw error;
    }
};

/** Revisions of one RM, newest first; one period or all months (D10). */
export const history = async (rmSlug: string, query: QueryRmNoteHistoryDTO): Promise<ResponseRmNoteListHistoryDTO> => {
    const rmId = await findRmId(rmSlug);
    const page = query.page ?? 1;
    const { skip, take } = GetPagination(page, query.take ?? 20);
    const where: Prisma.RmPlanningNoteRevisionWhereInput = {
        rm_id: rmId,
        ...(query.month !== undefined && query.year !== undefined ? { month: query.month, year: query.year } : {}),
    };
    const [total, rows] = await Promise.all([
        prisma.rmPlanningNoteRevision.count({ where }),
        prisma.rmPlanningNoteRevision.findMany({
            where,
            orderBy: [{ changed_at: "desc" }, { seq: "desc" }],
            skip,
            take,
        }),
    ]);
    return {
        items: rows.map((row) => ({
            id: row.id,
            month: row.month,
            year: row.year,
            text_before: row.note_before,
            text_after: row.note_after,
            version_after: row.version_after,
            changed_by: row.changed_by,
            changed_at: row.changed_at,
        })),
        total,
        page,
        take,
        query,
    };
};
