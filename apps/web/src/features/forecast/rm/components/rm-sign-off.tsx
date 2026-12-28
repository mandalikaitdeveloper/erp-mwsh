import type { RmPlanningGroupDTO } from "@erp/shared/forecast/rm/rm-planning.schema";
import { SignOffSection } from "@/components/signature/sign-off-section";
import { approverSignKeys } from "@/components/signature/unit-stage";
import { usePermissions } from "@/features/auth/use.permissions";
import { formatSignOffPeriod } from "@/lib/utils/print-signature";
import { PERMISSIONS } from "@/shared/permissions";
import { useActionRmApproverRevokeSignOff, useActionRmApproverSignOff, useActionRmRevokeSignOff, useActionRmSignOff, useRmSignOff } from "../sign-off/use.sign-off";

const GROUP_LABELS: Record<RmPlanningGroupDTO, string> = { FFO: "FFO", FP_IMPORT: "FP Import", FP_LOCAL: "FP Local", TESTER: "Kertas Tester" };

interface RmSignOffProps {
    group: RmPlanningGroupDTO;
    /** The read month of the screen. */
    month: number;
    year: number;
    /** A finished legacy unit shows the boxes only: no sign or revoke button (BR27, AC59). */
    legacyFinished?: boolean;
}

/**
 * The old signature panel of one RM Recommendation unit (group and read month), for a unit of the legacy flow (BR20).
 * Master RM has none. A unit of the new flow renders the unit panel of `features/forecast/recommendation/components`.
 */
export function RmSignOff({ group, month, year, legacyFinished = false }: RmSignOffProps) {
    const unit = { group, month, year };
    const view = useRmSignOff(unit);
    const sign = useActionRmSignOff();
    const revoke = useActionRmRevokeSignOff();
    const approverSign = useActionRmApproverSignOff();
    const approverRevoke = useActionRmApproverRevokeSignOff();
    const { has, hasAny } = usePermissions();
    const canSign = has(PERMISSIONS.forecastRm.finalize) && !legacyFinished;
    const canApprove = hasAny(approverSignKeys({ kind: "RM_GROUP", key: group })) && !legacyFinished;

    return (
        <SignOffSection
            embedded
            view={view.data}
            isLoading={view.isLoading}
            isError={view.isError}
            isRefreshing={view.isFetching}
            onReload={() => view.refetch()}
            canSign={canSign}
            unitLabel={`Rekomendasi ${GROUP_LABELS[group]} ${formatSignOffPeriod(month, year)}`}
            onSign={(fingerprint) => sign.mutateAsync({ ...unit, fingerprint })}
            signPending={sign.isPending}
            signError={sign.error}
            onResetSign={sign.reset}
            onRevoke={() => revoke.mutateAsync(unit)}
            revokePending={revoke.isPending}
            approver={{
                canApprove,
                onSign: (fingerprint) => approverSign.mutateAsync({ ...unit, fingerprint }),
                signPending: approverSign.isPending,
                signError: approverSign.error,
                onResetSign: approverSign.reset,
                onRevoke: () => approverRevoke.mutateAsync(unit),
                revokePending: approverRevoke.isPending,
            }}
        />
    );
}
