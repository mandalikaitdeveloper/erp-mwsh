/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { PERMISSIONS } from "@/shared/permissions";
import { makeTable, materialRow, PERIOD, withUser } from "./discontinue.fixtures";

const mocks = vi.hoisted(() => ({ useDiscontinueMaterials: vi.fn(), apiFetch: vi.fn() }));
vi.mock("@/lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/api")>()), apiFetch: mocks.apiFetch }));
vi.mock("@/features/forecast/discontinue/sign-off/use.sign-off", () => ({ useDiscontinueSignOff: () => ({ data: { stage: "DRAFT" } }) }));
vi.mock("@/features/forecast/discontinue/use.discontinue-material", () => ({
    useDiscontinueMaterials: mocks.useDiscontinueMaterials,
    useActionDiscontinueMaterialReport: () => ({ exportCsv: vi.fn(), isPending: false }),
    useActionDiscontinueMaterialPrint: () => ({ printPdf: vi.fn(), isPending: false }),
    useActionDiscontinueWorkOrderSave: () => ({ mutate: vi.fn(), isPending: false, data: undefined }),
}));
vi.mock("@/features/forecast/discontinue/components/material-sign-off", () => ({ MaterialSignOff: () => <div /> }));
vi.mock("@/features/auth/use.auth", () => ({ useAuthQuery: () => ({ user: { id: "u1" } }) }));

import { MaterialTab } from "@/features/forecast/discontinue/components/material-tab";

const MATERIAL_QUERY = { ...PERIOD, page: 1, take: 20, order: "asc" as const };

afterEach(() => vi.resetAllMocks());

describe("Discontinue material Catatan column (BR21, AC26b)", () => {
    it("AC26b: shows the stored note as text without an edit or history control and without a call", () => {
        const note = { text: "Cek MOQ", version: 2, updated_by: "a@b.c", updated_at: new Date() };
        mocks.useDiscontinueMaterials.mockReturnValue({
            data: { items: [materialRow({ note })], total: 1, page: 1, take: 20, query: MATERIAL_QUERY },
            isLoading: false, isError: false, error: null, refetch: vi.fn(),
        });
        const fetchSpy = vi.spyOn(globalThis, "fetch");

        render(withUser([PERMISSIONS.forecastRm.read, PERMISSIONS.forecastRm.adjust], <MaterialTab table={makeTable({ tab: "material", fgQuery: null, materialQuery: MATERIAL_QUERY })} />));

        expect(screen.getByText("Cek MOQ")).toBeTruthy();
        expect(screen.queryByRole("button", { name: "Ubah catatan" })).toBeNull();
        expect(screen.queryByRole("button", { name: "Tambah catatan" })).toBeNull();
        expect(screen.queryByRole("button", { name: "Riwayat catatan" })).toBeNull();
        expect(mocks.apiFetch).not.toHaveBeenCalled();
        expect(fetchSpy).not.toHaveBeenCalled();
        fetchSpy.mockRestore();
    });

    it("AC26b: shows a dash when the row has no note", () => {
        mocks.useDiscontinueMaterials.mockReturnValue({
            data: { items: [materialRow({ note: null })], total: 1, page: 1, take: 20, query: MATERIAL_QUERY },
            isLoading: false, isError: false, error: null, refetch: vi.fn(),
        });

        render(withUser([PERMISSIONS.forecastRm.read], <MaterialTab table={makeTable({ tab: "material", fgQuery: null, materialQuery: MATERIAL_QUERY })} />));

        const column = screen.getAllByRole("columnheader").findIndex((header) => header.textContent?.includes("CATATAN"));
        expect(column).toBeGreaterThanOrEqual(0);
        expect(within(screen.getAllByRole("row")[1]!).getAllByRole("cell")[column]!.textContent).toBe("—");
        expect(screen.queryByRole("button", { name: "Riwayat catatan" })).toBeNull();
    });
});
