import type { ForecastModelDecisionReasonDTO } from "@erp/shared/enums";

export const MODEL_DECISION_REASON_LABELS: Record<ForecastModelDecisionReasonDTO, string> = {
    NEW: "RM baru, belum ada model periode lalu",
    THRESHOLD: "MAPE model lama di atas ambang",
    MARGIN: "Selisih MAPE melewati margin",
    KEPT: "Model lama dipertahankan",
    NO_MAPE: "MAPE tidak dapat dihitung",
    MARGIN_OFF: "Margin 0, model MAPE terendah",
    MANUAL: "Model dipilih manual",
};
