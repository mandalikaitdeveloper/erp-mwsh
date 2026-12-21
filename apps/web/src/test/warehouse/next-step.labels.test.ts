import { describe, expect, it } from "vitest";
import type { WarehouseNextStepDTO } from "@erp/shared/warehouse/next-step.schema";
import { nextStepPeranText, nextStepReasonText } from "@/features/warehouse/next-step.labels";

const step = (reason: WarehouseNextStepDTO["reason"]): WarehouseNextStepDTO => ({
    code: "SEND",
    label: "Kirim",
    role: "head",
    warehouse: { slug: "gfg-sby", name: "FG Surabaya" },
    can_act: false,
    reason,
});

describe("nextStepPeranText maps the wire role to the Indonesian label (AC67)", () => {
    it("shows Kepala Gudang for head and Staf Gudang for staff", () => {
        expect(nextStepPeranText({ ...step(null), role: "head" })).toBe("oleh Kepala Gudang");
        expect(nextStepPeranText({ ...step(null), role: "staff" })).toBe("oleh Staf Gudang");
    });

    it("shows PJ with the PIC name for pic", () => {
        expect(nextStepPeranText({ ...step(null), role: "pic", pic_name: "Ani" })).toBe("oleh PJ: Ani");
    });
});

describe("nextStepReasonText for the opname freeze and the shortage hold (S7c2)", () => {
    it("names the Warehouse of a frozen step and ends with a period", () => {
        expect(nextStepReasonText(step("WAREHOUSE_FROZEN"))).toBe("Gudang FG Surabaya sedang stock opname.");
    });

    it("explains a held transfer and ends with a period", () => {
        expect(nextStepReasonText(step("BOOKING_SHORTAGE"))).toBe("Stok kurang setelah stock opname.");
    });
});
