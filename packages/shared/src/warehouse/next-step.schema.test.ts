import { describe, expect, test } from "bun:test";
import {
  WAREHOUSE_NEXT_STEP_CODES,
  WAREHOUSE_NEXT_STEP_REASONS,
  WAREHOUSE_NEXT_STEP_ROLES,
  WAREHOUSE_OPNAME_NEXT_STEP_CODES,
  WAREHOUSE_TRANSFER_NEXT_STEP_CODES,
  WarehouseNextStepSchema,
} from "./next-step.schema.js";

// docs/modules/warehouse/ux-flow/api.md → Shapes `next_steps` (C4–C7) and flow.md → Next steps (T1–T9, S1–S4).
const ok = (schema: { safeParse: (value: unknown) => { success: boolean } }, value: unknown): boolean =>
  schema.safeParse(value).success;

const step = {
  code: "APPROVE_SEND",
  label: "Setujui kirim",
  role: "head",
  warehouse: { slug: "gfg-sby", name: "Pusat SBY" },
  can_act: true,
  reason: null,
};

describe("step codes (flow.md)", () => {
  test("the transfer codes are T1 to T9 in order", () => {
    expect([...WAREHOUSE_TRANSFER_NEXT_STEP_CODES]).toEqual([
      "SUBMIT", "PREPARE", "REQUEST_SEND", "APPROVE_SEND", "SEND", "RECEIVE", "APPROVE_RECEIPT", "APPROVE_LOSS", "CONFIRM_RETURN",
    ]);
  });

  test("the opname codes are S1 to S4 in order", () => {
    expect([...WAREHOUSE_OPNAME_NEXT_STEP_CODES]).toEqual(["START", "COUNT", "POST", "DECIDE"]);
  });

  test("the step code enum is the transfer codes then the opname codes", () => {
    expect([...WAREHOUSE_NEXT_STEP_CODES]).toEqual([
      ...WAREHOUSE_TRANSFER_NEXT_STEP_CODES,
      ...WAREHOUSE_OPNAME_NEXT_STEP_CODES,
    ]);
  });

  test("role and reason values follow api.md", () => {
    expect([...WAREHOUSE_NEXT_STEP_ROLES]).toEqual(["staff", "head", "pic"]);
    // S7c2 adds WAREHOUSE_FROZEN and BOOKING_SHORTAGE before ACTOR_RULE (transfer api.md → Contract changes).
    expect([...WAREHOUSE_NEXT_STEP_REASONS]).toEqual([
      "NO_PERMISSION", "OUT_OF_SCOPE", "WAREHOUSE_FROZEN", "BOOKING_SHORTAGE", "ACTOR_RULE", "NOT_YET",
    ]);
  });

  test("the S7c2 reasons are additive: a blocked step with each parses, and an unknown reason does not", () => {
    for (const reason of ["WAREHOUSE_FROZEN", "BOOKING_SHORTAGE"]) {
      expect(ok(WarehouseNextStepSchema, { ...step, can_act: false, reason })).toBe(true);
    }
    expect(ok(WarehouseNextStepSchema, { ...step, can_act: false, reason: "HELD" })).toBe(false);
    expect(ok(WarehouseNextStepSchema, { ...step, can_act: true, reason: "WAREHOUSE_FROZEN" })).toBe(false);
  });
});

describe("WarehouseNextStepSchema", () => {
  test("accepts a step the actor can take", () => {
    expect(ok(WarehouseNextStepSchema, step)).toBe(true);
  });

  test("accepts every step code", () => {
    for (const code of WAREHOUSE_NEXT_STEP_CODES) expect(ok(WarehouseNextStepSchema, { ...step, code })).toBe(true);
  });

  test("accepts a step the actor cannot take, with each reason", () => {
    for (const reason of WAREHOUSE_NEXT_STEP_REASONS) {
      expect(ok(WarehouseNextStepSchema, { ...step, can_act: false, reason })).toBe(true);
    }
  });

  test("an opname PIC step carries the PIC name; pic_name stays optional (AC67)", () => {
    const picStep = { ...step, code: "START", label: "Mulai hitung", role: "pic", pic_name: "Ani", can_act: false, reason: "NOT_YET" };
    expect(WarehouseNextStepSchema.parse(picStep).pic_name).toBe("Ani");
    expect(WarehouseNextStepSchema.parse(step).pic_name).toBeUndefined();
  });

  test("accepts each role: staff, head, pic", () => {
    for (const role of ["staff", "head", "pic"]) expect(ok(WarehouseNextStepSchema, { ...step, role })).toBe(true);
  });

  test("refuses the old Indonesian role values (AC67)", () => {
    for (const role of ["PJ", "Staf Gudang", "Kepala Gudang"]) {
      expect(ok(WarehouseNextStepSchema, { ...step, role })).toBe(false);
    }
  });

  test("refuses a step that still uses the old key peran: role is required (AC67)", () => {
    const { role: _role, ...rest } = step;
    expect(ok(WarehouseNextStepSchema, { ...rest, peran: "staff" })).toBe(false);
    expect(ok(WarehouseNextStepSchema, { ...rest, peran: "PJ" })).toBe(false);
  });

  test("drops the old key pj_name: the parsed step has no pj_name or peran key (AC67)", () => {
    const parsed = WarehouseNextStepSchema.parse({ ...step, pj_name: "Ani", peran: "PJ" });
    expect("pj_name" in parsed).toBe(false);
    expect("peran" in parsed).toBe(false);
  });

  test("can_act true needs a null reason; can_act false needs a reason", () => {
    expect(ok(WarehouseNextStepSchema, { ...step, can_act: true, reason: "NO_PERMISSION" })).toBe(false);
    expect(ok(WarehouseNextStepSchema, { ...step, can_act: false, reason: null })).toBe(false);
  });

  test("refuses an unknown code, role, or reason", () => {
    expect(ok(WarehouseNextStepSchema, { ...step, code: "SHIP" })).toBe(false);
    expect(ok(WarehouseNextStepSchema, { ...step, role: "admin" })).toBe(false);
    expect(ok(WarehouseNextStepSchema, { ...step, can_act: false, reason: "BLOCKED" })).toBe(false);
  });

  test("refuses a missing field and an empty label", () => {
    for (const key of ["code", "label", "role", "warehouse", "can_act", "reason"] as const) {
      const { [key]: _removed, ...rest } = step;
      expect(ok(WarehouseNextStepSchema, rest)).toBe(false);
    }
    expect(ok(WarehouseNextStepSchema, { ...step, label: "" })).toBe(false);
    expect(ok(WarehouseNextStepSchema, { ...step, warehouse: { slug: "gfg-sby" } })).toBe(false);
  });
});
