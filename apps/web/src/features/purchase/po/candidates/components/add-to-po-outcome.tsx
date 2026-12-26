import { Link } from "@tanstack/react-router";
import { useSetAtom } from "jotai";
import { Button } from "@/components/ui/button";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";
import { setNotificationAtom } from "@/shared/store";
import { formatPoNumberLabel } from "@/features/purchase/po/po-number-label";
import { poOutcomeDescription } from "@/features/purchase/po/po-command-outcome";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import type { AddToPoOutcome } from "../use.candidates";

export const ADD_UNCERTAIN_TITLE = "Status Tambah ke PO belum pasti";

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
    /** Why a resend is blocked now (R37), or null. A blocked resend keeps the attempt and shows the reason. */
    blockedReason: string | null;
    onAdded: (po: ResponsePurchaseOrderDTO) => void;
};

/** The DS-M07 notice of a lost "Tambah ke PO" answer, with "Periksa Data" and "Kirim Ulang". */
export function AddToPoNotice({ outcome, blockedReason, onAdded }: NoticeProps) {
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
            {outcome.canResend && blockedReason !== null && <p role="status" className="text-xs text-muted-foreground">{blockedReason}</p>}
            {outcome.canResend && blockedReason === null && (
                <div className="flex justify-end">
                    <Button type="button" size="sm" variant="success" disabled={outcome.isSaving} onClick={() => void resend()}>
                        {outcome.isSaving ? "Memproses..." : "Kirim Ulang"}
                    </Button>
                </div>
            )}
        </div>
    );
}
