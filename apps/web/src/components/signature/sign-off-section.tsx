import type { ResponseSignOffDTO } from "@erp/shared/forecast/sign-off/sign-off.schema";
import { SignaturePanel } from "./signature-panel";

export interface SignOffSectionProps {
    embedded?: boolean;
    view: ResponseSignOffDTO | undefined;
    isLoading: boolean;
    isError: boolean;
    onReload: () => void;
}

/** The read-only signature view of a finished legacy unit: the boxes only, no sign, revoke, or approver control (BR12, D15). */
export function SignOffSection({ embedded, view, isLoading, isError, onReload }: SignOffSectionProps) {
    return <SignaturePanel embedded={embedded} view={view} isLoading={isLoading} isError={isError} onRetry={onReload} />;
}
