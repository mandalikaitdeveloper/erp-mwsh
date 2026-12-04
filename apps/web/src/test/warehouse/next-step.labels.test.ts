import { describe, expect, it } from "vitest";
import type { WarehouseNextStepDTO } from "@erp/shared/warehouse/next-step.schema";
import { nextStepReasonText } from "@/features/warehouse/next-step.labels";

const step = (reason: WarehouseNextStepDTO["reason"]): WarehouseNextStepDTO => ({
    code: "SEND",
    label: "Kirim",
    peran: "Kepala Gudang",
    warehouse: { slug: "gfg-sby", name: "FG Surabaya" },
    can_act: false,
    reason,
});

describe("nextStepReasonText for the opname freeze and the shortage hold (S7c2)", () => {
    it("names the Warehouse of a frozen step and ends with a period", () => {
        expect(nextStepReasonText(step("WAREHOUSE_FROZEN"))).toBe("Gudang FG Surabaya sedang stock opname.");
    });

    it("explains a held transfer and ends with a period", () => {
        expect(nextStepReasonText(step("BOOKING_SHORTAGE"))).toBe("Stok kurang setelah stock opname.");
    });
});
