import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSetAtom } from "jotai";
import { notificationAtom } from "@/shared/store";
import type { ApiClientError } from "@/lib/api";
import type {
    QueryRmNoteHistoryDTO,
    RequestRmNoteSaveDTO,
    ResponseRmNoteSaveDTO,
} from "@erp/shared/forecast/rm/note.schema";
import { forecastRmKeys } from "../rm/rm.queries";
import { DISCONTINUE_KEY } from "../discontinue/discontinue.queries";
import * as rmNoteService from "./rm-note.service";
import { RM_NOTE_KEY, rmNoteQueries } from "./rm-note.queries";

const NOTIF_TITLE = "Catatan RM";

/* ─── READ HOOKS ───────────────────────────────────────────────────────────── */

/** Revisions of one RM, paged; loads only while the history dialog is open. */
export function useRmNoteHistory(rmSlug: string, query: QueryRmNoteHistoryDTO, enabled: boolean) {
    return useQuery({ ...rmNoteQueries.history(rmSlug, query), enabled });
}

/* ─── WRITE HOOKS ──────────────────────────────────────────────────────────── */

/**
 * Saves the note of one RM and month. One note shows on Master RM, every Recommendation group, and
 * the Discontinue material view (BR1), so a save refreshes all of them and the note history. A 409
 * goes to the caller: the dialog keeps the user's text and reloads the row.
 */
export function useFormRmNote(rmSlug: string) {
    const qc = useQueryClient();
    const setNotif = useSetAtom(notificationAtom);
    return useMutation<ResponseRmNoteSaveDTO, ApiClientError, RequestRmNoteSaveDTO>({
        mutationKey: [RM_NOTE_KEY, "save", rmSlug],
        mutationFn: (body) => rmNoteService.save(rmSlug, body),
        onSuccess: (note) => {
            setNotif({ title: NOTIF_TITLE, message: note ? "Catatan disimpan" : "Catatan dihapus" });
            void qc.invalidateQueries({ queryKey: [...forecastRmKeys.all, "list"] });
            void qc.invalidateQueries({ queryKey: [DISCONTINUE_KEY, "materials"] });
            void qc.invalidateQueries({ queryKey: [RM_NOTE_KEY, "history", rmSlug] });
        },
    });
}
