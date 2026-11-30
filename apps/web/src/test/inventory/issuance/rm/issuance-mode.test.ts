import { describe, expect, it } from "vitest";
import { ApiClientError } from "@/lib/api";
import {
    isRmIssuanceDisabledError,
    RM_ISSUANCE_DISABLED_CODE,
    RM_ISSUANCE_DISABLED_TOAST,
    RM_IMPORT_CANCELLED_MESSAGE,
} from "@/features/inventory/issuance/rm/issuance-mode";

const disabled = () => new ApiClientError(409, RM_ISSUANCE_DISABLED_TOAST, { success: false, code: RM_ISSUANCE_DISABLED_CODE });

describe("issuance mode helpers (BR3, BR4)", () => {
    it("the wording follows ui.md", () => {
        expect(RM_ISSUANCE_DISABLED_CODE).toBe("RM_ISSUANCE_DISABLED");
        expect(RM_ISSUANCE_DISABLED_TOAST).toBe("RM Issuance nonaktif karena FG Forecast aktif");
        expect(RM_IMPORT_CANCELLED_MESSAGE).toBe("Import dibatalkan: RM Issuance nonaktif karena FG Forecast aktif.");
    });

    it("recognizes a 409 with the code RM_ISSUANCE_DISABLED", () => {
        expect(isRmIssuanceDisabledError(disabled())).toBe(true);
    });

    it("ignores another 409 (a locked row), the same code with another status, and a plain error", () => {
        expect(isRmIssuanceDisabledError(new ApiClientError(409, "Data pengeluaran terkunci", { code: "ISSUANCE_LOCKED" }))).toBe(false);
        expect(isRmIssuanceDisabledError(new ApiClientError(409, "x"))).toBe(false);
        expect(isRmIssuanceDisabledError(new ApiClientError(500, "x", { code: RM_ISSUANCE_DISABLED_CODE }))).toBe(false);
        expect(isRmIssuanceDisabledError(new TypeError("Failed to fetch"))).toBe(false);
        expect(isRmIssuanceDisabledError(undefined)).toBe(false);
    });
});
