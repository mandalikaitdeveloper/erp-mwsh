import { createContext, useContext, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { useSetAtom } from "jotai";
import { Button } from "@/components/ui/button";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";
import { setNotificationAtom } from "@/shared/store";
import { formatPoNumberLabel } from "@/features/purchase/po/po-number-label";
import { poOutcomeDescription } from "@/features/purchase/po/po-command-outcome";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { useActionAddRmCandidateToPo, useAddToPoAccess, type AddToPoOutcome } from "../use.candidates";

export const ADD_UNCERTAIN_TITLE = "Status Tambah ke PO belum pasti";
export const ADD_REFRESH_FAILED_TITLE = "Tersimpan, tetapi data gagal dimuat ulang";

const AddToPoContext = createContext<AddToPoOutcome | null>(null);

/**
 * The PO list page holds the one "Tambah ke PO" attempt (P1-R2-F1, P2-R2-F5). The sheet of a row, the card of a category, and the
 * tab come and go; the attempt, its key, and its body stay until an answer proves the result.
 */
export function AddToPoProvider({ children }: { children: ReactNode }) {
    const outcome = useActionAddRmCandidateToPo();
    return <AddToPoContext.Provider value={outcome}>{children}</AddToPoContext.Provider>;
}

/** The attempt of the page, or null when no page holds one (a sheet then holds its own). */
export const useAddToPoContext = (): AddToPoOutcome | null => useContext(AddToPoContext);

/** The toast of a committed add, with the link to the draft. The add needs the read key (R37), so the link opens for this user. */
export function useNotifyAdded(): (po: ResponsePurchaseOrderDTO) => void {
    const setNotification = useSetAtom(setNotificationAtom);
    return (po) => setNotification({
        title: "Bahan baku ditambahkan ke draf PO",
        message: (
            <Link to="/purchase/po/$slug" params={{ slug: po.slug }} className="underline">
                Lihat draft {formatPoNumberLabel(po)}
            </Link>
        ),
    });
}

type NoticeProps = {
    outcome: AddToPoOutcome;
    /** The access to send again. A blocked resend keeps the attempt and shows the reason (R37). */
    access: { allowed: boolean; reason: string | null };
    onAdded: (po: ResponsePurchaseOrderDTO) => void;
    /** Names the row of the attempt: the page notice is read away from the sheet of that row. */
    showRow?: boolean;
};

/** The DS-M07 notice of a lost "Tambah ke PO" answer, with "Periksa Data" and "Kirim Ulang". Used by the sheet and by the page. */
export function AddToPoNotice({ outcome, access, onAdded, showRow = false }: NoticeProps) {
    const resend = async () => {
        try {
            const result = await outcome.resend();
            if (result.sent) onAdded(result.response);
        } catch {
            // The outcome layer holds the result.
        }
    };
    return (
        <div className="flex flex-col gap-2">
            <MutationOutcomeNotice
                title={ADD_UNCERTAIN_TITLE}
                description={poOutcomeDescription(outcome.reloadError, outcome.error, "Qty tidak akan masuk ke PO dua kali.")}
                actionLabel="Periksa Data"
                onAction={() => void outcome.checkData()}
                disabled={outcome.isSaving}
            />
            {showRow && outcome.attempt !== null && <p className="text-xs text-muted-foreground">Baris: {outcome.attempt.payload.label}</p>}
            {outcome.canResend && !access.allowed && access.reason !== null && <p role="status" className="text-xs text-muted-foreground">{access.reason}</p>}
            {outcome.canResend && access.allowed && (
                <div className="flex justify-end">
                    <Button type="button" size="sm" variant="success" disabled={outcome.isSaving} onClick={() => void resend()}>
                        {outcome.isSaving ? "Memproses..." : "Kirim Ulang"}
                    </Button>
                </div>
            )}
        </div>
    );
}

/** The page-level strip: the unknown attempt (always reachable) and the failed reread after a saved add (P1-R2-F1, P1-R2-F6). */
export function AddToPoRecovery() {
    const outcome = useAddToPoContext();
    if (outcome === null) return null;
    return <AddToPoRecoveryBody outcome={outcome} />;
}

function AddToPoRecoveryBody({ outcome }: { outcome: AddToPoOutcome }) {
    const attempt = outcome.attempt;
    const access = useAddToPoAccess(attempt === null ? null : attempt.payload);
    const notifyAdded = useNotifyAdded();
    if (outcome.status === "refresh-failed") {
        return (
            <MutationOutcomeNotice
                title={ADD_REFRESH_FAILED_TITLE}
                actionLabel="Muat Ulang"
                onAction={() => void outcome.checkData()}
                disabled={outcome.isSaving}
            />
        );
    }
    const uncertain = attempt !== null && (outcome.status === "uncertain" || outcome.resending);
    if (!uncertain) return null;
    return <AddToPoNotice outcome={outcome} access={access} onAdded={notifyAdded} showRow />;
}
