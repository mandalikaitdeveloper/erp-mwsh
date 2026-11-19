import { useCallback } from "react";
import { Link } from "@tanstack/react-router";
import { useSetAtom } from "jotai";
import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS } from "@/shared/permissions";
import { setNotificationAtom } from "@/shared/store";
import type { ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";

type SavedArrival = Pick<ResponseQCIncomingDTO, "slug" | "incoming_number" | "sj_number">;

/**
 * The success notice after Catat Kedatangan. A reader of QC Incoming gets a link to the saved arrival, so it is easy to find
 * again; the PO coverage refreshes through the arrival mutation itself.
 */
export function useArrivalSavedNotice() {
    const setNotification = useSetAtom(setNotificationAtom);
    const { has } = usePermissions();
    const canRead = has(PERMISSIONS.qc.incomingRead);
    return useCallback((arrival: SavedArrival) => {
        const summary = `${arrival.incoming_number} (SJ ${arrival.sj_number})`;
        setNotification({
            title: "Kedatangan dicatat",
            message: canRead
                ? <Link to="/qc/incoming/$slug" params={{ slug: arrival.slug }} className="underline">Lihat kedatangan {summary}</Link>
                : `Kedatangan ${summary} tersimpan`,
        });
    }, [canRead, setNotification]);
}
