import { SignOffSection } from "@/components/signature/sign-off-section";
import { approverSignKeys } from "@/components/signature/unit-stage";
import { usePermissions } from "@/features/auth/use.permissions";
import { formatSignOffPeriod } from "@/lib/utils/print-signature";
import { PERMISSIONS } from "@/shared/permissions";
import { useActionProdevApproverRevokeSignOff, useActionProdevApproverSignOff, useActionProdevRevokeSignOff, useActionProdevSignOff, useProdevSignOff } from "@/features/prodev/sign-off/use.sign-off";

interface Props {
    id: string;
    /** The "Periode WO" month of the tab. */
    period: { month: number; year: number };
    /** A finished legacy unit shows the boxes only: no sign or revoke button (BR27, AC59). */
    legacyFinished?: boolean;
}

/**
 * The old signature panel of one Projection and "Periode WO" month, for a unit of the legacy flow (BR20). The sign key
 * is `prodev:manage` for every Projection status (ASSUMPTION A4), so it does not follow the edit rule of the tab.
 */
export function RecommendationSignOff({ id, period, legacyFinished = false }: Props) {
    const view = useProdevSignOff(id, period);
    const sign = useActionProdevSignOff(id);
    const revoke = useActionProdevRevokeSignOff(id);
    const approverSign = useActionProdevApproverSignOff(id);
    const approverRevoke = useActionProdevApproverRevokeSignOff(id);
    const { has, hasAny } = usePermissions();
    const canSign = has(PERMISSIONS.prodev.manage) && !legacyFinished;
    const canApprove = hasAny(approverSignKeys({ kind: "PRODEV" })) && !legacyFinished;

    return (
        <SignOffSection
            view={view.data}
            isLoading={view.isLoading}
            isError={view.isError}
            isRefreshing={view.isFetching}
            onReload={() => void view.refetch()}
            canSign={canSign}
            unitLabel={`Rekomendasi Prodev ${formatSignOffPeriod(period.month, period.year)}`}
            onSign={(fingerprint) => sign.mutateAsync({ ...period, fingerprint })}
            signPending={sign.isPending}
            signError={sign.error}
            onResetSign={sign.reset}
            onRevoke={() => revoke.mutateAsync(period)}
            revokePending={revoke.isPending}
            approver={{
                canApprove,
                onSign: (fingerprint) => approverSign.mutateAsync({ ...period, fingerprint }),
                signPending: approverSign.isPending,
                signError: approverSign.error,
                onResetSign: approverSign.reset,
                onRevoke: () => approverRevoke.mutateAsync(period),
                revokePending: approverRevoke.isPending,
            }}
        />
    );
}
