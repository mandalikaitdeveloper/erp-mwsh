import { SignOffSection } from "@/components/signature/sign-off-section";
import { usePermissions } from "@/features/auth/use.permissions";
import { formatSignOffPeriod } from "@/lib/utils/print-signature";
import { PERMISSIONS } from "@/shared/permissions";
import { useActionProdevRevokeSignOff, useActionProdevSignOff, useProdevSignOff } from "../../sign-off/use.sign-off";

interface Props {
    id: string;
    /** The "Periode WO" month of the tab. */
    period: { month: number; year: number };
}

/**
 * The signature panel of one Projection and "Periode WO" month. The sign key is `prodev:manage` for every
 * Projection status (ASSUMPTION A4), so it does not follow the edit rule of the tab.
 */
export function RecommendationSignOff({ id, period }: Props) {
    const view = useProdevSignOff(id, period);
    const sign = useActionProdevSignOff(id);
    const revoke = useActionProdevRevokeSignOff(id);
    const canSign = usePermissions().has(PERMISSIONS.prodev.manage);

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
        />
    );
}
