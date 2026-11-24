import { describe, expect, it } from "vitest";
import type { ResponseApproversUnitDTO } from "@erp/shared/forecast/sign-off/sign-off.schema";
import { ApiClientError } from "@/lib/api";
import { addToDraftErrorMessage } from "@/features/purchase/po/candidates/candidates.errors";
import { ADD_TO_PO_BLOCKED_REASON, addToPoBlockedReason, unitStatusText } from "@/features/purchase/po/candidates/candidates-units";

const draft: ResponseApproversUnitDTO = { kind: "PRODEV", key: "12", label: "Prodev Aurora", stage: "DRAFT", wo_count: 3 };
const submitted: ResponseApproversUnitDTO = { kind: "RM_GROUP", key: "FFO", label: "FFO", stage: "DIAJUKAN", wo_count: 4, approved_count: 2, all_approved: false, can_sign: false, can_revoke: false };
const released: ResponseApproversUnitDTO = { ...submitted, stage: "DIRILIS", approved_count: 4, all_approved: true, can_revoke: true };

describe("unitStatusText (AC38, BR24)", () => {
    it("says a DRAFT unit is not submitted and shows no approval count", () => {
        expect(unitStatusText(draft)).toEqual({ count: "3 WO", note: "Prodev Aurora belum diajukan pembuat" });
    });
    it("counts the approved WOs of a submitted or released unit", () => {
        expect(unitStatusText(submitted)).toEqual({ count: "2 dari 4 WO disetujui", note: null });
        expect(unitStatusText(released)).toEqual({ count: "4 dari 4 WO disetujui", note: null });
    });
});

describe("addToPoBlockedReason (AC46, BR28)", () => {
    it("blocks while no unit of the list is released", () => {
        expect(addToPoBlockedReason([submitted, draft])).toBe("Menunggu rilis (TTD approver)");
        expect(ADD_TO_PO_BLOCKED_REASON).toBe("Menunggu rilis (TTD approver)");
    });
    it("allows once a unit is released; the server checks each Work Order", () => {
        expect(addToPoBlockedReason([submitted, released])).toBeNull();
    });
    it("does not block a list without units (nothing to wait for)", () => {
        expect(addToPoBlockedReason([])).toBeNull();
        expect(addToPoBlockedReason(undefined)).toBeNull();
    });
});

describe("add to draft error text", () => {
    it("maps the not-released refusal to the fixed text", () => {
        const error = new ApiClientError(422, "server", { success: false, code: "RECOMMENDATION_NOT_RELEASED", message: "server" });

        expect(addToDraftErrorMessage(error)).toBe("WO belum dirilis ke Purchase");
    });
});
