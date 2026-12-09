import type { ItemType, Prisma } from "@prisma/client";
import { EXCLUDED_FORECAST_SKUS } from "@erp/shared/forecast/rm/planning-constants";
import prisma from "../../../../../config/prisma.js";
import { ConflictError, NotFoundError } from "../../../../../lib/errors.js";
import { isPrismaUniqueError } from "../../../../../lib/prisma-errors.js";
import { GetPagination } from "../../../../../lib/utils/pagination.js";
import type {
    QueryRmNoteHistoryDTO,
    RequestRmNoteSaveDTO,
    ResponseRmNoteHistoryListDTO,
    ResponseRmNoteSaveDTO,
} from "./note.schema.js";

// RM note per month: docs/modules/forecast/rm-notes/ (BR1–BR9), save order in flow.md and plan N3.

const NOTE_SELECT = { id: true, note: true, version: true, updated_by: true, updated_at: true } satisfies Prisma.RmPlanningNoteSelect;
type NoteRow = Prisma.RmPlanningNoteGetPayload<{ select: typeof NOTE_SELECT }>;

const toResponse = (row: NoteRow) => ({ text: row.note, version: row.version, updated_by: row.updated_by, updated_at: row.updated_at });

/** `changed` is false for a BR6 no-op: nothing was written, so the controller writes no activity log. `sku` names the item in the log (S02). */
export type RmNoteSaveOutcome = { note: ResponseRmNoteSaveDTO; changed: boolean; sku: string };

const changedByOther = () => new ConflictError("Catatan sudah diubah pengguna lain. Muat ulang data.");
const itemNotFound = () => new NotFoundError("Item tidak ditemukan / tidak eligible forecast");

type NoteItem = { id: string; sku: string; type: ItemType };

/** BR1, BR16, AB2: a note belongs to a planned item. An unknown id, a trashed item, an FG item without the flag, and an excluded SKU answer 404. */
async function findNoteItem(itemId: string): Promise<NoteItem> {
    const item = await prisma.item.findFirst({
        where: {
            id: itemId,
            deleted_at: null,
            sku: { notIn: [...EXCLUDED_FORECAST_SKUS] },
            OR: [{ type: "RM" }, { type: "FG", plan_purchase: true }],
        },
        select: { id: true, sku: true, type: true },
    });
    if (!item) throw itemNotFound();
    return item;
}

/**
 * Creates, changes, or clears the note of one item and month (BR3–BR6). In one transaction: read the
 * current note, return it unchanged when the trimmed text is the same (BR6), refuse a stale
 * version (BR5), then write with a `version` guard and append one revision (BR4). A parallel
 * change gives 0 rows or P2002; both answer 409.
 */
export const save = async (itemId: string, body: RequestRmNoteSaveDTO, actorEmail: string): Promise<RmNoteSaveOutcome> => {
    const item = await findNoteItem(itemId);
    const text = body.text.trim();
    const { month, year, version } = body;
    try {
        return await prisma.$transaction(async (tx) => {
            const current = await tx.rmPlanningNote.findUnique({
                where: { item_id_month_year: { item_id: item.id, month, year } },
                select: NOTE_SELECT,
            });
            if (!current && text === "") return { note: null, changed: false, sku: item.sku };
            if (current && current.note === text) return { note: toResponse(current), changed: false, sku: item.sku };
            if (version !== (current?.version ?? 0)) throw changedByOther();

            const revision = { item_id: item.id, item_type: item.type, month, year, changed_by: actorEmail };
            if (!current) {
                const created = await tx.rmPlanningNote.create({
                    data: { item_id: item.id, item_type: item.type, month, year, note: text, created_by: actorEmail, updated_by: actorEmail },
                    select: NOTE_SELECT,
                });
                await tx.rmPlanningNoteRevision.create({ data: { ...revision, note_before: null, note_after: text, version_after: 1 } });
                return { note: toResponse(created), changed: true, sku: item.sku };
            }
            if (text === "") {
                const removed = await tx.rmPlanningNote.deleteMany({ where: { id: current.id, version } });
                if (removed.count === 0) throw changedByOther();
                await tx.rmPlanningNoteRevision.create({ data: { ...revision, note_before: current.note, note_after: null, version_after: 0 } });
                return { note: null, changed: true, sku: item.sku };
            }
            const updated = await tx.rmPlanningNote.updateMany({
                where: { id: current.id, version },
                data: { note: text, version: { increment: 1 }, updated_by: actorEmail },
            });
            if (updated.count === 0) throw changedByOther();
            await tx.rmPlanningNoteRevision.create({ data: { ...revision, note_before: current.note, note_after: text, version_after: version + 1 } });
            return { note: toResponse(await tx.rmPlanningNote.findUniqueOrThrow({ where: { id: current.id }, select: NOTE_SELECT })), changed: true, sku: item.sku };
        });
    } catch (error) {
        if (isPrismaUniqueError(error)) throw changedByOther();
        throw error;
    }
};

/** Revisions of one item, newest first; one period or all months (D10). */
export const history = async (itemId: string, query: QueryRmNoteHistoryDTO): Promise<ResponseRmNoteHistoryListDTO> => {
    const item = await findNoteItem(itemId);
    const page = query.page ?? 1;
    const { skip, take } = GetPagination(page, query.take ?? 20);
    const where: Prisma.RmPlanningNoteRevisionWhereInput = {
        item_id: item.id,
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
