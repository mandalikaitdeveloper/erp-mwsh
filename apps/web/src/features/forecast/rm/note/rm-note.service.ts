import { apiFetch } from "@/lib/api";
import {
    RequestRmNoteSaveSchema,
    type QueryRmNoteHistoryDTO,
    type RequestRmNoteSaveDTO,
    type ResponseRmNoteListHistoryDTO,
    type ResponseRmNoteSaveDTO,
} from "@erp/shared/forecast/rm/note.schema";

// RM note per month: docs/modules/forecast/rm-notes/api.md.
const BASE = "/forecast/rm/notes";

const notePath = (rmSlug: string) => `${BASE}/${encodeURIComponent(rmSlug)}`;

/** Creates, changes, or clears (empty text) the note of one RM and month. 409 = changed by someone else. */
export const save = async (rmSlug: string, body: RequestRmNoteSaveDTO): Promise<ResponseRmNoteSaveDTO> =>
    apiFetch<ResponseRmNoteSaveDTO>(notePath(rmSlug), { method: "PUT", json: RequestRmNoteSaveSchema.parse(body) });

export const history = (rmSlug: string, query: QueryRmNoteHistoryDTO): Promise<ResponseRmNoteListHistoryDTO> =>
    apiFetch<ResponseRmNoteListHistoryDTO>(`${notePath(rmSlug)}/history`, { searchParams: query });
