import { describe, expect, it } from "vitest";
import {
    CorrectionsFormSchema,
    WorkOrderFormSchema,
    toCorrectionsRequest,
    toWorkOrderRequest,
    type CorrectionsFormValues,
    type WorkOrderFormValues,
} from "@/features/prodev/recommendation-form.schema";

const correctionRow = (overrides: Partial<CorrectionsFormValues["rows"][number]> = {}) => ({
    rm_slug: "rm-a",
    rm_name: "Botol 100",
    quantity: "150",
    reason: "",
    version: 0,
    ...overrides,
});

const workOrderRow = (overrides: Partial<WorkOrderFormValues["rows"][number]> = {}) => ({
    rm_slug: "rm-a",
    rm_name: "Botol 100",
    quantity: "80",
    expected_work_order_id: null,
    expected_version: null,
    ...overrides,
});

const corrections = (...rows: CorrectionsFormValues["rows"]): CorrectionsFormValues => ({ rows });
const workOrders = (...rows: WorkOrderFormValues["rows"]): WorkOrderFormValues => ({ rows });

function issues(result: { success: boolean; error?: { issues: Array<{ path: PropertyKey[]; message: string }> } }) {
    return result.success ? [] : (result.error?.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`) ?? []);
}

describe("CorrectionsFormSchema", () => {
    it("accepts a quantity with a decimal point or comma, and an empty quantity that clears the target", () => {
        for (const quantity of ["150", "150.5", "150,25", ""]) {
            expect(issues(CorrectionsFormSchema.safeParse(corrections(correctionRow({ quantity }))))).toEqual([]);
        }
    });

    it("rejects a non-number and more than 2 decimals on the row", () => {
        expect(issues(CorrectionsFormSchema.safeParse(corrections(correctionRow({ quantity: "abc" }))))).toEqual([
            "rows.0.quantity: Target harus berupa angka",
        ]);
        expect(issues(CorrectionsFormSchema.safeParse(corrections(correctionRow({ quantity: "1.234" }))))).toEqual([
            "rows.0.quantity: Maksimal 2 angka desimal",
        ]);
        expect(issues(CorrectionsFormSchema.safeParse(corrections(correctionRow({ quantity: "-5" })))).length).toBeGreaterThan(0);
    });

    it("rejects an empty list and a reason over 500 characters", () => {
        expect(issues(CorrectionsFormSchema.safeParse(corrections()))).toEqual(["rows: Pilih minimal 1 RM"]);
        expect(
            issues(CorrectionsFormSchema.safeParse(corrections(correctionRow({ reason: "x".repeat(501) })))).length,
        ).toBeGreaterThan(0);
    });
});

describe("toCorrectionsRequest", () => {
    it("sends numbers, null for an empty quantity, null for an empty reason, and the version the user read", () => {
        const body = toCorrectionsRequest(
            corrections(
                correctionRow({ quantity: "150,5", reason: " promo ", version: 3 }),
                correctionRow({ rm_slug: "rm-b", quantity: "  ", version: 0 }),
            ),
        );

        expect(body).toEqual({
            rows: [
                { rm_slug: "rm-a", quantity: 150.5, reason: "promo", version: 3 },
                { rm_slug: "rm-b", quantity: null, reason: null, version: 0 },
            ],
        });
    });
});

describe("WorkOrderFormSchema", () => {
    it("accepts a positive quantity", () => {
        expect(issues(WorkOrderFormSchema.safeParse(workOrders(workOrderRow())))).toEqual([]);
    });

    it("needs a quantity above 0", () => {
        expect(issues(WorkOrderFormSchema.safeParse(workOrders(workOrderRow({ quantity: "" }))))).toEqual([
            "rows.0.quantity: Kuantitas wajib diisi",
        ]);
        expect(issues(WorkOrderFormSchema.safeParse(workOrders(workOrderRow({ quantity: "0" }))))).toEqual([
            "rows.0.quantity: Kuantitas harus lebih dari 0",
        ]);
        expect(issues(WorkOrderFormSchema.safeParse(workOrders(workOrderRow({ quantity: "x" }))))).toEqual([
            "rows.0.quantity: Kuantitas harus berupa angka",
        ]);
    });

    it("rejects an empty list", () => {
        expect(issues(WorkOrderFormSchema.safeParse(workOrders()))).toEqual(["rows: Pilih minimal 1 RM"]);
    });
});

describe("toWorkOrderRequest", () => {
    it("adds the period to each row and keeps the expected id and version of an existing draft", () => {
        const body = toWorkOrderRequest(
            workOrders(
                workOrderRow({ quantity: "80,5" }),
                workOrderRow({ rm_slug: "rm-b", quantity: "20", expected_work_order_id: 7, expected_version: 2 }),
            ),
            { month: 3, year: 2027 },
        );

        expect(body).toEqual({
            rows: [
                { rm_slug: "rm-a", month: 3, year: 2027, quantity: 80.5, expected_work_order_id: null, expected_version: null },
                { rm_slug: "rm-b", month: 3, year: 2027, quantity: 20, expected_work_order_id: 7, expected_version: 2 },
            ],
        });
    });
});
