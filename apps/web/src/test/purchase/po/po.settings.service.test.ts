import { describe, test, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/api")>()), apiFetch: vi.fn() }));

import { apiFetch } from "@/lib/api";
import * as poService from "@/features/purchase/po/po.service";
import { poQueries, purchasePoKeys } from "@/features/purchase/po/po.queries";

const apiFetchMock = vi.mocked(apiFetch);
beforeEach(() => apiFetchMock.mockReset());

describe("purchase settings", () => {
    test("getPurchaseSettings reads GET /purchase/po/settings", async () => {
        apiFetchMock.mockResolvedValueOnce({ po_approval_enabled: false });
        const result = await poService.getPurchaseSettings();
        expect(apiFetchMock.mock.calls).toEqual([["/purchase/po/settings"]]);
        expect(result).toEqual({ po_approval_enabled: false });
    });

    test("getPurchaseSettings rejects a malformed response", async () => {
        apiFetchMock.mockResolvedValueOnce({ po_approval_enabled: "yes" });
        await expect(poService.getPurchaseSettings()).rejects.toThrow();
    });

    test("settings query nests under the purchase root key", () => {
        expect(poQueries.settings().queryKey).toEqual([...purchasePoKeys.all, "settings"]);
    });
});

describe("submit and approve send the idempotency key", () => {
    const KEY = "8b3c1d2e-0f6a-4b7c-9d8e-1a2b3c4d5e6f";

    test("submit posts expected_version and idempotency_key", async () => {
        apiFetchMock.mockRejectedValueOnce(new Error("stop"));
        await poService.submitPurchaseOrder("po-a", { expected_version: 2, idempotency_key: KEY }).catch(() => undefined);
        expect(apiFetchMock.mock.calls).toEqual([["/purchase/po/po-a/submit", { method: "POST", json: { expected_version: 2, idempotency_key: KEY }, throwOnUnknownOutcome: true, isCurrent: undefined }]]);
    });

    test("approve posts expected_version and idempotency_key", async () => {
        apiFetchMock.mockRejectedValueOnce(new Error("stop"));
        await poService.approvePurchaseOrder("po-a", { expected_version: 2, idempotency_key: KEY }).catch(() => undefined);
        expect(apiFetchMock.mock.calls).toEqual([["/purchase/po/po-a/approve", { method: "POST", json: { expected_version: 2, idempotency_key: KEY }, throwOnUnknownOutcome: true, isCurrent: undefined }]]);
    });
});
