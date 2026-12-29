// PU2 T18 (ui.md → Messages): the page `Alert` of a refused draft action.
import { describe, expect, it } from "vitest";
import { ApiClientError } from "@/lib/api";
import { draftActionAlertOf } from "@/features/purchase/po/draft-action/draft-action-errors";

const blocker = { cause: "CURRENCY_MISMATCH", owners: ["PURCHASE_STAFF"], action: "CHANGE_SUPPLIER", item_slugs: [], details: null };

describe("draftActionAlertOf", () => {
    it("403 names the category", () => {
        const alert = draftActionAlertOf(new ApiClientError(403, "Permission required", { code: "FORBIDDEN" }), { category: "Label" });
        expect(alert).toEqual({ kind: "message", text: "Anda tidak memiliki akses ke kategori Label", reload: false, blockers: [] });
    });

    it("403 without a category keeps a text without the category", () => {
        const alert = draftActionAlertOf(new ApiClientError(403, "Permission required", { code: "FORBIDDEN" }), {});
        expect(alert?.text).toBe("Anda tidak memiliki akses untuk mengubah draft ini");
    });

    it("409 STALE_PURCHASE_ORDER_VERSION asks for a reload", () => {
        const alert = draftActionAlertOf(new ApiClientError(409, "stale", { code: "STALE_PURCHASE_ORDER_VERSION" }), {});
        expect(alert).toEqual({
            kind: "message",
            text: "Draft sudah diubah orang lain. Muat ulang untuk melihat versi terbaru.",
            reload: true,
            blockers: [],
        });
    });

    it("409 with another code shows its message and no reload", () => {
        const alert = draftActionAlertOf(new ApiClientError(409, "Kunci sudah dipakai", { code: "IDEMPOTENCY_CONFLICT" }), {});
        expect(alert).toEqual({ kind: "message", text: "Kunci sudah dipakai", reload: false, blockers: [] });
    });

    it("422 PO_ACTION_BLOCKED fills the strip from details.blockers", () => {
        const alert = draftActionAlertOf(new ApiClientError(422, "blocked", { code: "PO_ACTION_BLOCKED", details: { blockers: [blocker] } }), {});
        expect(alert).toEqual({ kind: "blockers", text: null, reload: false, blockers: [blocker] });
    });

    it("422 PO_ACTION_BLOCKED with a malformed details gives no alert", () => {
        expect(draftActionAlertOf(new ApiClientError(422, "blocked", { code: "PO_ACTION_BLOCKED", details: { blockers: [] } }), {})).toBeNull();
        expect(draftActionAlertOf(new ApiClientError(422, "blocked", { code: "PO_ACTION_BLOCKED" }), {})).toBeNull();
    });

    it("any other error gives no alert (the caller maps 400 to a field)", () => {
        expect(draftActionAlertOf(new ApiClientError(400, "bad", { code: "VALIDATION_ERROR" }), {})).toBeNull();
        expect(draftActionAlertOf(new Error("x"), {})).toBeNull();
        expect(draftActionAlertOf(null, {})).toBeNull();
    });
});
