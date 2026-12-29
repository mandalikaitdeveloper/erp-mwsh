import type { RmPlanningGroupDTO } from "@erp/shared/forecast/rm/rm-planning.schema";
import { SignOffSection } from "@/components/signature/sign-off-section";
import { useRmSignOff } from "../sign-off/use.sign-off";

interface RmSignOffProps {
    group: RmPlanningGroupDTO;
    /** The read month of the screen. */
    month: number;
    year: number;
}

/**
 * The read-only signature view of one RM Recommendation unit (group and read month), for a unit of the legacy flow (BR12, D15).
 * Master RM has none. A unit of the new flow renders the unit panel of `features/forecast/recommendation/components`.
 */
export function RmSignOff({ group, month, year }: RmSignOffProps) {
    const view = useRmSignOff({ group, month, year });

    return (
        <SignOffSection
            embedded
            view={view.data}
            isLoading={view.isLoading}
            isError={view.isError}
            onReload={() => view.refetch()}
        />
    );
}
