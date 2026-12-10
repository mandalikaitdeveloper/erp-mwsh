/** @vitest-environment jsdom */
import { describe, test, expect, vi, beforeEach, afterEach } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";
import { ApiClientError, ApiOutcomeUnknownError } from "@/lib/api";
import { useCommandAttemptSlot } from "@/hooks/use-command-attempt-slot";
import { currentUserAtom } from "@/features/auth/auth.store";
import type { AuthUser } from "@/features/auth/auth.schema";

const arrivalMock = vi.fn();

vi.mock("@/features/purchase/tracking/tracking.service", () => ({
    arrival: (...args: unknown[]) => arrivalMock(...args),
}));

import { purchaseTrackingKeys } from "@/features/purchase/tracking/tracking.queries";
import { trackingAuthScopeFromStore } from "@/features/purchase/tracking/tracking-scope";
import {
    useFormTrackingArrival,
    type TrackingArrivalVariables,
    type TrackingShipmentCommand,
    type TrackingShipmentTarget,
} from "@/features/purchase/tracking/use.tracking";

let queryClient: QueryClient;
let store: ReturnType<typeof createStore>;
function wrapper({ children }: { children: ReactNode }) {
    return <Provider store={store}><QueryClientProvider client={queryClient}>{children}</QueryClientProvider></Provider>;
}

const user = (id: string): AuthUser => ({
    id,
    email: `${id}@test.local`,
    status: "ACTIVE",
    role: "STAFF",
    permissions: ["purchase:tracking:read", "purchase:po:import:read"],
    profile: { first_name: "Mika", last_name: null, photo: null },
});

const KEY_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const body = { expected_revision: 3, arrived_on: "2026-11-21", destination_warehouse_slug: "gudang-rm-a", sj_number: "SJ-1", sj_date: "2026-11-21" };
const pdf = (name: string) => new File(["%PDF-1.7"], name, { type: "application/pdf", lastModified: 1 });
const SJ_ONE = { id: "sel-sj-1", file: pdf("sj.pdf") };
const response = {
    slug: "ship-a",
    arrived_on: "2026-11-21T00:00:00.000Z",
    shipped_on: "2026-11-21T00:00:00.000Z",
    revision: 4,
    qc_incoming: { slug: "qci-1", code: "QCI-1", status: "AWAITING_RECEIPT" },
    replayed: false,
};
type Selected = { id: string; file: File };
const command = (
    overrides: Partial<typeof body> = {},
    files: { sj_files?: Selected[]; packing_list_files?: Selected[] } = {},
): TrackingArrivalVariables => ({
    poSlug: "po-a",
    shipmentSlug: "ship-a",
    body: { ...body, ...overrides },
    sj_files: files.sj_files ?? [SJ_ONE],
    packing_list_files: files.packing_list_files ?? [],
});

const onRefreshResult = vi.fn();
function useArrivalHarness() {
    const slot = useCommandAttemptSlot<TrackingShipmentCommand, string, TrackingShipmentTarget>();
    const arrive = useFormTrackingArrival({ poSlug: "po-a", shipmentSlug: "ship-a", slot, onRefreshResult });
    return { slot, arrive };
}
const mount = () => renderHook(useArrivalHarness, { wrapper });
const lostAnswer = () => new ApiOutcomeUnknownError("network", new TypeError("offline"));
const rejected = (status: number, code: string) => new ApiClientError(status, "Data tidak valid", { code });
const keyOf = (index: number) => (arrivalMock.mock.calls[index]?.[2] as { payload: { idempotency_key: string } }).payload.idempotency_key;

/** Sends one command and waits for its answer. A refused or failed send does not throw out of the test. */
const send = (result: ReturnType<typeof mount>["result"], variables: TrackingArrivalVariables) =>
    act(async () => { await result.current.arrive.submit(variables).catch(() => undefined); });

/** Seeds the PO detail read of the refresh targets with a queryFn that answers `answers` in order. */
async function seedDetail(...answers: Array<Promise<unknown> | (() => Promise<unknown>)>) {
    const queryFn = vi.fn();
    for (const answer of answers) queryFn.mockImplementationOnce(() => (typeof answer === "function" ? answer() : answer));
    await queryClient.query({ queryKey: purchaseTrackingKeys.detail(trackingAuthScopeFromStore(store), "po-a"), queryFn });
}

beforeEach(() => {
    queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    store = createStore();
    store.set(currentUserAtom, user("a"));
    arrivalMock.mockReset();
    onRefreshResult.mockReset();
});
afterEach(() => {
    vi.restoreAllMocks();
});

describe("useFormTrackingArrival (FS12-2 outcome layer)", () => {
    test("FS12-2: a server rejection unlocks the form and frees the attempt once the sheet has shown it", async () => {
        arrivalMock.mockRejectedValueOnce(rejected(422, "VALIDATION_ERROR"));
        const { result } = mount();
        await send(result, command());
        expect(result.current.arrive.status).toBe("failure");
        expect(result.current.arrive.canResend).toBe(false);
        expect(result.current.arrive.firstSendFailure).not.toBeNull();
        act(() => { expect(result.current.arrive.acknowledge(result.current.arrive.firstSendFailure?.key ?? "")).toBe(true); });
        expect(result.current.slot.attempt).toBeNull();
        expect(result.current.arrive.isSaving).toBe(false);
    });

    test("FS12-2: a lost answer makes the attempt uncertain and resendable", async () => {
        arrivalMock.mockRejectedValueOnce(lostAnswer());
        const { result } = mount();
        await send(result, command());
        expect(result.current.arrive.status).toBe("uncertain");
        expect(result.current.arrive.canResend).toBe(true);
        expect(result.current.arrive.attempt?.phase).toBe("uncertain");
    });

    test("FS12-2: Kirim Ulang sends the same key, body, and files, and ends with the replay", async () => {
        await seedDetail(Promise.resolve({ slug: "po-a" }), Promise.resolve({ slug: "po-a" }));
        arrivalMock.mockRejectedValueOnce(lostAnswer()).mockResolvedValueOnce({ ...response, replayed: true });
        const { result } = mount();
        await send(result, command());
        await act(async () => {
            expect(await result.current.arrive.resend()).toMatchObject({ sent: true, response: { replayed: true } });
        });

        expect(arrivalMock).toHaveBeenCalledTimes(2);
        const [first, second] = arrivalMock.mock.calls as Array<[string, string, { payload: object; sj_files: Selected[]; packing_list_files: Selected[] }]>;
        expect(second?.slice(0, 2)).toEqual(first?.slice(0, 2));
        expect(second?.[2].payload).toEqual(first?.[2].payload);
        expect(keyOf(0)).toMatch(KEY_PATTERN);
        expect(second?.[2].sj_files).toEqual(first?.[2].sj_files);
        expect(second?.[2].sj_files[0]?.file).toBe(SJ_ONE.file);
        expect(second?.[2].packing_list_files).toEqual([]);
        expect(result.current.arrive.status).toBe("success");
        expect(result.current.slot.attempt).toBeNull();
    });

    for (const [status, code] of [[429, "TOO_MANY_REQUESTS"], [422, "VALIDATION_ERROR"]] as const) {
        test(`FS12-2: a rejected resend (${status}) keeps the attempt uncertain and refuses a changed payload`, async () => {
            arrivalMock.mockRejectedValueOnce(lostAnswer()).mockRejectedValueOnce(rejected(status, code));
            const { result } = mount();
            await send(result, command());
            await act(async () => { await result.current.arrive.resend().catch(() => undefined); });
            expect(result.current.arrive.status).toBe("uncertain");
            expect(result.current.arrive.canResend).toBe(true);

            await act(async () => {
                expect(await result.current.arrive.submit(command({ sj_number: "SJ-2" }))).toEqual({ sent: false, reason: "blocked" });
            });
            expect(arrivalMock).toHaveBeenCalledTimes(2);
            expect(keyOf(1)).toBe(keyOf(0));
        });
    }

    for (const code of ["QC_DESTINATION_NOT_ALLOWED", "WAREHOUSE_STOCK_ROLE_INVALID"]) {
        test(`BRB-F1: a resend rejected with ${code} is a confirmed failure that unlocks the arrival`, async () => {
            arrivalMock.mockRejectedValueOnce(lostAnswer()).mockRejectedValueOnce(rejected(422, code));
            const { result } = mount();
            await send(result, command());
            await act(async () => { await result.current.arrive.resend().catch(() => undefined); });
            expect(result.current.arrive.canResend).toBe(false);
            expect(result.current.arrive.postReplayRejection).not.toBeNull();
            act(() => { expect(result.current.arrive.acknowledge(result.current.arrive.postReplayRejection?.key ?? "")).toBe(true); });
            expect(result.current.arrive.status).toBe("failure");
            expect(result.current.slot.attempt).toBeNull();
            expect(result.current.arrive.isSaving).toBe(false);
        });
    }

    test("FS12-2: an identity change before a resend sends no request and drops the attempt", async () => {
        arrivalMock.mockRejectedValueOnce(lostAnswer());
        const { result } = mount();
        await send(result, command());
        expect(result.current.slot.attempt).not.toBeNull();

        act(() => store.set(currentUserAtom, user("b")));
        await waitFor(() => expect(result.current.slot.attempt).toBeNull());
        await act(async () => {
            expect(await result.current.arrive.resend()).toEqual({ sent: false, reason: "blocked" });
        });
        expect(arrivalMock).toHaveBeenCalledTimes(1);
        expect(result.current.arrive.canResend).toBe(false);
    });

    test("FS12-2: a confirmed save whose refresh fails keeps the success and reports the stale refresh", async () => {
        await seedDetail(Promise.resolve({ slug: "po-a" }), () => Promise.reject(new Error("down")));
        arrivalMock.mockResolvedValueOnce(response);
        const { result } = mount();
        let sent: unknown;
        await act(async () => { sent = await result.current.arrive.submit(command()); });

        expect(sent).toMatchObject({ sent: true, response });
        await waitFor(() => expect(result.current.arrive.status).toBe("refresh-failed"));
        expect(onRefreshResult).toHaveBeenCalledWith(false);
        expect(result.current.slot.attempt).toBeNull();
        expect(result.current.slot.committedKey).toBe(keyOf(0));
    });

    test("FS12-2: a confirmed save with a fresh refresh reports the fresh result and stays a success", async () => {
        await seedDetail(Promise.resolve({ slug: "po-a" }), Promise.resolve({ slug: "po-a" }));
        arrivalMock.mockResolvedValueOnce(response);
        const { result } = mount();
        await send(result, command());
        await waitFor(() => expect(onRefreshResult).toHaveBeenCalledWith(true));
        expect(result.current.arrive.status).toBe("success");
    });

    test("FS10: a retry of the same selection after a confirmed failure keeps the key", async () => {
        arrivalMock.mockRejectedValueOnce(rejected(422, "VALIDATION_ERROR")).mockResolvedValueOnce(response);
        const { result } = mount();
        await send(result, command());
        act(() => { result.current.arrive.acknowledge(result.current.arrive.firstSendFailure?.key ?? ""); });
        await send(result, command());
        expect(keyOf(1)).toBe(keyOf(0));
    });

    const moved = pdf("a.pdf");
    test.each([
        [
            "a file chosen again (new selection id)",
            command({}, { sj_files: [SJ_ONE] }),
            command({}, { sj_files: [{ id: "sel-sj-2", file: SJ_ONE.file }] }),
        ],
        [
            "a file added to the Surat Jalan area",
            command({}, { sj_files: [SJ_ONE] }),
            command({}, { sj_files: [SJ_ONE, { id: "sel-sj-3", file: pdf("sj-3.pdf") }] }),
        ],
        [
            "a file moved from Packing List to Surat Jalan",
            command({}, { sj_files: [SJ_ONE], packing_list_files: [{ id: "sel-move", file: moved }] }),
            command({}, { sj_files: [SJ_ONE, { id: "sel-move", file: moved }] }),
        ],
    ])("FS10: %s after a confirmed failure makes a new key", async (_label, failing, changed) => {
        arrivalMock.mockRejectedValueOnce(rejected(422, "VALIDATION_ERROR")).mockResolvedValueOnce(response);
        const { result } = mount();
        await send(result, failing);
        act(() => { result.current.arrive.acknowledge(result.current.arrive.firstSendFailure?.key ?? ""); });
        await send(result, changed);
        expect(keyOf(1)).not.toBe(keyOf(0));
    });

    test("FS10: the selection id stays out of the payload that carries the key", async () => {
        arrivalMock.mockResolvedValueOnce(response);
        const { result } = mount();
        await send(result, command());
        expect(JSON.stringify((arrivalMock.mock.calls[0]?.[2] as { payload: object }).payload)).not.toContain("sel-sj-1");
    });
});
