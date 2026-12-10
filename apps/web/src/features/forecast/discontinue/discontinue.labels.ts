import type {
    ResponseDiscontinueMaterialDTO,
    ResponseDiscontinueWorkOrderSaveDTO,
} from "@erp/shared/forecast/discontinue/discontinue.schema";
import type { DiscontinueTab } from "./discontinue-search.schema";

export const DISCONTINUE_TAB_LABELS: Record<DiscontinueTab, string> = {
    fg: "FG Discontinue",
    material: "Kebutuhan Material",
};

type SkipCode = ResponseDiscontinueWorkOrderSaveDTO["skipped"][number]["code"];
type WorkOrderStatus = NonNullable<ResponseDiscontinueMaterialDTO["work_order"]>["status"];

export const DISCONTINUE_SKIP_LABELS: Record<SkipCode, string> = {
    WORK_ORDER_APPROVED: "Work Order sudah disetujui",
    WORK_ORDER_HAS_PURCHASE_ALLOCATIONS: "Work Order sudah dialokasikan ke PO",
    RM_PERIOD_FINALIZED: "Periode RM sudah difinalisasi",
};

/** The goods in QC that count as stock in the Discontinue supply (BR8). Same term in the table, the loss dialog, and the print. */
export const DISCONTINUE_IN_QC_LABEL = "Di QC";

export const DISCONTINUE_WORK_ORDER_STATUS_LABELS: Record<WorkOrderStatus, string> = {
    DRAFT: "Draft",
    APPROVED: "Disetujui",
};
