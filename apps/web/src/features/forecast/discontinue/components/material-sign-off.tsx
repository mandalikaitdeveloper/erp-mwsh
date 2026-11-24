import { SignOffSection } from "@/components/signature/sign-off-section";
import { approverSignKeys } from "@/components/signature/unit-stage";
import { usePermissions } from "@/features/auth/use.permissions";
import { formatSignOffPeriod } from "@/lib/utils/print-signature";
import { PERMISSIONS } from "@/shared/permissions";
import {
    useActionDiscontinueApproverRevokeSignOff,
    useActionDiscontinueApproverSignOff,
    useActionDiscontinueRevokeSignOff,
    useActionDiscontinueSignOff,
    useDiscontinueSignOff,
} from "../sign-off/use.sign-off";

interface Props {
    period: { month: number; year: number };
}

/** The signature panel of the Discontinue material list of one month (ui.md → Discontinue). */
export function MaterialSignOff({ period }: Props) {
    const view = useDiscontinueSignOff(period);
    const sign = useActionDiscontinueSignOff();
    const revoke = useActionDiscontinueRevokeSignOff();
    const approverSign = useActionDiscontinueApproverSignOff();
    const approverRevoke = useActionDiscontinueApproverRevokeSignOff();
    const { has, hasAny } = usePermissions();
    const canSign = has(PERMISSIONS.forecastRm.finalize);
    const canApprove = hasAny(approverSignKeys({ kind: "DISCONTINUE" }));

    return (
        <SignOffSection
            view={view.data}
            isLoading={view.isLoading}
            isError={view.isError}
            isRefreshing={view.isFetching}
            onReload={() => void view.refetch()}
            canSign={canSign}
            unitLabel={`Rekomendasi Discontinue ${formatSignOffPeriod(period.month, period.year)}`}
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
