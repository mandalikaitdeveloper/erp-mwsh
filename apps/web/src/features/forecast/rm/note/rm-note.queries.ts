import { queryOptions } from "@tanstack/react-query";
import type { QueryRmNoteHistoryDTO } from "@erp/shared/forecast/rm/note.schema";
import * as rmNoteService from "./rm-note.service";

export const RM_NOTE_KEY = "forecast.rm.note";

export const rmNoteQueries = {
    history: (itemId: string, query: QueryRmNoteHistoryDTO) =>
        queryOptions({
            queryKey: [RM_NOTE_KEY, "history", itemId, query] as const,
            queryFn: () => rmNoteService.history(itemId, query),
            staleTime: 30_000,
        }),
};
