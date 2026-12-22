import { useCallback, useEffect, useRef, useState } from "react";
import { useWatch, type UseFormReturn } from "react-hook-form";
import type { ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import type { StoredSj } from "../incoming-forms";
import type { ReceiveFormValues } from "./receive-item";

export type StoredSjField = keyof StoredSj;

const SJ_FIELDS: readonly StoredSjField[] = ["delivery_note_number", "delivery_note_date"];
export const SJ_CHANGED_MESSAGE = "Data Surat Jalan berubah di server. Periksa sebelum mengirim.";

const storedSj = (incoming: Pick<ResponseQCIncomingDTO, "delivery_note_number" | "delivery_note_date">): StoredSj =>
  ({ delivery_note_number: incoming.delivery_note_number ?? "", delivery_note_date: incoming.delivery_note_date ?? "" });

/**
 * The stored Surat Jalan data that Terima Fisik last followed, as for the destinations (D12, AB28). Purchasing can correct it
 * while the dialog is open; the read after a 409 STALE_VERSION then brings the correction. An untouched field takes the fresh
 * value. An edited field stays; when its stored value also changed, it is a conflict: the field shows its message and the server
 * value, and the send waits. "Pakai data server", or a field value equal to the server value, ends the conflict and its message.
 * A held attempt keeps its values and the data it followed (`baseline`, kept in its display): the check runs at its release.
 */
export function useStoredSjFollow(form: UseFormReturn<ReceiveFormValues>, incoming: ResponseQCIncomingDTO, { open, held, baseline }: {
  open: boolean; held: boolean; baseline: StoredSj | undefined;
}) {
  const followed = useRef(storedSj(incoming));
  const [conflicts, setConflicts] = useState<readonly StoredSjField[]>([]);
  const latest = useRef({ incoming, baseline });
  latest.current = { incoming, baseline };
  const server = storedSj(incoming);
  const shown = useWatch({ control: form.control, name: SJ_FIELDS });

  // Each open starts from the data of the held attempt, else from the stored data, before the check below; the reset of the
  // dialog puts the values.
  useEffect(() => {
    if (!open) return;
    followed.current = latest.current.baseline ?? storedSj(latest.current.incoming);
    setConflicts([]);
  }, [open]);

  useEffect(() => {
    if (!open || held) return;
    const raised: StoredSjField[] = [];
    for (const field of SJ_FIELDS) {
      const before = followed.current[field];
      const value = form.getValues(field);
      if (server[field] === before || value === server[field]) continue;
      if (value === before) {
        form.setValue(field, server[field]);
        form.clearErrors(field);
      } else {
        raised.push(field);
        form.setError(field, { type: "server", message: SJ_CHANGED_MESSAGE });
      }
    }
    followed.current = server;
    if (raised.length > 0) setConflicts((current) => [...current.filter((field) => !raised.includes(field)), ...raised]);
  }, [open, held, server.delivery_note_number, server.delivery_note_date, form]);

  const resolve = useCallback((field: StoredSjField) => {
    form.clearErrors(field);
    setConflicts((current) => current.filter((item) => item !== field));
  }, [form]);

  // A conflict ends when its field shows the server value, also while the field keeps the focus (DS-M06).
  const [shownNumber, shownDate] = shown;
  useEffect(() => {
    const solved = conflicts.filter((field) => form.getValues(field) === server[field]);
    for (const field of solved) resolve(field);
  }, [conflicts, shownNumber, shownDate, server.delivery_note_number, server.delivery_note_date, form, resolve]);

  const takeServer = useCallback((field: StoredSjField) => {
    form.setValue(field, storedSj(latest.current.incoming)[field]);
    resolve(field);
  }, [form, resolve]);

  return {
    waiting: conflicts.length > 0,
    /** The server value of each open conflict, for the field to show. */
    conflicts: Object.fromEntries(conflicts.map((field) => [field, server[field]])) as Partial<StoredSj>,
    takeServer,
    /** The stored data that the form follows now: a send keeps it in its display. */
    baseline: () => followed.current,
  };
}
