/** @vitest-environment jsdom */
import { fireEvent, render, screen, within } from "@testing-library/react";
import { Provider as JotaiProvider } from "jotai";
import { createStore } from "jotai/vanilla";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ResponseProdevProjectionDTO } from "@erp/shared/prodev/projection.schema";
import { currentUserAtom } from "@/features/auth/auth.store";
import type { AuthUser } from "@/features/auth/auth.schema";
import { PERMISSIONS } from "@/shared/permissions";

globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };

const hooks = vi.hoisted(() => ({
    setSearch: vi.fn(),
    setStatus: vi.fn(),
    setPage: vi.fn(),
    setPageSize: vi.fn(),
    onSort: vi.fn(),
    refetch: vi.fn(),
    query: { data: [] as unknown[], meta: { total: 0 } as { total: number } | undefined, isLoading: false, isFetching: false, isError: false },
    table: { status: undefined as string | undefined, page: 1, take: 25 },
}));

vi.mock("@tanstack/react-router", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@tanstack/react-router")>();
    return {
        ...actual,
        // reason: the real Link needs a router context; the test checks only the target URL.
        Link: ({ to, params, children, ...rest }: { to: string; params?: { id: string }; children: ReactNode }) => (
            <a href={params ? to.replace("$id", params.id) : to} {...rest}>{children}</a>
        ),
    };
});

vi.mock("@/features/prodev/use.projection", () => ({
    useProdevTableState: () => ({
        search: "",
        setSearch: hooks.setSearch,
        status: hooks.table.status,
        setStatus: hooks.setStatus,
        sortBy: "created_at",
        sortOrder: "desc",
        onSort: hooks.onSort,
        setPage: hooks.setPage,
        setPageSize: hooks.setPageSize,
        queryParams: { page: hooks.table.page, take: hooks.table.take, sortBy: "created_at", sortOrder: "desc", status: hooks.table.status },
    }),
    useProdevProjectionQuery: () => ({ ...hooks.query, refetch: hooks.refetch }),
}));

import { ProdevProjectionList } from "@/features/prodev/components/list";

const ID_A = "0b9e4a52-1f0c-4a6e-8b7e-2f5d3c1a9e10";
const ID_B = "1c0f5b63-2a1d-4b7f-9c8f-3a6e4d2b0f21";

function projection(overrides: Partial<ResponseProdevProjectionDTO> = {}): ResponseProdevProjectionDTO {
    return {
        id: ID_A,
        group_id: "g1",
        group_name: "Grup Aurora",
        reference_group_id: "r1",
        reference_group_name: "Grup Referensi Satu",
        launch_month: 2,
        launch_year: 2027,
        horizon: 3,
        status: "OPEN",
        group_adopted: false,
        version: 1,
        member_count: 4,
        work_order_count: 0,
        draft_work_order_count: 0,
        has_forecast: false,
        finished_at: null,
        finished_by: null,
        created_by: "Mika",
        updated_by: null,
        created_at: new Date("2026-11-01T03:00:00Z"),
        updated_at: new Date("2026-11-02T03:00:00Z"),
        ...overrides,
    };
}

function makeUser(permissions: string[]): AuthUser {
    return {
        id: "u1",
        email: "a@b.com",
        status: "ACTIVE",
        role: "STAFF",
        permissions,
        profile: { first_name: "Mika", last_name: null, photo: null },
    };
}

function renderList(permissions: string[], props: { onCreate?: () => void } = {}) {
    const store = createStore();
    store.set(currentUserAtom, makeUser(permissions));
    return render(
        <JotaiProvider store={store}>
            <ProdevProjectionList {...props} />
        </JotaiProvider>,
    );
}

beforeEach(() => {
    vi.clearAllMocks();
    hooks.query = { data: [], meta: { total: 0 }, isLoading: false, isFetching: false, isError: false };
    hooks.table = { status: undefined, page: 1, take: 25 };
});

describe("prodev projection list", () => {
    it("renders one row per projection with its columns and a link to the detail", () => {
        hooks.query.data = [
            projection(),
            projection({ id: ID_B, group_name: "Grup Borealis", status: "FINISHED", launch_month: 8, launch_year: 2026, horizon: 12, member_count: 1 }),
        ];
        hooks.query.meta = { total: 2 };

        renderList([PERMISSIONS.prodev.read]);

        for (const header of ["Grup", "Referensi", "Launch", "Horizon", "Jumlah FG", "Status", "Diubah"]) {
            expect(screen.getByRole("columnheader", { name: new RegExp(header, "i") })).toBeDefined();
        }
        const rowA = screen.getByRole("row", { name: /Grup Aurora/ });
        expect(within(rowA).getByText("Grup Referensi Satu")).toBeDefined();
        expect(within(rowA).getByText("Feb 2027")).toBeDefined();
        expect(within(rowA).getByText("3 bulan")).toBeDefined();
        expect(within(rowA).getByText("4")).toBeDefined();
        expect(within(rowA).getByText("Open")).toBeDefined();
        expect(within(rowA).getByRole("link", { name: "Grup Aurora" }).getAttribute("href")).toBe(`/prodev/${ID_A}`);
        const rowB = screen.getByRole("row", { name: /Grup Borealis/ });
        expect(within(rowB).getByText("Agu 2026")).toBeDefined();
        expect(within(rowB).getByText("12 bulan")).toBeDefined();
        expect(within(rowB).getByText("Selesai")).toBeDefined();
        expect(within(rowB).getByRole("link", { name: "Grup Borealis" }).getAttribute("href")).toBe(`/prodev/${ID_B}`);
    });

    it("pages on the server: the footer shows the page and the total from the response", () => {
        hooks.table = { status: undefined, page: 2, take: 20 };
        hooks.query.data = [projection()];
        hooks.query.meta = { total: 45 };

        renderList([PERMISSIONS.prodev.read]);

        expect(screen.getByText("45")).toBeDefined();
        expect(screen.getByText(/Menampilkan/)).toBeDefined();
        expect(screen.getByText("/").parentElement?.textContent).toMatch(/2\s*\/\s*3/);
    });

    it("offers 500 rows and requests the selected page size", () => {
        hooks.query.data = [projection()];
        hooks.query.meta = { total: 600 };
        renderList([PERMISSIONS.prodev.read]);
        fireEvent.keyDown(screen.getByRole("combobox"), { key: "ArrowDown" });
        expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual(["10", "25", "50", "100", "250", "500"]);
        fireEvent.click(screen.getByRole("option", { name: "500" }));
        expect(hooks.setPageSize).toHaveBeenCalledWith(500);
    });

    it("sends the status filter and the search text to the table state", () => {
        hooks.query.data = [projection()];
        hooks.query.meta = { total: 1 };

        renderList([PERMISSIONS.prodev.read]);
        fireEvent.click(screen.getByRole("button", { name: "Open" }));
        fireEvent.click(screen.getByRole("button", { name: "Selesai" }));
        fireEvent.click(screen.getByRole("button", { name: "Semua" }));
        fireEvent.change(screen.getByRole("textbox", { name: "Cari grup" }), { target: { value: "aurora" } });

        expect(hooks.setStatus.mock.calls).toEqual([["OPEN"], ["FINISHED"], [undefined]]);
        expect(hooks.setSearch).toHaveBeenCalledWith("aurora");
    });

    it("marks the active status filter with aria-pressed", () => {
        hooks.table.status = "OPEN";
        hooks.query.data = [projection()];
        hooks.query.meta = { total: 1 };

        renderList([PERMISSIONS.prodev.read]);

        expect(screen.getByRole("button", { name: "Open" }).getAttribute("aria-pressed")).toBe("true");
        expect(screen.getByRole("button", { name: "Semua" }).getAttribute("aria-pressed")).toBe("false");
    });

    it("shows the empty state with the create action only for prodev:manage", () => {
        const onCreate = vi.fn();
        const { unmount } = renderList([PERMISSIONS.prodev.read, PERMISSIONS.prodev.manage], { onCreate });

        expect(screen.getByText("Belum ada Proyeksi")).toBeDefined();
        const buttons = screen.getAllByRole("button", { name: "Tambah Proyeksi" });
        expect(buttons.length).toBeGreaterThan(0);
        fireEvent.click(buttons[0]!);
        expect(onCreate).toHaveBeenCalledTimes(1);
        unmount();

        renderList([PERMISSIONS.prodev.read], { onCreate });

        expect(screen.getByText("Belum ada Proyeksi")).toBeDefined();
        expect(screen.queryByRole("button", { name: "Tambah Proyeksi" })).toBeNull();
    });

    it("hides the create action without prodev:manage even when rows exist", () => {
        hooks.query.data = [projection()];
        hooks.query.meta = { total: 1 };

        renderList([PERMISSIONS.prodev.read], { onCreate: vi.fn() });

        expect(screen.queryByRole("button", { name: "Tambah Proyeksi" })).toBeNull();
    });

    it("shows a skeleton while loading and no rows or empty message", () => {
        hooks.query.isLoading = true;

        const { container } = renderList([PERMISSIONS.prodev.read]);

        expect(container.querySelector('[data-slot="skeleton"]')).not.toBeNull();
        expect(screen.queryByText("Belum ada Proyeksi")).toBeNull();
    });

    it("shows an error state with a retry that refetches", () => {
        hooks.query.isError = true;

        renderList([PERMISSIONS.prodev.read]);

        expect(screen.getByText("Proyeksi gagal dimuat")).toBeDefined();
        fireEvent.click(screen.getByRole("button", { name: "Coba lagi" }));
        expect(hooks.refetch).toHaveBeenCalledTimes(1);
    });
});
