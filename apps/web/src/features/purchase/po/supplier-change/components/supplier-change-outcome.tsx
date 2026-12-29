import type { ReactNode } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";
import { poOutcomeDescription } from "@/features/purchase/po/po-command-outcome";
import type { DraftActionAlert } from "@/features/purchase/po/draft-action/draft-action-errors";

export const SUPPLIER_CHANGE_UNCERTAIN_TITLE = "Status Ganti Supplier belum pasti";

interface SupplierChangeUncertainNoticeProps {
    reloadError: unknown;
    error: unknown;
    canResend: boolean;
    busy: boolean;
    onCheck: () => void;
    onResend: () => void;
}

/** The DS-M07 strip of a lost answer: "Periksa Data" reads the draft, "Kirim Ulang" sends the same key and body. */
export function SupplierChangeUncertainNotice({ reloadError, error, canResend, busy, onCheck, onResend }: SupplierChangeUncertainNoticeProps): ReactNode {
    return (
        <div className="flex flex-col gap-2">
            <MutationOutcomeNotice
                title={SUPPLIER_CHANGE_UNCERTAIN_TITLE}
                description={poOutcomeDescription(reloadError, error, "Supplier tidak akan diganti dua kali.")}
                actionLabel="Periksa Data"
                onAction={onCheck}
                disabled={busy}
            />
            {canResend && (
                <div className="flex justify-end">
                    <Button type="button" size="sm" variant="success" disabled={busy} onClick={onResend}>{busy ? "Memproses..." : "Kirim Ulang"}</Button>
                </div>
            )}
        </div>
    );
}

/** A refused request that is no field error and no blocker: 403, 409, or another message (ui.md → Messages). */
export function SupplierChangeAlert({ alert, onReload }: { alert: DraftActionAlert; onReload: () => void }) {
    if (alert.kind !== "message" || alert.text === null) return null;
    return (
        <Alert variant="destructive">
            <AlertDescription className="flex flex-wrap items-center gap-3">
                {alert.text}
                {alert.reload && <Button type="button" size="sm" variant="outline" onClick={onReload}>Muat Ulang</Button>}
            </AlertDescription>
        </Alert>
    );
}
