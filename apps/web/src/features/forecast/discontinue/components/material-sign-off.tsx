import { SignOffSection } from "@/components/signature/sign-off-section";
import { useDiscontinueSignOff } from "../sign-off/use.sign-off";

interface Props {
    period: { month: number; year: number };
}

/** The read-only signature view of the Discontinue material list of one month, for a unit of the legacy flow (BR12, D15). */
export function MaterialSignOff({ period }: Props) {
    const view = useDiscontinueSignOff(period);

    return (
        <SignOffSection
            view={view.data}
            isLoading={view.isLoading}
            isError={view.isError}
            onReload={() => void view.refetch()}
        />
    );
}
