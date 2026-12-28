import { beforeEach, describe, expect, test, vi, type Mock } from "vitest";

vi.mock("@/lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/api")>()), apiFetch: vi.fn() }));

import { apiFetch } from "@/lib/api";
import * as paymentService from "@/features/purchase/payment/payment.service";

const apiFetchMock = apiFetch as Mock<typeof apiFetch>;
const calls = () => apiFetchMock.mock.calls;

beforeEach(() => {
    apiFetchMock.mockReset();
    apiFetchMock.mockResolvedValue({});
});

describe("payment.service reads (BR22, BR23)", () => {
    test("summary sends the filters and the set to GET /purchase/payment/summary", async () => {
        await paymentService.summary({ search: "PO-1", category: "IMPORT", supplier_slug: "sup-a", currency: "USD", set: "all" });
        expect(calls()).toEqual([
            ["/purchase/payment/summary", { searchParams: { search: "PO-1", category: "IMPORT", supplier_slug: "sup-a", currency: "USD", set: "all" } }],
        ]);
    });

    test("terms sends the term filters, the due range, the page, and the take to GET /purchase/payment/terms", async () => {
        await paymentService.terms({ set: "open", status: "OVERDUE", due_from: "2026-12-01", due_to: "2026-12-31", page: 2, take: 50 });
        expect(calls()).toEqual([
            ["/purchase/payment/terms", { searchParams: { set: "open", status: "OVERDUE", due_from: "2026-12-01", due_to: "2026-12-31", page: 2, take: 50 } }],
        ]);
    });

    test("terms sends the invoice filter for the tab Monitoring Invoice", async () => {
        await paymentService.terms({ set: "open", invoice: "missing", page: 1, take: 50 });
        expect(calls()).toEqual([["/purchase/payment/terms", { searchParams: { set: "open", invoice: "missing", page: 1, take: 50 } }]]);
    });

    test("payments sends the filters and the page to GET /purchase/payment/payments", async () => {
        await paymentService.payments({ set: "all", currency: "IDR", page: 1, take: 50 });
        expect(calls()).toEqual([["/purchase/payment/payments", { searchParams: { set: "all", currency: "IDR", page: 1, take: 50 } }]]);
    });

    test("forecast sends the month and the filters, and no set", async () => {
        await paymentService.forecast({ month: "2027-01", category: "LOCAL" });
        expect(calls()).toEqual([["/purchase/payment/forecast", { searchParams: { month: "2027-01", category: "LOCAL" } }]]);
    });

    test("suppliers sends the server search to GET /purchase/payment/suppliers", async () => {
        await paymentService.suppliers({ search: "abc", category: "FRAGRANCE", take: 20 });
        expect(calls()).toEqual([["/purchase/payment/suppliers", { searchParams: { search: "abc", category: "FRAGRANCE", take: 20 } }]]);
    });

    test("returns the data of apiFetch unchanged", async () => {
        const answer = { items: [], total: 0, page: 1, take: 50, query: {} };
        apiFetchMock.mockResolvedValueOnce(answer);
        await expect(paymentService.terms({ set: "open", page: 1, take: 50 })).resolves.toBe(answer);
    });
});
