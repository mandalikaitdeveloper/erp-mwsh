import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@/lib/api")>();
    return { ...actual, apiFetch: vi.fn() };
});

import { apiFetch } from "@/lib/api";
import { listRoleOptions, ROLE_OPTIONS_QUERY_KEY, roleOptionQueries, toRoleSelectOptions } from "@/features/user/user.role";

const apiFetchMock = vi.mocked(apiFetch);
afterEach(() => apiFetchMock.mockReset());

const ROLE_ID = "11111111-1111-4111-8111-111111111111";
const option = { id: ROLE_ID, slug: "produksi-staff", name: "Produksi · Staff", is_system: false };

describe("user Role options", () => {
    it("GETs /users/role-options and parses the options", async () => {
        apiFetchMock.mockResolvedValueOnce([option] as never);
        await expect(listRoleOptions()).resolves.toEqual([option]);
        expect(apiFetchMock).toHaveBeenCalledWith("/users/role-options");
    });

    it("rejects a response in the old Position shape", async () => {
        apiFetchMock.mockResolvedValueOnce([{ id: ROLE_ID, name: "Staff", slug: "staff" }] as never);
        await expect(listRoleOptions()).rejects.toThrow();
    });

    it("labels each option with the Role display name", () => {
        expect(toRoleSelectOptions([option])).toEqual([{ value: ROLE_ID, label: "Produksi · Staff" }]);
    });

    it("uses one stable query key", () => {
        expect(roleOptionQueries.options().queryKey).toEqual(["user.role-options"]);
        expect(ROLE_OPTIONS_QUERY_KEY).toEqual(["user.role-options"]);
    });
});
