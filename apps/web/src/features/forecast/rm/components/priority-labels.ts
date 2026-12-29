import { RM_WORK_ORDER_PRIORITY } from "@erp/shared";

export type WorkOrderPriority = (typeof RM_WORK_ORDER_PRIORITY)[number];

/** The text of each WO Priority on screen (ui.md → Table columns and row actions). */
export const PRIORITY_LABELS: Record<WorkOrderPriority, string> = {
    PRIORITY: "Priority",
    NON_PRIORITY: "Non-Priority",
};

export const RM_PRIORITY_LABELS: Record<WorkOrderPriority, string> = {
    PRIORITY: "Prioritas",
    NON_PRIORITY: "Nonprioritas",
};

export const PRIORITY_OPTIONS: { label: string; value: WorkOrderPriority }[] = RM_WORK_ORDER_PRIORITY.map((value) => ({
    value,
    label: PRIORITY_LABELS[value],
}));

/** The reasons of a disabled Priority or WO action (ui.md → Table columns and row actions, DS-G05). */
export const PRIORITY_REASONS = {
    submitted: "Rekomendasi sudah diajukan",
    legacy: "Unit memakai alur lama",
    loading: "Status rekomendasi belum termuat",
    allocated: "WO sudah punya alokasi PO",
} as const;
