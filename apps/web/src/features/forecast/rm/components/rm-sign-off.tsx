import type { RmPlanningGroupDTO } from "@erp/shared/forecast/rm/rm-planning.schema";
import { SignOffSection } from "@/components/signature/sign-off-section";
import { usePermissions } from "@/features/auth/use.permissions";
import { formatSignOffPeriod } from "@/lib/utils/print-signature";
import { PERMISSIONS } from "@/shared/permissions";
import { useActionRmRevokeSignOff, useActionRmSignOff, useRmSignOff } from "../../sign-off/use.sign-off";

const GROUP_LABELS: Record<RmPlanningGroupDTO, string> = { FFO: "FFO", FP_IMPORT: "FP Import", FP_LOCAL: "FP Local", TESTER: "Kertas Tester" };

interface RmSignOffProps {
    group: RmPlanningGroupDTO;
    /** The read month of the screen. */
    month: number;
    year: number;
}

/** The signature panel of one RM Recommendation unit (group and read month). Master RM has none. */
export function RmSignOff({ group, month, year }: RmSignOffProps) {
    const unit = { group, month, year };
    const view = useRmSignOff(unit);
    const sign = useActionRmSignOff();
    const revoke = useActionRmRevokeSignOff();
    const canSign = usePermissions().has(PERMISSIONS.forecastRm.finalize);

    return (
        <SignOffSection
            view={view.data}
            isLoading={view.isLoading}
            isError={view.isError}
            isRefreshing={view.isFetching}
            onReload={() => void view.refetch()}
            canSign={canSign}
            unitLabel={`Rekomendasi ${GROUP_LABELS[group]} ${formatSignOffPeriod(month, year)}`}
            onSign={(fingerprint) => sign.mutateAsync({ ...unit, fingerprint })}
            signPending={sign.isPending}
            signError={sign.error}
            onResetSign={sign.reset}
            onRevoke={() => revoke.mutateAsync(unit)}
            revokePending={revoke.isPending}
        />
    );
}
