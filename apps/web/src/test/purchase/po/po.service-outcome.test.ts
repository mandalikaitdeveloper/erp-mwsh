/** @vitest-environment jsdom */
import { afterEach, expect, test, vi } from "vitest";
import { ApiOutcomeUnknownError } from "@/lib/api";
import { cancelPurchaseOrder } from "@/features/purchase/po/po.service";

// T17 (DS-M07, DC8): the real apiFetch below the service; only `fetch` is faked.
afterEach(() => { vi.unstubAllGlobals(); });

test("a cancel answered 200 with an unreadable body is an unknown outcome, not a parse error", async () => {
    const fetchMock = vi.fn<typeof globalThis.fetch>().mockResolvedValue(new Response("{broken", { status: 200, headers: { "Content-Type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);
    const body = {
        expected_version: 3,
        reason: "Batal",
        idempotency_key: "7b0c3f5e-2a1d-4c8b-9e6f-1a2b3c4d5e6f",
        cancellations: [{ item_slug: "poi-a", cancel_qty: 1, allocation_cancellations: [], manual_cancel_qty: 1, cancel_unit: "LINE" as const }],
    };

    await expect(cancelPurchaseOrder("po-a", body)).rejects.toBeInstanceOf(ApiOutcomeUnknownError);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0]?.[0])).toMatch(/\/api\/app\/purchase\/po\/po-a\/cancel$/);
    expect(fetchMock.mock.calls[0]?.[1]).toMatchObject({ method: "PATCH", body: JSON.stringify(body) });
});
