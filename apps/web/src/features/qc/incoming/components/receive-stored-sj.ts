import { useCallback, useEffect, useRef, useState } from "react";
import type { UseFormReturn } from "react-hook-form";
import type { ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import type { ReceiveFormValues } from "./receive-item";

export type StoredSjField = "sj_number" | "sj_date";

const SJ_FIELDS: readonly StoredSjField[] = ["sj_number", "sj_date"];
export const SJ_CHANGED_MESSAGE = "Data Surat Jalan berubah di server. Periksa sebelum mengirim.";

const storedSj = (incoming: Pick<ResponseQCIncomingDTO, "sj_number" | "sj_date">): Record<StoredSjField, string> =>
  ({ sj_number: incoming.sj_number ?? "", sj_date: incoming.sj_date ?? "" });

/**
 * The stored Surat Jalan data that Terima Fisik last followed, as for the destinations (D12, AB28). Purchasing can correct it
 * while the dialog is open; the read after a 409 STALE_VERSION then brings the correction. An untouched field takes the fresh
 * value. An edited field stays; when its stored value also changed, it shows a message and the send waits until the
 * warehouse touches that field. A held attempt keeps its values: the check runs at its release.
 */
export function useStoredSjFollow(form: UseFormReturn<ReceiveFormValues>, incoming: ResponseQCIncomingDTO, { open, held }: { open: boolean; held: boolean }) {
  const followed = useRef(storedSj(incoming));
  const [conflicts, setConflicts] = useState<readonly StoredSjField[]>([]);
  const latest = useRef(incoming);
  latest.current = incoming;

  // Each open starts from the stored data, before the check below; the reset of the dialog puts the values.
  useEffect(() => {
    if (!open) return;
    followed.current = storedSj(latest.current);
    setConflicts([]);
  }, [open]);

  useEffect(() => {
    if (!open || held) return;
    const stored = storedSj(incoming);
    const raised: StoredSjField[] = [];
    for (const field of SJ_FIELDS) {
      const before = followed.current[field];
      const shown = form.getValues(field);
      if (stored[field] === before || shown === stored[field]) continue;
      if (shown === before) {
        form.setValue(field, stored[field]);
        form.clearErrors(field);
      } else {
        raised.push(field);
        form.setError(field, { type: "server", message: SJ_CHANGED_MESSAGE });
      }
    }
    followed.current = stored;
    if (raised.length > 0) setConflicts((current) => [...current.filter((field) => !raised.includes(field)), ...raised]);
  }, [open, held, incoming.sj_number, incoming.sj_date, form]);

  const touch = useCallback((field: StoredSjField) => setConflicts((current) => current.filter((item) => item !== field)), []);
  return { waiting: conflicts.length > 0, touch };
}
