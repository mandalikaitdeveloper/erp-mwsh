import type { ConditionDocumentStatusDTO } from "@erp/shared/enums";

export const REJECT_STATUS_LABELS: Record<ConditionDocumentStatusDTO, string> = {
    POSTED: "Terposting",
    REVERSED: "Dibalik",
};
