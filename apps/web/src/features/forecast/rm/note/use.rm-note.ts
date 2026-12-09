import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSetAtom } from "jotai";
import { errorAtom, notificationAtom } from "@/shared/store";
import type { ApiClientError } from "@/lib/api";
import type {
    QueryRmNoteHistoryDTO,
    RequestRmNoteSaveDTO,
    ResponseRmNoteSaveDTO,
} from "@erp/shared/forecast/rm/note.schema";
import { forecastRmKeys } from "../rm.queries";
import { DISCONTINUE_KEY } from "@/features/forecast/discontinue/discontinue.queries";
import * as rmNoteService from "./rm-note.service";
import { RM_NOTE_KEY, rmNoteQueries } from "./rm-note.queries";

const NOTIF_TITLE = "Catatan RM";

/* ─── READ HOOKS ───────────────────────────────────────────────────────────── */

/** Revisions of one item, paged; loads only while the history dialog is open. */
export function useRmNoteHistory(itemId: string, query: QueryRmNoteHistoryDTO, enabled: boolean) {
    return useQuery({ ...rmNoteQueries.history(itemId, query), enabled });
}

/* ─── WRITE HOOKS ──────────────────────────────────────────────────────────── */

/**
 * Saves the note of one RM and month. One note shows on Master RM, every Recommendation group, and
 * the Discontinue material view (BR1), so a save refreshes all of them and the note history. A 409
 * reloads them too and goes to the caller: the dialog keeps the user's text.
 */
export function useFormRmNote(itemId: string) {
    const qc = useQueryClient();
    const setNotif = useSetAtom(notificationAtom);
    const setError = useSetAtom(errorAtom);
    const reload = () => {
        void qc.invalidateQueries({ queryKey: [...forecastRmKeys.all, "list"] });
        void qc.invalidateQueries({ queryKey: [DISCONTINUE_KEY, "materials"] });
        void qc.invalidateQueries({ queryKey: [RM_NOTE_KEY, "history", itemId] });
    };
    return useMutation<ResponseRmNoteSaveDTO, ApiClientError, RequestRmNoteSaveDTO>({
        mutationKey: [RM_NOTE_KEY, "save", itemId],
        mutationFn: (body) => rmNoteService.save(itemId, body),
        onSuccess: (note) => {
            setNotif({ title: NOTIF_TITLE, message: note ? "Catatan disimpan" : "Catatan dihapus" });
            reload();
        },
        // BR5: another user changed the note. Reload the row; the dialog keeps the user's text.
        onError: (error) => {
            if (error.status !== 409) return;
            setError({ message: "Catatan sudah diubah pengguna lain. Data dimuat ulang." });
            reload();
        },
    });
}
