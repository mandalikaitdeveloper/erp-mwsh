/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider, onlineManager } from "@tanstack/react-query";
import { Provider as JotaiProvider } from "jotai";
import { createStore } from "jotai/vanilla";
import type { ReactNode } from "react";
import { ApiClientError, ApiOutcomeUnknownError } from "@/lib/api";
import { errorAtom, notificationAtom } from "@/shared/store";
import { currentUserAtom } from "@/features/auth/auth.store";

vi.mock("@/features/master/unit/unit.service", () => ({
    list: vi.fn(),
    detail: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    deleteUnit: vi.fn(),
    bulkDelete: vi.fn(),
}));

import * as unitService from "@/features/master/unit/unit.service";
import { useInventoryUnit, useFormInventoryUnit, useActionInventoryUnit } from "@/features/master/unit/use.unit";

const listMock = vi.mocked(unitService.list);
const createMock = vi.mocked(unitService.create);
const updateMock = vi.mocked(unitService.update);
const deleteMock = vi.mocked(unitService.deleteUnit);
const bulkDeleteMock = vi.mocked(unitService.bulkDelete);

function makeWrapper() {
    const store = createStore();
    const qc = new QueryClient({
        defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    vi.spyOn(qc, "invalidateQueries");
    const wrapper = ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={qc}>
            <JotaiProvider store={store}>{children}</JotaiProvider>
        </QueryClientProvider>
    );
    return { store, wrapper, qc };
}

afterEach(() => {
    vi.clearAllMocks();
    listMock.mockReset();
    createMock.mockReset();
    updateMock.mockReset();
    onlineManager.setOnline(true);
});

describe("useInventoryUnit", () => {
    it("fetches list when params provided", async () => {
        const { wrapper } = makeWrapper();
        listMock.mockResolvedValueOnce({
            items: [{ id: 1, name: "Kilogram", slug: "kilogram" }],
            total: 1,
            page: 1,
            take: 25,
            query: { take: 25 },
        });

        const { result } = renderHook(() => useInventoryUnit({ take: 25 }), { wrapper });

        await waitFor(() => {
            expect(result.current.units?.items).toHaveLength(1);
        });
        expect(listMock).toHaveBeenCalledWith({ take: 25 });
    });
});

const nameTaken = () =>
    new ApiClientError(409, "Nama unit sudah ada", {
        code: "UNIT_NAME_TAKEN",
        message: "Nama unit sudah ada",
        details: [{ path: ["name"], message: "Nama unit sudah ada" }],
    });
const lostAnswer = () => new ApiOutcomeUnknownError("network", new TypeError("Failed to fetch"));
const authUser = (id: string) => ({ id, email: `${id}@b.com`, status: "ACTIVE" as const, role: "STAFF", permissions: [], profile: { first_name: "Mika", last_name: null, photo: null } });
const created = { id: 1, name: "Box", slug: "box" };

describe("useInventoryUnit refetch result", () => {
    const page = { items: [], total: 0, page: 1, take: 25, query: { take: 25 } };

    it("resolves true when the list refetch succeeds and false when it fails (the list notice clears only on true)", async () => {
        const { wrapper } = makeWrapper();
        listMock.mockResolvedValueOnce(page);
        const { result } = renderHook(() => useInventoryUnit({ take: 25 }), { wrapper });
        await waitFor(() => expect(result.current.units).toBeDefined());

        listMock.mockResolvedValueOnce(page);
        let ok: boolean | undefined;
        await act(async () => {
            ok = await result.current.refetch();
        });
        expect(ok).toBe(true);

        listMock.mockRejectedValueOnce(new Error("refresh failed"));
        await act(async () => {
            ok = await result.current.refetch();
        });
        expect(ok).toBe(false);
    });
});

describe("useFormInventoryUnit", () => {
    it("create sends the payload, shows the toast, and invalidates query with type all", async () => {
        const { wrapper, qc, store } = makeWrapper();
        createMock.mockResolvedValueOnce(created);
        const { result } = renderHook(() => useFormInventoryUnit(), { wrapper });

        let outcome: Awaited<ReturnType<typeof result.current.create>> | undefined;
        await act(async () => {
            outcome = await result.current.create({ name: "Box" });
        });

        expect(outcome).toEqual({ sent: true, response: created });
        expect(createMock.mock.calls).toEqual([[{ name: "Box" }, expect.any(Function)]]);
        expect(store.get(notificationAtom)).toMatchObject({ title: "Tambah Unit" });
        expect(qc.invalidateQueries).toHaveBeenCalledWith({ queryKey: ["inventory.unit"], type: "all" });
    });

    it("update sends the id and body, shows the toast, and invalidates query with type all", async () => {
        const { wrapper, qc, store } = makeWrapper();
        updateMock.mockResolvedValueOnce({ id: 1, name: "Gram", slug: "gram" });
        const { result } = renderHook(() => useFormInventoryUnit(), { wrapper });

        await act(async () => {
            await result.current.update(1, { name: "Gram" });
        });

        expect(updateMock.mock.calls).toEqual([[1, { name: "Gram" }, expect.any(Function)]]);
        expect(store.get(notificationAtom)).toMatchObject({ title: "Ubah Unit" });
        expect(qc.invalidateQueries).toHaveBeenCalledWith({ queryKey: ["inventory.unit"], type: "all" });
    });

    it("a lost answer is uncertain and sets no error toast", async () => {
        const { wrapper, store } = makeWrapper();
        createMock.mockRejectedValueOnce(lostAnswer());
        const { result } = renderHook(() => useFormInventoryUnit(), { wrapper });

        await act(async () => {
            await expect(result.current.create({ name: "Box" })).rejects.toBeInstanceOf(ApiOutcomeUnknownError);
        });

        expect(result.current.status).toBe("uncertain");
        expect(result.current.canResend).toBe(true);
        expect(result.current.nameTaken).toBe(false);
        expect(store.get(errorAtom).message).toBe("");
        expect(store.get(notificationAtom).title).toBe("");
    });

    it("Kirim Ulang sends the same payload; a 201 resolves success (AC10)", async () => {
        const { wrapper, qc, store } = makeWrapper();
        createMock.mockRejectedValueOnce(lostAnswer()).mockResolvedValueOnce(created);
        const { result } = renderHook(() => useFormInventoryUnit(), { wrapper });
        await act(async () => {
            await result.current.create({ name: "Box" }).catch(() => undefined);
        });

        await act(async () => {
            await result.current.resend();
        });

        expect(createMock.mock.calls).toEqual([
            [{ name: "Box" }, expect.any(Function)],
            [{ name: "Box" }, expect.any(Function)],
        ]);
        expect(result.current.status).toBe("success");
        expect(result.current.attempt).toBeNull();
        expect(store.get(notificationAtom)).toMatchObject({ title: "Tambah Unit" });
        expect(qc.invalidateQueries).toHaveBeenCalledWith({ queryKey: ["inventory.unit"], type: "all" });
    });

    it("Kirim Ulang of a rename resolves on a 200 with the same id and body", async () => {
        const { wrapper, store } = makeWrapper();
        updateMock.mockRejectedValueOnce(lostAnswer()).mockResolvedValueOnce({ id: 1, name: "Kg", slug: "kg" });
        const { result } = renderHook(() => useFormInventoryUnit(), { wrapper });
        await act(async () => {
            await result.current.update(1, { name: "Kg" }).catch(() => undefined);
        });

        await act(async () => {
            await result.current.resend();
        });

        expect(updateMock.mock.calls).toEqual([
            [1, { name: "Kg" }, expect.any(Function)],
            [1, { name: "Kg" }, expect.any(Function)],
        ]);
        expect(result.current.status).toBe("success");
        expect(store.get(notificationAtom)).toMatchObject({ title: "Ubah Unit" });
    });

    it("a create resend that answers 409 UNIT_NAME_TAKEN stays uncertain with the name-taken flag (AC11 a)", async () => {
        const { wrapper, store } = makeWrapper();
        createMock.mockRejectedValueOnce(lostAnswer()).mockRejectedValueOnce(nameTaken());
        const { result } = renderHook(() => useFormInventoryUnit(), { wrapper });
        await act(async () => {
            await result.current.create({ name: "Box" }).catch(() => undefined);
        });

        await act(async () => {
            await result.current.resend().catch(() => undefined);
        });

        expect(result.current.status).toBe("uncertain");
        expect(result.current.nameTaken).toBe(true);
        expect(result.current.canResend).toBe(true);
        expect(store.get(errorAtom).message).toBe("");
    });

    it("a rename resend that answers 409 UNIT_NAME_TAKEN stays uncertain with the name-taken flag (AC11 c)", async () => {
        const { wrapper } = makeWrapper();
        updateMock.mockRejectedValueOnce(lostAnswer()).mockRejectedValueOnce(nameTaken());
        const { result } = renderHook(() => useFormInventoryUnit(), { wrapper });
        await act(async () => {
            await result.current.update(1, { name: "Kg" }).catch(() => undefined);
        });

        await act(async () => {
            await result.current.resend().catch(() => undefined);
        });

        expect(result.current.status).toBe("uncertain");
        expect(result.current.nameTaken).toBe(true);
    });

    it("a resend that answers 403 stays uncertain and cannot resend again (AC11 d)", async () => {
        const { wrapper } = makeWrapper();
        createMock
            .mockRejectedValueOnce(lostAnswer())
            .mockRejectedValueOnce(new ApiClientError(403, "Forbidden", { code: "FORBIDDEN", message: "Forbidden" }));
        const { result } = renderHook(() => useFormInventoryUnit(), { wrapper });
        await act(async () => {
            await result.current.create({ name: "Box" }).catch(() => undefined);
        });

        await act(async () => {
            await result.current.resend().catch(() => undefined);
        });

        expect(result.current.status).toBe("uncertain");
        expect(result.current.nameTaken).toBe(false);
        expect(result.current.canResend).toBe(false);
    });

    it("a first-send rejection unlocks the form and a new submit sends again", async () => {
        const { wrapper } = makeWrapper();
        createMock.mockRejectedValueOnce(nameTaken()).mockResolvedValueOnce(created);
        const { result } = renderHook(() => useFormInventoryUnit(), { wrapper });

        await act(async () => {
            await expect(result.current.create({ name: "Box" })).rejects.toBeInstanceOf(ApiClientError);
        });

        expect(result.current.attempt).toBeNull();
        expect(result.current.status).toBe("idle");
        expect(result.current.nameTaken).toBe(false);

        await act(async () => {
            await result.current.create({ name: "Box 2" });
        });
        expect(createMock).toHaveBeenCalledTimes(2);
        expect(result.current.status).toBe("success");
    });

    it("a refresh failure after the save keeps the success", async () => {
        const { wrapper, qc, store } = makeWrapper();
        vi.mocked(qc.invalidateQueries).mockImplementation(() => {
            throw new Error("refresh failed");
        });
        createMock.mockResolvedValueOnce(created);
        const { result } = renderHook(() => useFormInventoryUnit(), { wrapper });

        let outcome: Awaited<ReturnType<typeof result.current.create>> | undefined;
        await act(async () => {
            outcome = await result.current.create({ name: "Box" });
        });

        expect(outcome).toEqual({ sent: true, response: created });
        expect(store.get(errorAtom).message).toBe("");
    });

    it("a save followed by a failed list refresh reports not fresh and keeps the success (AC12)", async () => {
        const { wrapper, store } = makeWrapper();
        listMock.mockResolvedValueOnce({ items: [], total: 0, page: 1, take: 25, query: { take: 25 } });
        createMock.mockResolvedValueOnce(created);
        const onRefreshResult = vi.fn();
        const { result } = renderHook(() => ({ list: useInventoryUnit({ take: 25 }), form: useFormInventoryUnit({ onRefreshResult }) }), { wrapper });
        await waitFor(() => expect(result.current.list.units).toBeDefined());
        listMock.mockRejectedValue(new Error("refresh failed"));

        let outcome: Awaited<ReturnType<typeof result.current.form.create>> | undefined;
        await act(async () => {
            outcome = await result.current.form.create({ name: "Box" });
        });

        expect(outcome).toEqual({ sent: true, response: created });
        await waitFor(() => expect(onRefreshResult).toHaveBeenCalledWith(false));
        expect(store.get(notificationAtom)).toMatchObject({ title: "Tambah Unit" });
        expect(store.get(errorAtom).message).toBe("");
    });

    it("a save followed by a good list refresh reports fresh", async () => {
        const { wrapper } = makeWrapper();
        listMock.mockResolvedValue({ items: [], total: 0, page: 1, take: 25, query: { take: 25 } });
        createMock.mockResolvedValueOnce(created);
        const onRefreshResult = vi.fn();
        const { result } = renderHook(() => ({ list: useInventoryUnit({ take: 25 }), form: useFormInventoryUnit({ onRefreshResult }) }), { wrapper });
        await waitFor(() => expect(result.current.list.units).toBeDefined());

        await act(async () => {
            await result.current.form.create({ name: "Box" });
        });

        await waitFor(() => expect(onRefreshResult).toHaveBeenCalledWith(true));
    });

    it.each([
        ["429", new ApiClientError(429, "Terlalu banyak permintaan", { code: "RATE_LIMITED", message: "Terlalu banyak permintaan" })],
        ["a generic 422", new ApiClientError(422, "Data tidak valid", { code: "VALIDATION_ERROR", message: "Data tidak valid" })],
    ])("a resend rejected with %s keeps the outcome uncertain and can resend again (FQ08)", async (_label, rejection) => {
        const { wrapper } = makeWrapper();
        createMock.mockRejectedValueOnce(lostAnswer()).mockRejectedValueOnce(rejection).mockResolvedValueOnce(created);
        const { result } = renderHook(() => useFormInventoryUnit(), { wrapper });
        await act(async () => {
            await result.current.create({ name: "Box" }).catch(() => undefined);
        });
        const attemptKey = result.current.attempt?.key;
        expect(attemptKey).toBeDefined();

        await act(async () => {
            await result.current.resend().catch(() => undefined);
        });

        expect(result.current.status).toBe("uncertain");
        expect(result.current.canResend).toBe(true);
        expect(result.current.nameTaken).toBe(false);
        expect(result.current.attempt?.payload).toEqual({ kind: "create", body: { name: "Box" } });
        expect(result.current.attempt?.key).toBe(attemptKey);

        await act(async () => {
            expect(await result.current.resend()).toEqual({ sent: true, response: created });
        });

        // The client key never goes to the server (BR9): the call list holds the payload and the guard only.
        expect(createMock.mock.calls).toEqual([
            [{ name: "Box" }, expect.any(Function)],
            [{ name: "Box" }, expect.any(Function)],
            [{ name: "Box" }, expect.any(Function)],
        ]);
        expect(result.current.status).toBe("success");
        expect(result.current.attempt).toBeNull();
    });

    it("an identity change before a resend sends zero requests and drops the attempt (FQ08)", async () => {
        const { wrapper, store } = makeWrapper();
        store.set(currentUserAtom, authUser("u1"));
        createMock.mockRejectedValueOnce(lostAnswer()).mockResolvedValueOnce(created);
        const { result } = renderHook(() => useFormInventoryUnit(), { wrapper });
        await act(async () => {
            await result.current.create({ name: "Box" }).catch(() => undefined);
        });

        act(() => store.set(currentUserAtom, authUser("u2")));
        await act(async () => {
            expect(await result.current.resend()).toMatchObject({ sent: false });
        });

        expect(createMock).toHaveBeenCalledTimes(1);
        expect(result.current.attempt).toBeNull();
        expect(result.current.canResend).toBe(false);
    });

    it("an identity change while a send waits offline sends zero requests (FQ08)", async () => {
        const { wrapper, store } = makeWrapper();
        store.set(currentUserAtom, authUser("u1"));
        createMock.mockResolvedValue(created);
        const { result } = renderHook(() => useFormInventoryUnit(), { wrapper });
        onlineManager.setOnline(false);
        try {
            let send: Promise<unknown> | undefined;
            await act(async () => {
                send = result.current.create({ name: "Box" });
                await Promise.resolve();
            });
            act(() => store.set(currentUserAtom, authUser("u2")));
            onlineManager.setOnline(true);
            await act(async () => {
                await send?.catch(() => undefined);
            });

            expect(createMock).not.toHaveBeenCalled();
            expect(result.current.attempt).toBeNull();
        } finally {
            onlineManager.setOnline(true);
        }
    });

    it("a refresh that stays paused after the commit keeps the success and reports not fresh (FQ08)", async () => {
        const { wrapper, store } = makeWrapper();
        listMock.mockResolvedValue({ items: [], total: 0, page: 1, take: 25, query: { take: 25 } });
        const onRefreshResult = vi.fn();
        const { result } = renderHook(() => ({ list: useInventoryUnit({ take: 25 }), form: useFormInventoryUnit({ onRefreshResult }) }), { wrapper });
        await waitFor(() => expect(result.current.list.units).toBeDefined());
        createMock.mockImplementationOnce(async () => {
            onlineManager.setOnline(false);
            return created;
        });
        try {
            let outcome: Awaited<ReturnType<typeof result.current.form.create>> | undefined;
            await act(async () => {
                outcome = await result.current.form.create({ name: "Box" });
            });

            expect(outcome).toEqual({ sent: true, response: created });
            await waitFor(() => expect(onRefreshResult).toHaveBeenCalledWith(false));
            expect(onRefreshResult).not.toHaveBeenCalledWith(true);
            expect(store.get(errorAtom).message).toBe("");
        } finally {
            onlineManager.setOnline(true);
        }
    });

    it("Kirim Ulang that answers 201 followed by a failed list refresh reports not fresh and keeps the success (AC12)", async () => {
        const { wrapper, store } = makeWrapper();
        listMock.mockResolvedValueOnce({ items: [], total: 0, page: 1, take: 25, query: { take: 25 } });
        const onRefreshResult = vi.fn();
        const { result } = renderHook(() => ({ list: useInventoryUnit({ take: 25 }), form: useFormInventoryUnit({ onRefreshResult }) }), { wrapper });
        await waitFor(() => expect(result.current.list.units).toBeDefined());
        createMock.mockRejectedValueOnce(lostAnswer()).mockResolvedValueOnce(created);
        await act(async () => {
            await result.current.form.create({ name: "Box" }).catch(() => undefined);
        });
        listMock.mockRejectedValue(new Error("refresh failed"));

        let outcome: Awaited<ReturnType<typeof result.current.form.resend>> | undefined;
        await act(async () => {
            outcome = await result.current.form.resend();
        });

        expect(outcome).toEqual({ sent: true, response: created });
        await waitFor(() => expect(onRefreshResult).toHaveBeenCalledWith(false));
        expect(store.get(notificationAtom)).toMatchObject({ title: "Tambah Unit" });
        expect(store.get(errorAtom).message).toBe("");
    });

    it("discard drops an uncertain attempt so the user can save again", async () => {
        const { wrapper } = makeWrapper();
        createMock.mockRejectedValueOnce(lostAnswer());
        const { result } = renderHook(() => useFormInventoryUnit(), { wrapper });
        await act(async () => {
            await result.current.create({ name: "Box" }).catch(() => undefined);
        });

        let discarded = false;
        act(() => {
            discarded = result.current.discard();
        });

        expect(discarded).toBe(true);
        expect(result.current.attempt).toBeNull();
        expect(result.current.status).toBe("idle");
    });
});

describe("useActionInventoryUnit", () => {
    it("delete invalidates query with type all", async () => {
        const { wrapper, qc } = makeWrapper();
        deleteMock.mockResolvedValueOnce({ deleted: 1 });

        const { result } = renderHook(() => useActionInventoryUnit(), { wrapper });

        result.current.deleteUnit.mutate(1);

        await waitFor(() => {
            expect(result.current.deleteUnit.isSuccess).toBe(true);
        });

        expect(deleteMock).toHaveBeenCalledWith(1);
        expect(qc.invalidateQueries).toHaveBeenCalledWith({ queryKey: ["inventory.unit"], type: "all" });
    });

    it("bulk deletes and invalidates all unit queries", async () => {
        const { wrapper, qc } = makeWrapper();
        bulkDeleteMock.mockResolvedValueOnce({ deleted: 2 });

        const { result } = renderHook(() => useActionInventoryUnit(), { wrapper });

        result.current.bulkDelete.mutate([1, 2]);

        await waitFor(() => {
            expect(result.current.bulkDelete.isSuccess).toBe(true);
        });

        expect(bulkDeleteMock).toHaveBeenCalledWith([1, 2]);
        expect(qc.invalidateQueries).toHaveBeenCalledWith({ queryKey: ["inventory.unit"], type: "all" });
    });
});
