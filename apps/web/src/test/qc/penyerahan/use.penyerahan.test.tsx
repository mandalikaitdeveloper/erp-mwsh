/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";

vi.mock("@/features/qc/penyerahan/penyerahan.service", () => ({
    list: vi.fn(async () => ({ items: [], total: 0, page: 1, take: 50, query: {} })),
    detail: vi.fn(async () => ({ slug: "pyr-a" })),
    printData: vi.fn(async () => ({ penyerahan_number: "QCP-1" })),
    submit: vi.fn(async () => ({ slug: "pyr-a" })),
    reverse: vi.fn(async () => ({ slug: "pyr-a" })),
}));

import { ApiClientError } from "@/lib/api";
import * as penyerahanService from "@/features/qc/penyerahan/penyerahan.service";
import {
    useActionReversePenyerahan,
    useActionSubmitPenyerahan,
    usePenyerahanDetail,
    usePenyerahanList,
    usePenyerahanPrintData,
} from "@/features/qc/penyerahan/use.penyerahan";
import { invalidatedKeys, keySet, setupQueryClient } from "../qc.render";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const LISTS = ["qc.penyerahan", "list"];
const DETAIL = ["qc.penyerahan", "detail", "pyr-a"];
const PRINT = ["qc.penyerahan", "print-data", "pyr-a"];
// The incoming detail lists penyerahan[] and the remaining GOOD of its lots.
const INCOMING = ["qc.incoming"];

const submitVars = { expected_version: 1, lines: [{ line_slug: "pyr-line-a", qty: 3 }] };
const reverseVars = { expected_version: 2, reason: "Salah serah" };

afterEach(() => {
    cleanup();
    vi.clearAllMocks();
});

describe("penyerahan READ hooks", () => {
    it("usePenyerahanList fetches the page at take 50 with the filters", async () => {
        const { wrapper } = setupQueryClient();

        const { result } = renderHook(() => usePenyerahanList({ page: 2, status: "DRAFT", destination_kind: "RM", search: "QCP" }), { wrapper });

        await waitFor(() => expect(result.current.isSuccess).toBe(true));
        expect(penyerahanService.list).toHaveBeenCalledWith({ page: 2, take: 50, status: "DRAFT", destination_kind: "RM", search: "QCP" });
    });

    it("usePenyerahanDetail and usePenyerahanPrintData stay idle without a slug and fetch with one", async () => {
        const { wrapper } = setupQueryClient();

        const idleDetail = renderHook(() => usePenyerahanDetail(undefined), { wrapper });
        const idlePrint = renderHook(() => usePenyerahanPrintData(undefined), { wrapper });
        await act(async () => {
            await idleDetail.result.current.refetch();
            await idlePrint.result.current.refetch();
        });
        expect(penyerahanService.detail).not.toHaveBeenCalled();
        expect(penyerahanService.printData).not.toHaveBeenCalled();

        const detail = renderHook(() => usePenyerahanDetail("pyr-a"), { wrapper });
        const print = renderHook(() => usePenyerahanPrintData("pyr-a"), { wrapper });
        await waitFor(() => expect(detail.result.current.isSuccess).toBe(true));
        await waitFor(() => expect(print.result.current.isSuccess).toBe(true));
        expect(penyerahanService.detail).toHaveBeenCalledWith("pyr-a");
        expect(penyerahanService.printData).toHaveBeenCalledWith("pyr-a");
    });
});

describe("penyerahan ACTION hooks", () => {
    const cases = [
        { name: "useActionSubmitPenyerahan", hook: () => useActionSubmitPenyerahan("pyr-a"), vars: submitVars, service: penyerahanService.submit },
        { name: "useActionReversePenyerahan", hook: () => useActionReversePenyerahan("pyr-a"), vars: reverseVars, service: penyerahanService.reverse },
    ];

    it.each(cases)("$name sends a UUID idempotency_key and invalidates the list, the detail, the print data, and the incoming detail", async ({ hook, vars, service }) => {
        const { invalidate, wrapper } = setupQueryClient();
        const { result } = renderHook(() => hook() as unknown as { mutateAsync: (v: object) => Promise<unknown> }, { wrapper });

        await act(async () => {
            await result.current.mutateAsync(vars);
        });

        expect(service).toHaveBeenCalledTimes(1);
        expect(vi.mocked(service).mock.calls[0]).toEqual(["pyr-a", { ...vars, idempotency_key: expect.stringMatching(UUID) }]);
        expect(invalidatedKeys(invalidate)).toEqual(keySet([LISTS, DETAIL, PRINT, INCOMING]));
    });

    it.each(cases)("$name keeps one key for a retry of the same payload and makes a new key after a success", async ({ hook, vars, service }) => {
        const { wrapper } = setupQueryClient();
        const mocked = vi.mocked(service);
        mocked.mockRejectedValueOnce(new ApiClientError(500, "Gagal"));
        const { result } = renderHook(() => hook() as unknown as { mutateAsync: (v: object) => Promise<unknown> }, { wrapper });

        await act(async () => {
            await result.current.mutateAsync(vars).catch(() => undefined);
        });
        await act(async () => {
            await result.current.mutateAsync(vars);
        });
        await act(async () => {
            await result.current.mutateAsync(vars);
        });

        const keys = mocked.mock.calls.map((call) => (call[1] as { idempotency_key: string }).idempotency_key);
        expect(keys).toHaveLength(3);
        expect(keys[0]).toMatch(UUID);
        expect(keys[1]).toBe(keys[0]);
        expect(keys[2]).not.toBe(keys[1]);
        expect(keys[2]).toMatch(UUID);
    });

    it("a 409 reloads the list, the detail, and the print data so the next attempt sends the current version", async () => {
        const { invalidate, wrapper } = setupQueryClient();
        vi.mocked(penyerahanService.submit).mockRejectedValueOnce(new ApiClientError(409, "Versi berubah", { code: "STALE_VERSION" }));
        const { result } = renderHook(() => useActionSubmitPenyerahan("pyr-a"), { wrapper });

        await act(async () => {
            await result.current.mutateAsync(submitVars).catch(() => undefined);
        });

        expect(invalidatedKeys(invalidate)).toEqual(keySet([LISTS, DETAIL, PRINT]));
    });
});
