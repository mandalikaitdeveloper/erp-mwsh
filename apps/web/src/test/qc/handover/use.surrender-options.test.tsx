/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";

const user = (id: string, first: string, last: string | null, email: string) => ({
    id, email, status: "ACTIVE" as const, is_restricted: false,
    role: { id: "99999999-9999-4999-8999-999999999999", slug: "qc", name: "QC", is_system: false },
    profile: { first_name: first, last_name: last, photo: null, phone: null, whatsapp: null },
    created_at: new Date(), updated_at: new Date(),
    can_act_as: false, has_act_as_grant: null,
});

vi.mock("@/features/user/user.service", () => ({
    list: vi.fn(async () => ({
        items: [user("11111111-1111-4111-8111-111111111111", "Dodi", "Saputra", "dodi@example.com"), user("22222222-2222-4222-8222-222222222222", "Eka", null, "eka@example.com")],
        total: 2, page: 1, take: 100, query: {},
    })),
}));

import * as userService from "@/features/user/user.service";
import { useQCSurrenderOptions } from "@/features/qc/handover/use.handover";
import { setupQueryClient } from "../qc.render";

const approvals = [
    { actor: { id: "acc-3", email: "kqc@example.com", name: "Kepala QC" } },
    { actor: { id: "acc-4", email: "krm@example.com", name: "Kepala RM" } },
    { actor: { id: "acc-3", email: "kqc@example.com", name: "Kepala QC" } },
];

afterEach(() => {
    cleanup();
    vi.clearAllMocks();
});

describe("useQCSurrenderOptions", () => {
    it("lists active accounts by account id when the user can read users", async () => {
        const { wrapper } = setupQueryClient();
        const { result } = renderHook(() => useQCSurrenderOptions({ enabled: true, canReadUsers: true, search: "do", selected: "", approvals }), { wrapper });

        await waitFor(() => expect(result.current.options).toHaveLength(2));
        expect(userService.list).toHaveBeenCalledWith({ status: "ACTIVE", search: "do", take: 100 });
        expect(result.current.options).toEqual([
            { value: "11111111-1111-4111-8111-111111111111", label: "Dodi Saputra", description: "dodi@example.com" },
            { value: "22222222-2222-4222-8222-222222222222", label: "Eka", description: "eka@example.com" },
        ]);
    });

    it("falls back to the distinct approval actors of the document without user:read", async () => {
        const { wrapper } = setupQueryClient();
        const { result } = renderHook(() => useQCSurrenderOptions({ enabled: true, canReadUsers: false, search: "", selected: "", approvals }), { wrapper });

        await new Promise((resolve) => setTimeout(resolve, 20));
        expect(userService.list).not.toHaveBeenCalled();
        expect(result.current.options).toEqual([
            { value: "acc-3", label: "Kepala QC", description: "kqc@example.com" },
            { value: "acc-4", label: "Kepala RM", description: "krm@example.com" },
        ]);
    });

    it("sends no request while the dialog is closed", async () => {
        const { wrapper } = setupQueryClient();
        renderHook(() => useQCSurrenderOptions({ enabled: false, canReadUsers: true, search: "", selected: "", approvals: [] }), { wrapper });

        await new Promise((resolve) => setTimeout(resolve, 20));
        expect(userService.list).not.toHaveBeenCalled();
    });

    it("searches the accounts on the server and keeps the chosen officer after a later search", async () => {
        // 101 active accounts: the first page holds 100; account 101 is found only by a search.
        const firstPage = Array.from({ length: 100 }, (_, index) =>
            user(`00000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`, `Akun ${index + 1}`, null, `akun${index + 1}@example.com`));
        const last = user("00000000-0000-4000-8000-000000000101", "Zed", "Petugas", "zed@example.com");
        vi.mocked(userService.list).mockImplementation(async (query) => (query?.search === "zed"
            ? { items: [last], total: 1, page: 1, take: 100, query: {} }
            : { items: firstPage, total: 101, page: 1, take: 100, query: {} }));
        const { wrapper } = setupQueryClient();
        const { result, rerender } = renderHook(
            ({ search, selected }) => useQCSurrenderOptions({ enabled: true, canReadUsers: true, search, selected, approvals }),
            { wrapper, initialProps: { search: "", selected: "" } },
        );
        await waitFor(() => expect(result.current.options).toHaveLength(100));
        expect(result.current.options.some((option) => option.value === last.id)).toBe(false);

        rerender({ search: "zed", selected: "" });
        await waitFor(() => expect(result.current.options.map((option) => option.value)).toEqual([last.id]));
        expect(userService.list).toHaveBeenLastCalledWith({ status: "ACTIVE", search: "zed", take: 100 });

        act(() => result.current.pick(last.id));
        rerender({ search: "", selected: last.id });
        await waitFor(() => expect(result.current.options).toHaveLength(101));
        expect(result.current.options[0]).toEqual({ value: last.id, label: "Zed Petugas", description: "zed@example.com" });
    });
});
