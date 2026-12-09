import { apiFetch } from "@/lib/api";
import {
    RequestRmNoteSaveSchema,
    type QueryRmNoteHistoryDTO,
    type RequestRmNoteSaveDTO,
    type ResponseRmNoteHistoryListDTO,
    type ResponseRmNoteSaveDTO,
} from "@erp/shared/forecast/rm/note.schema";

// Item note per month: docs/modules/forecast/rm-notes/api.md. The path names the item by `item_id` (BR19).
const BASE = "/forecast/rm/notes";

const notePath = (itemId: string) => `${BASE}/${encodeURIComponent(itemId)}`;

/** Creates, changes, or clears (empty text) the note of one item and month. 409 = changed by someone else. */
export const save = async (itemId: string, body: RequestRmNoteSaveDTO): Promise<ResponseRmNoteSaveDTO> =>
    apiFetch<ResponseRmNoteSaveDTO>(notePath(itemId), { method: "PUT", json: RequestRmNoteSaveSchema.parse(body) });

export const history = (itemId: string, query: QueryRmNoteHistoryDTO): Promise<ResponseRmNoteHistoryListDTO> =>
    apiFetch<ResponseRmNoteHistoryListDTO>(`${notePath(itemId)}/history`, { searchParams: query });
