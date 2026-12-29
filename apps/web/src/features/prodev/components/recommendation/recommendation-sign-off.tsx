import { SignOffSection } from "@/components/signature/sign-off-section";
import { useProdevSignOff } from "@/features/prodev/sign-off/use.sign-off";

interface Props {
    id: string;
    /** The "Periode WO" month of the tab. */
    period: { month: number; year: number };
}

/** The read-only signature view of one Projection and "Periode WO" month, for a unit of the legacy flow (BR12, D15). */
export function RecommendationSignOff({ id, period }: Props) {
    const view = useProdevSignOff(id, period);

    return (
        <SignOffSection
            view={view.data}
            isLoading={view.isLoading}
            isError={view.isError}
            onReload={() => void view.refetch()}
        />
    );
}
