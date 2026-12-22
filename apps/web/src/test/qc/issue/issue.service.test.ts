import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@/lib/api")>();
    return { ...actual, apiFetch: vi.fn() };
});

import { apiFetch, ApiClientError } from "@/lib/api";
import * as issueService from "@/features/qc/issue/issue.service";
import { KEY_1, wireIssue, wirePage } from "../qc.fixtures";

const apiFetchMock = vi.mocked(apiFetch);
afterEach(() => {
    apiFetchMock.mockReset();
});

const createBody: Parameters<typeof issueService.create>[0] = {
    type: "LOAN",
    purpose: "SAMPLING",
    occurred_on: "2026-10-17",
    recipient_name: "Lab Eksternal",
    custodian_location: "Lab A",
    due_date: "2026-10-30",
    idempotency_key: KEY_1,
    items: [{ lot_slug: "lot-1", expected_lot_version: 2, source_condition: "GOOD", qty: 5 }],
};
const returnBody: Parameters<typeof issueService.recordReturn>[1] = {
    expected_version: 1,
    idempotency_key: KEY_1,
    notes: "Sisa sampel",
    event_items: [{ issue_item_slug: "iss-item-1", qty: 2, expected_lot_version: 2 }],
};
const settleBody: Parameters<typeof issueService.settle>[1] = {
    expected_version: 1,
    idempotency_key: KEY_1,
    reason: "Sampel habis dipakai",
    event_items: [{ issue_item_slug: "iss-item-1", qty: 3, expected_lot_version: 2 }],
};
const reverseBody: Parameters<typeof issueService.reverse>[1] = {
    expected_version: 1,
    idempotency_key: KEY_1,
    reason: "Salah input",
};

describe("issueService reads", () => {
    it("F14 GETs /qc/issue once for a page of three rows with the contract query keys, and parses the page", async () => {
        const query = { type: "LOAN" as const, status: "POSTED" as const, incoming_slug: "inc-1", due_before: "2026-11-01", page: 1, take: 25 };
        const rows = ["iss-1", "iss-2", "iss-3"].map((slug, index) => ({ ...wireIssue, slug, issue_number: `QCO-202610-0000${index + 1}` }));
        apiFetchMock.mockResolvedValueOnce({ ...wirePage(wireIssue, query), items: rows, total: rows.length });

        const res = await issueService.list(query);

        // One request for the page; no detail request per row (FQ07, FD06).
        expect(apiFetchMock.mock.calls).toEqual([["/qc/issue", { searchParams: query }]]);
        expect(res.items.map(({ slug }) => slug)).toEqual(["iss-1", "iss-2", "iss-3"]);
        expect(res.items[0]?.created_at).toBeInstanceOf(Date);
        expect(res.query.due_before).toBe("2026-11-01");
    });

    it("F14 GETs /qc/issue/:slug once with an encoded slug and parses dates", async () => {
        apiFetchMock.mockResolvedValueOnce(wireIssue);

        const res = await issueService.detail("iss 1");

        expect(apiFetchMock.mock.calls).toEqual([["/qc/issue/iss%201"]]);
        expect(res.updated_at).toBeInstanceOf(Date);
    });

    // BR29, AC35: a lot of an item arrival carries the item identity and no `rm` field.
    it("T23 detail reads the item identity of the lot reference and the issue line, without an RM field", async () => {
        const lot = wireIssue.items[0]!.lot;
        const itemLot = {
            ...lot,
            item: { id: "7b0e1d2c-3f4a-4b5c-8d6e-9f0a1b2c3d4e", sku: "SHR-10", name: "Shrink 10", type: "RM" },
            unit: { id: 12, name: "ROLL" },
            item_unit_ratio: { n: "500", d: "1" },
            item_unit: { id: 3, name: "PCS" },
        };
        apiFetchMock.mockResolvedValueOnce({ ...wireIssue, items: [{ ...wireIssue.items[0], lot: itemLot, item_unit_qty: 2500 }] });

        const res = await issueService.detail("iss-1");

        const line = res.items?.[0];
        expect(line?.lot).toMatchObject({ item: { sku: "SHR-10" }, unit: { name: "ROLL" }, item_unit: { name: "PCS" } });
        expect(line?.lot).not.toHaveProperty("rm");
        expect(line?.item_unit_qty).toBe(2500);
    });
});

const isCurrent = () => true;
// The page keeps the attempt of these two, so a lost answer is an unknown outcome (FS12).
const OUTCOME = { isCurrent, throwOnUnknownOutcome: true };

describe("issueService mutations", () => {
    const cases: { name: string; call: () => Promise<{ created_at: Date }>; path: string; body: object; options?: object }[] = [
        { name: "create", call: () => issueService.create(createBody, isCurrent), path: "/qc/issue", body: createBody, options: OUTCOME },
        { name: "recordReturn", call: () => issueService.recordReturn("iss-1", returnBody, isCurrent), path: "/qc/issue/iss-1/returns", body: returnBody, options: OUTCOME },
        { name: "settle", call: () => issueService.settle("iss-1", settleBody), path: "/qc/issue/iss-1/settlements", body: settleBody },
        { name: "reverse", call: () => issueService.reverse("iss-1", reverseBody), path: "/qc/issue/iss-1/reverse", body: reverseBody },
        // special-test N9: "Balik" of the page-owned command keeps its attempt, so a lost answer is an unknown outcome.
        { name: "reverse with a guard", call: () => issueService.reverse("iss-1", reverseBody, isCurrent), path: "/qc/issue/iss-1/reverse", body: reverseBody, options: OUTCOME },
        {
            name: "reverseReturn",
            call: () => issueService.reverseReturn("iss-1", "ret-1", reverseBody),
            path: "/qc/issue/iss-1/returns/ret-1/reverse",
            body: reverseBody,
        },
        {
            name: "reverseSettlement",
            call: () => issueService.reverseSettlement("iss-1", "stl-1", reverseBody),
            path: "/qc/issue/iss-1/settlements/stl-1/reverse",
            body: reverseBody,
        },
    ];

    it.each(cases)("$name POSTs $path with the contract body and parses the response", async ({ call, path, body, options }) => {
        apiFetchMock.mockResolvedValueOnce(wireIssue);

        const res = await call();

        // F14: the exact call list, also for the guarded reversal.
        expect(apiFetchMock.mock.calls).toEqual([[path, { method: "POST", json: body, ...options }]]);
        expect(res.created_at).toBeInstanceOf(Date);
    });

    it.each(cases)("$name throws ApiClientError(502) when the response fails the shared schema", async ({ call }) => {
        apiFetchMock.mockResolvedValueOnce({ ...wireIssue, type: "GIFT" });

        const error = await call().catch((e: unknown) => e);

        expect(error).toBeInstanceOf(ApiClientError);
        expect(error).toMatchObject({ status: 502 });
    });
});

describe("issueService errors", () => {
    it("throws ApiClientError(502) when the list page fails the shared schema", async () => {
        apiFetchMock.mockResolvedValueOnce({ items: [], total: "1", page: 1, take: 25, query: {} });

        await expect(issueService.list({})).rejects.toMatchObject({ status: 502 });
    });

    it("propagates an API error status unchanged (400 insufficient stock)", async () => {
        apiFetchMock.mockRejectedValueOnce(new ApiClientError(400, "Saldo tidak cukup", { code: "STOCK_INSUFFICIENT" }));

        const error = await issueService.create(createBody, () => true).catch((e: unknown) => e);

        expect(error).toBeInstanceOf(ApiClientError);
        expect(error).toMatchObject({ status: 400, body: { code: "STOCK_INSUFFICIENT" } });
    });
});
