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
import { qcIncomingKeys } from "@/features/qc/incoming/incoming.queries";

const service = vi.hoisted(() => ({
    list: vi.fn(), detail: vi.fn(), isoMatrix: vi.fn(), create: vi.fn(), save: vi.fn(), publish: vi.fn(), remove: vi.fn(),
    setDefault: vi.fn(), setSpecialDefault: vi.fn(), archive: vi.fn(), restore: vi.fn(),
}));
vi.mock("@/features/qc/sampling-standard/sampling-standard.service", () => service);

let store: ReturnType<typeof createStore>;
let client: QueryClient;
const slug = "draft-1";
const query = { page: 3, take: 25 };
const replay = { slug, status: "DRAFT", replayed: true };
const version = { expected_version: 4 };
const create = { name: "Kritis AQL 1,0", aql: 1 as const, default_level: "II" as const };
const save: Omit<RequestQCSamplingStandardSaveDTO, "idempotency_key"> = {
    ...version, name: "Umum AQL 4,0", document_code: "QC-01", revision: "A", basis: "ISO", aql: 1.5, default_level: "II",
    full_inspection_limit: 20, notes: "Draft",
    ranges: [{ lot_min: 1, lot_max: null, cells: QCInspectionLevel.map((level) => ({ level, ac: 0, sample_size: 2 })) }],
};
// docs/modules/qc/sampling-standard-simplify/flow.md → Post-replay codes, one list per write.
type Code = readonly [status: number, code: string];
const found: Code[] = [[404, "SAMPLING_STANDARD_NOT_FOUND"], [409, "STALE_VERSION"]];
const postReplay: Record<Operation, readonly Code[]> = {
    create: [[409, "SAMPLING_STANDARD_DRAFT_EXISTS"], [409, "SAMPLING_STANDARD_NAME_TAKEN"]],
    save: [...found, [409, "SAMPLING_STANDARD_PUBLISHED"], [409, "SAMPLING_STANDARD_NAME_TAKEN"]],
    publish: [...found, [409, "SAMPLING_STANDARD_PUBLISHED"], [422, "SAMPLING_STANDARD_INCOMPLETE"]],
    delete: [...found, [409, "SAMPLING_STANDARD_PUBLISHED"]],
    "set-default": [...found, [409, "SAMPLING_STANDARD_NOT_PUBLISHED"]],
    // special-test ui.md: the mark "Default Uji Khusus" moves with the post-replay codes of set-default.
    "set-special-default": [...found, [409, "SAMPLING_STANDARD_NOT_PUBLISHED"]],
    archive: [...found, [409, "SAMPLING_STANDARD_NOT_PUBLISHED"], [409, "SAMPLING_STANDARD_IS_DEFAULT"], [409, "SAMPLING_STANDARD_IS_SPECIAL_DEFAULT"]],
    restore: [...found, [409, "SAMPLING_STANDARD_NOT_ARCHIVED"]],
};
const lost = new ApiOutcomeUnknownError("network", new TypeError("Lost answer"));
const refusal = (status: number, code: string) => new ApiClientError(status, code, { code });

beforeEach(async () => {
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    store = createStore();
    store.set(currentUserAtom, {
        id: "qc-a", role: "STAFF", email: "qc-a@example.test", status: "ACTIVE",
        permissions: ["qc:sampling-standard:read", "qc:sampling-standard:write", "qc:sampling-standard:publish"],
        profile: { first_name: "QC", last_name: null, photo: null },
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
    { operation: "create", send: service.create, body: create, needsSlug: false },
    { operation: "save", send: service.save, body: save, needsSlug: true },
    { operation: "publish", send: service.publish, body: version, needsSlug: true },
    { operation: "delete", send: service.remove, body: version, needsSlug: true },
    { operation: "set-default", send: service.setDefault, body: version, needsSlug: true },
    { operation: "set-special-default", send: service.setSpecialDefault, body: version, needsSlug: true },
    { operation: "archive", send: service.archive, body: version, needsSlug: true },
    { operation: "restore", send: service.restore, body: version, needsSlug: true },
] as const;
type Operation = typeof cases[number]["operation"];

function useCommands(operation: Operation) {
    const slot = hooks.useSamplingStandardAttemptSlot();
    const created = hooks.useActionSamplingStandardCreate({ slot, query });
    const edit = hooks.useFormSamplingStandardSave({ slot, slug });
    const publish = hooks.useActionSamplingStandardPublish({ slot, slug });
    const remove = hooks.useActionSamplingStandardDelete({ slot, slug });
    const setDefault = hooks.useActionSamplingStandardSetDefault({ slot, slug });
    const setSpecialDefault = hooks.useActionSamplingStandardSetSpecialDefault({ slot, slug });
    const archive = hooks.useActionSamplingStandardArchive({ slot, slug });
    const restore = hooks.useActionSamplingStandardRestore({ slot, slug });
    const commands = {
        create: { ...created, submit: () => created.submit(create) },
        save: { ...edit, submit: () => edit.submit(save) },
        publish: { ...publish, submit: () => publish.submit(version) },
        delete: { ...remove, submit: () => remove.submit(version) },
        "set-default": { ...setDefault, submit: () => setDefault.submit(version) },
        "set-special-default": { ...setSpecialDefault, submit: () => setSpecialDefault.submit(version) },
        archive: { ...archive, submit: () => archive.submit(version) },
        restore: { ...restore, submit: () => restore.submit(version) },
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

    it("T42.1 only a confirmed publish or default move invalidates the cached Incoming details and plans (BR11, special-test BR5)", async () => {
        const incomingDetail = qcIncomingKeys.detail("incoming-1");
        const visualPlans = qcIncomingKeys.samplingPlans("incoming-1", "A", "kritis", "VISUAL");
        const specialPlans = qcIncomingKeys.samplingPlans("incoming-1", "A", "kritis", "SPECIAL");
        for (const key of [incomingDetail, visualPlans, specialPlans]) client.setQueryData(key, { slug: "incoming-1" });
        send.mockResolvedValueOnce(replay);
        const result = mount();
        await act(async () => { await result.current.submit(); });
        const moves = operation === "publish" || operation === "set-default" || operation === "set-special-default";
        expect([incomingDetail, visualPlans, specialPlans].map((key) => client.getQueryState(key)?.isInvalidated)).toEqual([moves, moves, moves]);
    });

    it("T16 attempt stores exactly the post-replay codes of its write (flow.md)", async () => {
        const result = mount();
        await loseAnswer(result);
        expect([...(result.current.attempt?.postReplayCodes ?? [])].sort())
            .toEqual(postReplay[operation].map(([, code]) => code).sort());
    });

    it.each(postReplay[operation])("T19.4 resend with %i %s is a confirmed failure", async (status, code) => {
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
        [422, "SAMPLING_STANDARD_EFFECTIVE_DATE_PAST"],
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
        expect(result.current.replayUnavailable).toBe(false);
        expect(result.current.acknowledge(first.key)).toBe(false);
        if (status === 401 || status === 403) expect(result.current.canResend).toBe(false);
        if (status === 422 || status === 429) expect(result.current.canResend).toBe(true);
    });

    it("T16 AC32 resend answered IDEMPOTENCY_REPLAY_UNAVAILABLE stays uncertain and asks for a page reload", async () => {
        const result = mount();
        await loseAnswer(result);
        const first = result.current.slot.attempt!;
        const error = refusal(409, "IDEMPOTENCY_REPLAY_UNAVAILABLE");
        send.mockRejectedValueOnce(error);
        await act(async () => { await expect(result.current.resend()).rejects.toBe(error); });
        expect(result.current.status).toBe("uncertain");
        expect(result.current.replayUnavailable).toBe(true);
        expect(result.current.canResend).toBe(false);
        expect(result.current.postReplayRejection).toBeNull();
        expect(result.current.acknowledge(first.key)).toBe(false);
        expect(result.current.slot.attempt).toMatchObject({ key: first.key, payload: first.payload, phase: "uncertain" });
        await act(async () => { expect(await result.current.submit()).toEqual({ sent: false, reason: "blocked" }); });
        expect(send).toHaveBeenCalledTimes(2);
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
            const [status, code] = postReplay[operation][0]!;
            const error = refusal(status, code);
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

it("T19.6 create replay reuses the original key and returns the original slug", async () => {
    const result = renderHook(() => useCommands("create"), { wrapper }).result;
    service.create.mockRejectedValueOnce(lost);
    await act(async () => { await expect(result.current.submit()).rejects.toBe(lost); });

    service.create.mockResolvedValueOnce(replay);

    await act(async () => {
        const answer = await result.current.resend();
        expect(answer).toEqual({ sent: true, response: replay });
    });
    expect(service.create.mock.calls).toEqual([
        [{ ...create, idempotency_key: expect.any(String) }, expect.any(Function)],
        [{ ...create, idempotency_key: service.create.mock.calls[0]?.[0].idempotency_key }, expect.any(Function)],
    ]);
});

it("T16 FS10 one key per open of the create dialog: a refused name and a reopen with the same body send a new key", async () => {
    const result = renderHook(() => hooks.useActionSamplingStandardCreate({ slot: hooks.useSamplingStandardAttemptSlot(), query }), { wrapper }).result;
    const taken = refusal(409, "SAMPLING_STANDARD_NAME_TAKEN");
    service.create.mockRejectedValueOnce(taken).mockResolvedValueOnce(replay);
    await act(async () => { await expect(result.current.submit(create)).rejects.toBe(taken); });
    const first = service.create.mock.calls[0]![0].idempotency_key;
    act(() => { expect(result.current.acknowledge(first)).toBe(true); });
    await act(async () => { expect((await result.current.submit(create)).sent).toBe(true); });
    expect(service.create.mock.calls).toEqual([
        [{ ...create, idempotency_key: first }, expect.any(Function)],
        [{ ...create, idempotency_key: expect.not.stringMatching(first) }, expect.any(Function)],
    ]);
});

describe("special-test set-special-default", () => {
    const special = (marked: string) => ({ slug, status: "PUBLISHED", is_special_default: marked === slug, special_default_slug: marked });

    it("a replay success reads the detail again, so a replay of A after the mark moved to B shows B (ui.md → Lost answer)", async () => {
        const result = renderHook(() => useCommands("set-special-default"), { wrapper }).result;
        service.setSpecialDefault.mockRejectedValueOnce(lost);
        await act(async () => { await expect(result.current.submit()).rejects.toBe(lost); });
        // The replay answers the stored result of the first send: A held the mark then. Another publisher moved it to B since.
        service.setSpecialDefault.mockResolvedValueOnce({ ...special(slug), replayed: true });
        service.detail.mockResolvedValue(special("standard-b"));
        const readsBefore = service.detail.mock.calls.length;

        await act(async () => { expect((await result.current.resend()).sent).toBe(true); });

        await waitFor(() => expect(client.getQueryData(queries.detail(slug).queryKey)).toEqual(special("standard-b")));
        expect(service.detail.mock.calls.slice(readsBefore)).toEqual([[slug]]);
        expect(result.current.status).toBe("success");
    });
});

describe("T16 reads for the edit form and the version choice", () => {
    it("BR6 the ISO matrix reader fetches each AQL value once through the query cache", async () => {
        const matrix = { aql: 1, ranges: [] };
        service.isoMatrix.mockResolvedValue(matrix);
        const read = renderHook(() => hooks.useSamplingStandardIsoMatrix(), { wrapper }).result.current;
        await expect(read(1)).resolves.toEqual(matrix);
        await expect(read(1)).resolves.toEqual(matrix);
        expect(service.isoMatrix.mock.calls).toEqual([[1]]);
    });

    it("the published search sends no request while the combobox is closed", async () => {
        const before = service.list.mock.calls.length;
        const { result } = renderHook(() => hooks.useSamplingStandardPublishedSearch("kritis", false), { wrapper });
        await waitFor(() => expect(result.current.fetchStatus).toBe("idle"));
        expect(result.current.status).toBe("pending");
        expect(service.list.mock.calls).toHaveLength(before);
    });

    it("the published search reads PUBLISHED versions by name while the combobox is open", async () => {
        const items = [{ slug: "kritis", name: "Kritis AQL 1,0", is_default: false }];
        service.list.mockResolvedValueOnce({ items, total: 1, page: 1, take: 25 });
        const { result } = renderHook(() => hooks.useSamplingStandardPublishedSearch("kritis", true), { wrapper });
        await waitFor(() => expect(result.current.isSuccess).toBe(true));
        expect(service.list).toHaveBeenLastCalledWith({ status: "PUBLISHED", search: "kritis", page: 1, take: 25 });
        expect(result.current.data?.pages[0]?.items).toEqual(items);
        expect(result.current.hasNextPage).toBe(false);
    });
});
