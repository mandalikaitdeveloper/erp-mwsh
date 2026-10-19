/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";

vi.mock("@/features/qc/handover/handover.service", () => ({
    list: vi.fn(async () => ({ items: [], total: 0, page: 1, take: 25, query: {} })),
    detail: vi.fn(async () => ({ slug: "hdo-1" })),
    printData: vi.fn(async () => ({ watermark: null })),
    create: vi.fn(async () => ({ slug: "hdo-1" })),
    edit: vi.fn(async () => ({ slug: "hdo-1" })),
    submit: vi.fn(async () => ({ slug: "hdo-1" })),
    approveQc: vi.fn(async () => ({ slug: "hdo-1" })),
    approveRm: vi.fn(async () => ({ slug: "hdo-1" })),
    reject: vi.fn(async () => ({ slug: "hdo-1" })),
    receive: vi.fn(async () => ({ slug: "hdo-1" })),
    cancel: vi.fn(async () => ({ slug: "hdo-1" })),
    reverse: vi.fn(async () => ({ slug: "hdo-1" })),
}));

import { ApiClientError } from "@/lib/api";
import * as handoverService from "@/features/qc/handover/handover.service";
import {
    useHandoverApproveQC,
    useHandoverApproveRM,
    useHandoverCancel,
    useHandoverCreate,
    useHandoverDetail,
    useHandoverEdit,
    useHandoverList,
    useHandoverPrintData,
    useHandoverReceive,
    useHandoverReject,
    useHandoverReverse,
    useHandoverSubmit,
} from "@/features/qc/handover/use.handover";
import { USER_ID } from "../qc.fixtures";
import { invalidatedKeys, keySet, RM_STOCK_KEYS, setupQueryClient } from "../qc.render";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const LISTS = ["qc.handover", "list"];
const DETAIL = ["qc.handover", "detail", "hdo-1"];
// Allocation and transfer change the lot balances that the Incoming detail shows.
const INCOMING = ["qc.incoming"];
// Lot movements change the PO "Dalam QC" quantity (in_qc_qty).
const PO = ["purchase-po"];

afterEach(() => {
    cleanup();
    vi.clearAllMocks();
});

describe("handover READ hooks", () => {
    it("useHandoverList fetches the approval queue with the query", async () => {
        const { wrapper } = setupQueryClient();
        const query = { pending_stage: "RM" as const };

        const { result } = renderHook(() => useHandoverList(query), { wrapper });

        await waitFor(() => expect(result.current.isSuccess).toBe(true));
        expect(handoverService.list).toHaveBeenCalledWith(query);
    });

    it("useHandoverDetail and useHandoverPrintData stay idle without a slug", async () => {
        const { wrapper } = setupQueryClient();

        const detail = renderHook(() => useHandoverDetail(undefined), { wrapper });
        const print = renderHook(() => useHandoverPrintData(undefined), { wrapper });
        await act(async () => {
            await detail.result.current.refetch();
            await print.result.current.refetch();
        });

        expect(handoverService.detail).not.toHaveBeenCalled();
        expect(handoverService.printData).not.toHaveBeenCalled();
    });

    it("useHandoverDetail and useHandoverPrintData fetch for a slug", async () => {
        const { wrapper } = setupQueryClient();

        const detail = renderHook(() => useHandoverDetail("hdo-1"), { wrapper });
        const print = renderHook(() => useHandoverPrintData("hdo-1"), { wrapper });

        await waitFor(() => expect(detail.result.current.isSuccess && print.result.current.isSuccess).toBe(true));
        expect(handoverService.detail).toHaveBeenCalledWith("hdo-1");
        expect(handoverService.printData).toHaveBeenCalledWith("hdo-1");
    });
});

const decideVars = { expected_version: 4, expected_revision: 2 };
const items = [{ lot_slug: "lot-1", expected_lot_version: 2, qty: 40 }];

describe("handover mutation hooks", () => {
    const cases = [
        {
            name: "useHandoverCreate",
            hook: () => useHandoverCreate(),
            vars: { source_warehouse_slug: "wh-qc", destination_warehouse_slug: "wh-rm", occurred_on: "2026-10-18", items },
            service: handoverService.create,
            args: (vars: object, key: string) => [{ ...vars, idempotency_key: key }],
            keys: [LISTS, INCOMING],
        },
        {
            name: "useHandoverEdit",
            hook: () => useHandoverEdit("hdo-1"),
            vars: { expected_version: 4, items },
            service: handoverService.edit,
            args: (vars: object, key: string) => ["hdo-1", { ...vars, idempotency_key: key }],
            keys: [LISTS, DETAIL, INCOMING],
        },
        {
            name: "useHandoverSubmit",
            hook: () => useHandoverSubmit("hdo-1"),
            vars: { expected_version: 4 },
            service: handoverService.submit,
            args: (vars: object, key: string) => ["hdo-1", { ...vars, idempotency_key: key }],
            keys: [LISTS, DETAIL],
        },
        {
            name: "useHandoverApproveQC",
            hook: () => useHandoverApproveQC("hdo-1"),
            vars: decideVars,
            service: handoverService.approveQc,
            args: (vars: object, key: string) => ["hdo-1", { ...vars, idempotency_key: key }],
            keys: [LISTS, DETAIL],
        },
        {
            name: "useHandoverApproveRM",
            hook: () => useHandoverApproveRM("hdo-1"),
            vars: decideVars,
            service: handoverService.approveRm,
            args: (vars: object, key: string) => ["hdo-1", { ...vars, idempotency_key: key }],
            keys: [LISTS, DETAIL],
        },
        {
            name: "useHandoverReject",
            hook: () => useHandoverReject("hdo-1"),
            vars: { ...decideVars, reason: "Jumlah tidak sesuai" },
            service: handoverService.reject,
            args: (vars: object, key: string) => ["hdo-1", { ...vars, idempotency_key: key }],
            // A rejection releases the GOOD allocation of the lots.
            keys: [LISTS, DETAIL, INCOMING],
        },
        {
            name: "useHandoverReceive",
            hook: () => useHandoverReceive("hdo-1"),
            vars: { ...decideVars, surrendered_by_user_slug: USER_ID },
            service: handoverService.receive,
            args: (vars: object, key: string) => ["hdo-1", { ...vars, idempotency_key: key }],
            keys: [LISTS, DETAIL, INCOMING, PO, ...RM_STOCK_KEYS],
        },
        {
            name: "useHandoverCancel",
            hook: () => useHandoverCancel("hdo-1"),
            vars: { expected_version: 4, reason: "Batal kirim" },
            service: handoverService.cancel,
            args: (vars: object, key: string) => ["hdo-1", { ...vars, idempotency_key: key }],
            keys: [LISTS, DETAIL, INCOMING],
        },
        {
            name: "useHandoverReverse",
            hook: () => useHandoverReverse("hdo-1"),
            vars: { expected_version: 4, reason: "Salah gudang", physical_return_confirmed: true as const },
            service: handoverService.reverse,
            args: (vars: object, key: string) => ["hdo-1", { ...vars, idempotency_key: key }],
            keys: [LISTS, DETAIL, INCOMING, PO, ...RM_STOCK_KEYS],
        },
    ];

    it.each(cases)("$name calls the service with a UUID idempotency key and invalidates the exact affected keys", async ({ hook, vars, service, args, keys }) => {
        const { invalidate, wrapper } = setupQueryClient();
        // The table mixes hooks with different variables; each case pairs a hook with its own variables.
        const { result } = renderHook(() => hook() as unknown as { mutateAsync: (v: object) => Promise<unknown> }, { wrapper });

        await act(async () => {
            await result.current.mutateAsync(vars);
        });

        const body = vi.mocked(service).mock.calls[0]?.at(-1) as { idempotency_key: string };
        expect(body.idempotency_key).toMatch(UUID);
        expect(service).toHaveBeenCalledWith(...args(vars, body.idempotency_key));
        expect(invalidatedKeys(invalidate)).toEqual(keySet(keys));
    });
});

describe("handover idempotency and conflicts", () => {
    it("retries the same receive with the same key so the transfer posts once", async () => {
        const { wrapper } = setupQueryClient();
        const { result } = renderHook(() => useHandoverReceive("hdo-1"), { wrapper });
        vi.mocked(handoverService.receive).mockRejectedValueOnce(new TypeError("Failed to fetch"));
        const vars = { ...decideVars, surrendered_by_user_slug: USER_ID };

        await act(async () => {
            await result.current.mutateAsync(vars).catch(() => undefined);
        });
        await act(async () => {
            await result.current.mutateAsync(vars);
        });

        const keys = vi.mocked(handoverService.receive).mock.calls.map(([, body]) => body.idempotency_key);
        expect(keys).toHaveLength(2);
        expect(keys[1]).toBe(keys[0]);
    });

    it("reloads the handover detail and lists on 409 (newer revision)", async () => {
        const { invalidate, wrapper } = setupQueryClient();
        const { result } = renderHook(() => useHandoverApproveRM("hdo-1"), { wrapper });
        vi.mocked(handoverService.approveRm).mockRejectedValueOnce(new ApiClientError(409, "Revisi sudah berubah"));

        await act(async () => {
            await result.current.mutateAsync(decideVars).catch(() => undefined);
        });

        expect(invalidatedKeys(invalidate)).toEqual(keySet([LISTS, DETAIL]));
    });
});
