/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";
import { QCInspectionLevel } from "@erp/shared";
import type { RequestQCSamplingStandardSaveDTO } from "@erp/shared/qc/sampling-standard/sampling-standard.schema";
import { ApiClientError, ApiOutcomeUnknownError } from "@/lib/api";
import { currentUserAtom } from "@/features/auth/auth.store";
import * as hooks from "@/features/qc/sampling-standard/use.sampling-standard";
import { samplingStandardQueries as queries } from "@/features/qc/sampling-standard/sampling-standard.queries";

const service = vi.hoisted(() => ({
    list: vi.fn(), detail: vi.fn(), create: vi.fn(), save: vi.fn(), publish: vi.fn(), remove: vi.fn(),
}));
vi.mock("@/features/qc/sampling-standard/sampling-standard.service", () => service);

let store: ReturnType<typeof createStore>;
let client: QueryClient;
const slug = "draft-1";
const query = { page: 3, take: 25 };
const replay = { slug, status: "DRAFT", replayed: true };
const version = { expected_version: 4 };
const save: Omit<RequestQCSamplingStandardSaveDTO, "idempotency_key"> = {
    ...version, document_code: "QC-01", revision: "A", basis: "ISO", aql: 1.5, default_level: "II",
    full_inspection_limit: 20, effective_from: "2026-12-05", notes: "Draft",
    ranges: [{ lot_min: 1, lot_max: null, cells: QCInspectionLevel.map((level) => ({ level, ac: 0, sample_size: 2 })) }],
};
const codes = [
    [404, "SAMPLING_STANDARD_NOT_FOUND"],
    [409, "STALE_VERSION"],
    [409, "SAMPLING_STANDARD_DRAFT_EXISTS"],
    [409, "SAMPLING_STANDARD_PUBLISHED"],
    [422, "SAMPLING_STANDARD_INCOMPLETE"],
    [422, "SAMPLING_STANDARD_EFFECTIVE_DATE_PAST"],
] as const;
const lost = new ApiOutcomeUnknownError("network", new TypeError("Lost answer"));
const refusal = (status: number, code: string) => new ApiClientError(status, code, { code });

beforeEach(async () => {
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    store = createStore();
    store.set(currentUserAtom, {
        id: "qc-a", role: "STAFF", email: "qc-a@example.test", status: "ACTIVE",
        permissions: ["qc:sampling-standard:manage"], profile: { first_name: "QC", last_name: null, photo: null },
    });
    for (const mock of Object.values(service)) mock.mockReset();
    service.list.mockResolvedValue({ items: [] });
    service.detail.mockResolvedValue({ slug });
    await Promise.all([client.query(queries.list(query)), client.query(queries.draftProbe()), client.query(queries.detail(slug))]);
});
afterEach(() => {
    cleanup();
    client.clear();
    onlineManager.setOnline(true);
});

function wrapper({ children }: { children: ReactNode }) {
    return <Provider store={store}><QueryClientProvider client={client}>{children}</QueryClientProvider></Provider>;
}

const cases = [
    { operation: "create", send: service.create, body: {}, needsSlug: false },
    { operation: "save", send: service.save, body: save, needsSlug: true },
    { operation: "publish", send: service.publish, body: version, needsSlug: true },
    { operation: "delete", send: service.remove, body: version, needsSlug: true },
] as const;
type Operation = typeof cases[number]["operation"];

function useCommands(operation: Operation) {
    const slot = hooks.useSamplingStandardAttemptSlot();
    const create = hooks.useActionSamplingStandardCreate({ slot, query });
    const edit = hooks.useFormSamplingStandardSave({ slot, slug });
    const publish = hooks.useActionSamplingStandardPublish({ slot, slug });
    const remove = hooks.useActionSamplingStandardDelete({ slot, slug });
    const commands = {
        create: { ...create, submit: () => create.submit() },
        save: { ...edit, submit: () => edit.submit(save) },
        publish: { ...publish, submit: () => publish.submit(version) },
        delete: { ...remove, submit: () => remove.submit(version) },
    };
    return { ...commands[operation], slot };
}

describe.each(cases)("$operation", ({ operation, send, body, needsSlug }) => {
    const mount = () => renderHook(() => useCommands(operation), { wrapper }).result;
    type Current = ReturnType<typeof mount>;
    const keyAt = (index: number): string => send.mock.calls[index]?.[needsSlug ? 1 : 0]?.idempotency_key;
    async function loseAnswer(result: Current) {
        send.mockRejectedValueOnce(lost);
        await act(async () => { await expect(result.current.submit()).rejects.toBe(lost); });
        expect(result.current.status).toBe("uncertain");
    }

    it("T19.3 first rejection unlocks the form after acknowledgement", async () => {
        const error = refusal(422, "VALIDATION_ERROR");
        send.mockRejectedValueOnce(error);
        const result = mount();
        await act(async () => { await expect(result.current.submit()).rejects.toBe(error); });
        expect(result.current.status).toBe("failure");
        expect(result.current.firstSendFailure?.error).toBe(error);
        act(() => { expect(result.current.acknowledge(keyAt(0))).toBe(true); });
        expect(result.current.slot.attempt).toBeNull();
        expect(result.current.canResend).toBe(false);
    });

    it("T19.3 lost answer resolves with the original response on replay", async () => {
        const result = mount();
        await loseAnswer(result);
        expect(result.current.canResend).toBe(true);
        send.mockResolvedValueOnce(replay);
        await act(async () => { await expect(result.current.resend()).resolves.toEqual({ sent: true, response: replay }); });
        expect(result.current.status).toBe("success");
        expect(result.current.slot.attempt).toBeNull();
    });

    it("T19.3 identity change before resend sends zero additional requests", async () => {
        const result = mount();
        await loseAnswer(result);
        const guard = send.mock.calls[0]?.at(-1);
        expect(guard()).toBe(true);
        act(() => { store.set(currentUserAtom, null); });
        expect(guard()).toBe(false);
        expect(result.current.slot.attempt).toBeNull();
        await act(async () => { expect((await result.current.resend()).sent).toBe(false); });
        expect(send).toHaveBeenCalledTimes(1);
    });

    it.each(["logout", "batched returning grants"])("T19.3 an offline resend sends no further request after %s", async transition => {
        const result = mount();
        await loseAnswer(result);
        onlineManager.setOnline(false);
        let queued!: Promise<unknown>;
        act(() => { queued = result.current.resend().catch((error: unknown) => error); });
        await waitFor(() => expect(client.getMutationCache().getAll().some((entry) => entry.state.isPaused)).toBe(true));
        act(() => {
            if (transition === "logout") store.set(currentUserAtom, null);
            else {
                const user = store.get(currentUserAtom)!;
                store.set(currentUserAtom, { ...user, permissions: [] });
                store.set(currentUserAtom, user);
            }
        });
        await act(async () => {
            onlineManager.setOnline(true);
            expect(await queued).toBeInstanceOf(ApiOutcomeUnknownError);
        });
        expect(send).toHaveBeenCalledTimes(1);
        expect(result.current.slot.attempt).toBeNull();
    });

    it.each(["failed", "paused"])("T19.3 %s refresh preserves the commit and reports stale data", async (mode) => {
        const result = mount();
        send.mockImplementationOnce(async () => {
            if (mode === "paused") onlineManager.setOnline(false);
            else {
                service.list.mockRejectedValue(new Error("List unavailable"));
                service.detail.mockRejectedValue(new Error("Detail unavailable"));
            }
            return replay;
        });
        await act(async () => { await expect(result.current.submit()).resolves.toEqual({ sent: true, response: replay }); });
        await waitFor(() => expect(result.current.status).toBe("refresh-failed"));
        expect(result.current.slot.committedKey).toBe(keyAt(0));
        expect(send).toHaveBeenCalledTimes(1);
    });

    it("T19.3 confirmed write invalidates other sampling standard reads", async () => {
        const oldPage = queries.list({ page: 9 }).queryKey;
        client.setQueryData(oldPage, { items: [], total: 0, page: 9, take: 25, query: { page: 9, take: 25 } });
        send.mockResolvedValueOnce(replay);
        const result = mount();
        await act(async () => { await result.current.submit(); });
        expect(client.getQueryState(oldPage)?.isInvalidated).toBe(true);
    });

    it("T19.4 attempt stores exactly the six post-replay codes", async () => {
        const result = mount();
        await loseAnswer(result);
        expect([...(result.current.attempt?.postReplayCodes ?? [])].sort()).toEqual(codes.map(([, code]) => code).sort());
    });

    it.each(codes)("T19.4 resend with %i %s is a confirmed failure", async (status, code) => {
        const result = mount();
        await loseAnswer(result);
        const error = refusal(status, code);
        send.mockRejectedValueOnce(error);
        await act(async () => { await expect(result.current.resend()).rejects.toBe(error); });
        expect(result.current.postReplayRejection).toMatchObject({ key: keyAt(0), error });
        expect(result.current.status).toBe("failure");
        act(() => { expect(result.current.acknowledge(keyAt(0))).toBe(true); });
        expect(result.current.slot.attempt).toBeNull();
    });

    it.each([
        [404, "NOT_FOUND"], [422, "VALIDATION_ERROR"], [429, "RATE_LIMITED"],
        [401, "UNAUTHORIZED"], [403, "FORBIDDEN"], [409, "IDEMPOTENCY_CONFLICT"],
    ] as const)("T19.5 resend with %i %s keeps the uncertain key and payload", async (status, code) => {
        const result = mount();
        await loseAnswer(result);
        const first = result.current.slot.attempt!;
        const error = refusal(status, code);
        send.mockRejectedValueOnce(error);
        await act(async () => { await expect(result.current.resend()).rejects.toBe(error); });
        expect(result.current.status).toBe("uncertain");
        expect(result.current.slot.attempt).toMatchObject({ key: first.key, payload: first.payload, target: first.target });
        expect(result.current.postReplayRejection).toBeNull();
        expect(result.current.acknowledge(first.key)).toBe(false);
        if (status === 401 || status === 403) expect(result.current.canResend).toBe(false);
        if (status === 422 || status === 429) expect(result.current.canResend).toBe(true);
    });

    it("T19.6 resend preserves the original slug, key and request fields", async () => {
        const result = mount();
        await loseAnswer(result);
        send.mockResolvedValueOnce(replay);
        await act(async () => { await result.current.resend(); });
        const key = keyAt(0);
        expect(key).toMatch(/^[0-9a-f-]{36}$/i);
        const expected = [...(needsSlug ? [slug] : []), { ...body, idempotency_key: key }, expect.any(Function)];
        expect(send.mock.calls).toEqual([expected, expected]);
    });

    it.each(["success", "first rejection", "replay rejection"])("T19.6 new attempt after %s gets a new key", async (previous) => {
        const result = mount();
        if (previous === "success") {
            send.mockResolvedValueOnce(replay);
            await act(async () => { await result.current.submit(); });
        } else {
            if (previous === "replay rejection") await loseAnswer(result);
            const reject = previous === "replay rejection" ? result.current.resend : result.current.submit;
            const error = refusal(409, "STALE_VERSION");
            send.mockRejectedValueOnce(error);
            await act(async () => { await expect(reject()).rejects.toBe(error); });
            act(() => { expect(result.current.acknowledge(keyAt(0))).toBe(true); });
        }
        send.mockResolvedValueOnce(replay);
        await act(async () => { expect((await result.current.submit()).sent).toBe(true); });
        const nextKey = keyAt(send.mock.calls.length - 1);
        expect(nextKey).toMatch(/^[0-9a-f-]{36}$/i);
        expect(nextKey).not.toBe(keyAt(0));
    });
});

it.each(["published", "deleted"])("T19.6 create replay loads the original slug after the draft was %s", async (change) => {
    const result = renderHook(() => useCommands("create"), { wrapper }).result;
    service.create.mockRejectedValueOnce(lost);
    await act(async () => { await expect(result.current.submit()).rejects.toBe(lost); });

    const missing = refusal(404, "SAMPLING_STANDARD_NOT_FOUND");
    if (change === "published") service.detail.mockResolvedValueOnce({ slug, status: "PUBLISHED" });
    else service.detail.mockRejectedValueOnce(missing);
    service.create.mockResolvedValueOnce(replay);
    const readCount = service.detail.mock.calls.length;

    await act(async () => {
        const answer = await result.current.resend();
        expect(answer).toEqual({ sent: true, response: replay });
        if (!answer.sent) throw new Error("Expected the create replay");
        const read = client.query({ ...queries.detail(answer.response.slug), staleTime: 30_000 });
        if (change === "published") await expect(read).resolves.toEqual({ slug, status: "PUBLISHED" });
        else await expect(read).rejects.toBe(missing);
    });
    expect(service.detail.mock.calls.slice(readCount)).toEqual([[slug]]);
    expect(service.create.mock.calls).toEqual([
        [{ idempotency_key: expect.any(String) }, expect.any(Function)],
        [{ idempotency_key: service.create.mock.calls[0]?.[0].idempotency_key }, expect.any(Function)],
    ]);
});
