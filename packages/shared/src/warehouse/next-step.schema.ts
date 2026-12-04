import { z } from "zod";

// `next_steps` of a transfer or an opname (docs/modules/warehouse/ux-flow/api.md → Shapes, C4–C7). The
// codes are the steps of flow.md → Next steps: T1–T9 for a transfer, S1–S4 for an opname.
// A list row holds only the steps with `can_act` true; the detail holds every open step.
export const WAREHOUSE_TRANSFER_NEXT_STEP_CODES = [
  "SUBMIT",
  "PREPARE",
  "REQUEST_SEND",
  "APPROVE_SEND",
  "SEND",
  "RECEIVE",
  "APPROVE_RECEIPT",
  "APPROVE_LOSS",
  "CONFIRM_RETURN",
] as const;

export const WAREHOUSE_OPNAME_NEXT_STEP_CODES = ["START", "COUNT", "POST", "DECIDE"] as const;

export const WAREHOUSE_NEXT_STEP_CODES = [
  ...WAREHOUSE_TRANSFER_NEXT_STEP_CODES,
  ...WAREHOUSE_OPNAME_NEXT_STEP_CODES,
] as const;
export const WarehouseNextStepCodeEnumSchema = z.enum(WAREHOUSE_NEXT_STEP_CODES, { error: "Kode langkah tidak valid" });
export type WarehouseNextStepCodeEnumDTO = z.infer<typeof WarehouseNextStepCodeEnumSchema>;

// Peran Gudang of the step (README A6).
export const WAREHOUSE_NEXT_STEP_PERAN = ["Staf Gudang", "Kepala Gudang", "PJ"] as const;
export const WarehouseNextStepPeranEnumSchema = z.enum(WAREHOUSE_NEXT_STEP_PERAN, { error: "Peran langkah tidak valid" });
export type WarehouseNextStepPeranEnumDTO = z.infer<typeof WarehouseNextStepPeranEnumSchema>;

// Why the actor cannot take the step: the first failing check, in this order. NOT_YET is an opname
// before its scheduled date. S7c2 (transfer api.md → Contract changes) adds WAREHOUSE_FROZEN (a frozen side Warehouse,
// BR57) and BOOKING_SHORTAGE (a held transfer, BR61) before ACTOR_RULE; the enum is shared with the opname steps.
export const WAREHOUSE_NEXT_STEP_REASONS = [
  "NO_PERMISSION",
  "OUT_OF_SCOPE",
  "WAREHOUSE_FROZEN",
  "BOOKING_SHORTAGE",
  "ACTOR_RULE",
  "NOT_YET",
] as const;
export const WarehouseNextStepReasonEnumSchema = z.enum(WAREHOUSE_NEXT_STEP_REASONS, { error: "Alasan langkah tidak valid" });
export type WarehouseNextStepReasonEnumDTO = z.infer<typeof WarehouseNextStepReasonEnumSchema>;

export const WarehouseNextStepSchema = z
  .object({
    code: WarehouseNextStepCodeEnumSchema,
    label: z.string().min(1, "Label langkah wajib diisi"),
    peran: WarehouseNextStepPeranEnumSchema,
    // The PJ name, only on an opname PJ step.
    pj_name: z.string().optional(),
    // The side Warehouse of the step.
    warehouse: z.object({ slug: z.string(), name: z.string() }),
    can_act: z.boolean(),
    // null when can_act is true.
    reason: WarehouseNextStepReasonEnumSchema.nullable(),
  })
  .refine((step) => step.can_act === (step.reason === null), {
    path: ["reason"],
    message: "Alasan wajib kosong saat bisa bertindak dan wajib diisi saat tidak bisa",
  });
export type WarehouseNextStepDTO = z.infer<typeof WarehouseNextStepSchema>;

export const WarehouseNextStepsSchema = z.array(WarehouseNextStepSchema);
export type WarehouseNextStepsDTO = z.infer<typeof WarehouseNextStepsSchema>;
