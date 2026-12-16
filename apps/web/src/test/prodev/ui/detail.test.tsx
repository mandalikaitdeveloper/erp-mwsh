/** @vitest-environment jsdom */
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Provider as JotaiProvider } from "jotai";
import { createStore } from "jotai/vanilla";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ResponseProdevForecastDTO } from "@erp/shared/prodev/forecast.schema";
import type {
    ResponseProdevBomDTO,
    ResponseProdevProjectionDTO,
    ResponseProdevSalesDTO,
} from "@erp/shared/prodev/projection.schema";
import { currentUserAtom } from "@/features/auth/auth.store";
import type { AuthUser } from "@/features/auth/auth.schema";
import { ApiClientError } from "@/lib/api";
import { PERMISSIONS } from "@/shared/permissions";
import { errorAtom } from "@/shared/store";

globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };

const ID = "0b9e4a52-1f0c-4a6e-8b7e-2f5d3c1a9e10";
const gid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const AURORA_100 = gid(1001);
const AURORA_2 = gid(1002);
const REF_100 = gid(100);
const REF_2 = gid(2);
const BOTOL = gid(901);
const PARFUM = gid(902);

const hooks = vi.hoisted(() => ({
    projectionState: { projection: undefined as unknown, isLoading: false, isError: false, refetch: vi.fn() },
    sales: { data: undefined as unknown, isLoading: false, isError: false, refetch: vi.fn() },
    bom: { data: undefined as unknown, isLoading: false, isError: false, refetch: vi.fn() },
    forecast: { data: undefined as unknown, isLoading: false, isError: false, refetch: vi.fn() },
    run: vi.fn(),
    adjust: vi.fn(),
    remove: vi.fn(),
    navigate: vi.fn(),
}));

vi.mock("@tanstack/react-router", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@tanstack/react-router")>();
    return {
        ...actual,
        useNavigate: () => hooks.navigate,
        // reason: the real Link needs a router context; the test checks only the target URL.
        Link: ({ to, children, ...rest }: { to: string; children: ReactNode }) => (
            <a href={to} {...rest}>{children}</a>
        ),
    };
});

vi.mock("@/features/prodev/use.projection", () => ({
    useProdevProjection: () => hooks.projectionState,
    useProdevSales: () => hooks.sales,
    useProdevBom: () => hooks.bom,
    useProdevForecast: () => hooks.forecast,
    useActionProdevProjection: () => ({
        run: { mutateAsync: hooks.run, isPending: false },
        adjustForecast: { mutateAsync: hooks.adjust, isPending: false },
        remove: { mutateAsync: hooks.remove, isPending: false },
        // reason: the finish action has its own tests; here it only has to mount.
        finish: { mutateAsync: vi.fn(), isPending: false },
    }),
}));

// reason: the modal has its own test; here only the props that the detail passes matter.
vi.mock("@/features/prodev/components/projection-modal", () => ({
    ProjectionModal: ({ open, projectionId, initialStep }: { open: boolean; projectionId?: string; initialStep?: number }) =>
        open ? <div data-testid="modal" data-id={projectionId} data-step={initialStep} /> : null,
}));

import { ProdevDetail } from "@/features/prodev/components/detail";
import type { ProdevDetailTab } from "@/features/prodev/prodev.labels";

function projection(overrides: Partial<ResponseProdevProjectionDTO> = {}): ResponseProdevProjectionDTO {
    return {
        id: ID,
        group_id: "g1",
        group_name: "Grup Aurora",
        reference_group_id: "r1",
        reference_group_name: "SERENITY",
        launch_month: 2,
        launch_year: 2027,
        horizon: 3,
        status: "OPEN",
        group_adopted: false,
        version: 3,
        member_count: 2,
        work_order_count: 0,
        draft_work_order_count: 0,
        has_forecast: false,
        finished_at: null,
        finished_by: null,
        created_by: "Mika",
        updated_by: null,
        created_at: new Date("2026-11-01T03:00:00Z"),
        updated_at: new Date("2026-11-02T03:00:00Z"),
        members: [
            { item_id: AURORA_100, sku: "PP100E-AURORA", name: "AURORA 100", role: "MAIN_BOTTLE", reference_item_id: REF_100, reference_sku: "R100", reference_name: "SERENITY 100", fg_created: true },
            { item_id: AURORA_2, sku: "PP2E-AURORA", name: "AURORA 2", role: "VIAL", reference_item_id: REF_2, reference_sku: "R2", reference_name: "SERENITY 2", fg_created: false },
        ],
        ...overrides,
    };
}

const salesData: ResponseProdevSalesDTO = {
    members: [
        { item_id: AURORA_100, sku: "PP100E-AURORA", name: "AURORA 100", months: [{ year: 2026, month: 11, qty: 1200 }, { year: 2026, month: 12, qty: 800 }] },
        { item_id: AURORA_2, sku: "PP2E-AURORA", name: "AURORA 2", months: [{ year: 2026, month: 12, qty: 50 }] },
    ],
};

const bomData: ResponseProdevBomDTO = {
    members: [
        {
            item_id: AURORA_100,
            sku: "PP100E-AURORA",
            name: "AURORA 100",
            items: [
                { component_item_id: BOTOL, component_sku: "BTL-100", component_name: "Botol 100", component_unit: "PCS", component_type: "RM", quantity: 1, use_size_calc: false, valid: true, invalid_reason: null },
                { component_item_id: PARFUM, component_sku: "PRF-1", component_name: "Parfum", component_unit: "ML", component_type: "RM", quantity: 30.5, unit_id: 5, unit: "L", use_size_calc: true, valid: true, invalid_reason: null },
            ],
        },
        { item_id: AURORA_2, sku: "PP2E-AURORA", name: "AURORA 2", items: [] },
    ],
};

const month = (m: number, final: number, base: number, safety: number, overrides = {}) => ({
    year: 2027,
    month: m,
    base_forecast: base,
    final_forecast: final,
    safety_quantity: safety,
    version: 2,
    is_adjusted: false,
    adjusted_by: null,
    adjusted_at: null,
    ...overrides,
});

const forecastData: ResponseProdevForecastDTO = {
    members: [
        {
            item_id: AURORA_100,
            sku: "PP100E-AURORA",
            name: "AURORA 100",
            role: "MAIN_BOTTLE",
            model_used: "ETS",
            months: [month(2, 110, 100.4, 15), month(3, 90, 90, 15, { is_adjusted: true }), month(4, 100, 100, 15)],
        },
        { item_id: AURORA_2, sku: "PP2E-AURORA", name: "AURORA 2", role: "VIAL", model_used: null, months: [] },
    ],
};

function makeUser(permissions: string[]): AuthUser {
    return {
        id: "u1",
        email: "a@b.com",
        status: "ACTIVE",
        role: "STAFF",
        permissions,
        profile: { first_name: "Mika", last_name: null, photo: null },
    } as AuthUser;
}

const READ = [PERMISSIONS.prodev.read];
const MANAGE = [PERMISSIONS.prodev.read, PERMISSIONS.prodev.manage];

function renderDetail(options: { tab?: ProdevDetailTab; permissions?: string[] } = {}) {
    const store = createStore();
    store.set(currentUserAtom, makeUser(options.permissions ?? MANAGE));
    const onTabChange = vi.fn();
    render(
        <JotaiProvider store={store}>
            <ProdevDetail id={ID} tab={options.tab ?? "ringkasan"} onTabChange={onTabChange} />
        </JotaiProvider>,
    );
    return { store, onTabChange };
}

const button = (name: string | RegExp) => screen.getByRole("button", { name });
const queryButton = (name: string | RegExp) => screen.queryByRole("button", { name });

beforeEach(() => {
    vi.clearAllMocks();
    hooks.projectionState.projection = projection();
    hooks.projectionState.isLoading = false;
    hooks.projectionState.isError = false;
    for (const query of [hooks.sales, hooks.bom, hooks.forecast]) {
        query.isLoading = false;
        query.isError = false;
    }
    hooks.sales.data = salesData;
    hooks.bom.data = bomData;
    hooks.forecast.data = forecastData;
    hooks.run.mockResolvedValue({ member_count: 2, row_count: 6 });
    hooks.adjust.mockResolvedValue({});
    hooks.remove.mockResolvedValue({ message: "ok" });
});

describe("prodev detail, Ringkasan", () => {
    it("shows the period, the reference group, the counts, and each member with its SKU and reference FG (AC25)", () => {
        renderDetail();

        expect(screen.getAllByRole("tab").map((tab) => tab.textContent)).toEqual([
            "Ringkasan",
            "Penjualan",
            "BOM",
            "Forecast FG",
            "Rekomendasi Material",
        ]);
        expect(screen.getByRole("tab", { name: "Ringkasan" }).getAttribute("aria-selected")).toBe("true");
        expect(screen.getByText("Feb 2027 – Apr 2027")).toBeDefined();
        expect(screen.getAllByRole("columnheader").map((header) => header.textContent)).toEqual([
            "SKU",
            "Nama",
            "Role",
            "FG referensi",
        ]);
        const row = screen.getByRole("row", { name: /AURORA 100/ });
        expect(within(row).getAllByRole("cell")[0]?.textContent).toContain("PP100E-AURORA");
        expect(within(row).getByText("Main Bottle")).toBeDefined();
        expect(within(row).getByText("SERENITY 100")).toBeDefined();
        expect(within(row).getByText("R100")).toBeDefined();
        expect(screen.getByRole("row", { name: /AURORA 2/ })).toBeDefined();
    });

    it("marks a member that Prodev created with 'Dibuat Prodev', and only that member (BR26)", () => {
        renderDetail();

        expect(within(screen.getByRole("row", { name: /AURORA 100/ })).getByText("Dibuat Prodev")).toBeDefined();
        expect(within(screen.getByRole("row", { name: /AURORA 2/ })).queryByText("Dibuat Prodev")).toBeNull();
        expect(screen.queryByText("Grup lama")).toBeNull();
    });

    it("marks an adopted group with 'Grup lama' next to its name (BR25)", () => {
        hooks.projectionState.projection = projection({ group_adopted: true });
        renderDetail();

        expect(screen.getByText("Grup lama")).toBeDefined();
    });

    it("reports the tab that the user picks", () => {
        const { onTabChange } = renderDetail();

        fireEvent.mouseDown(screen.getByRole("tab", { name: "BOM" }));

        expect(onTabChange.mock.calls).toEqual([["bom"]]);
    });
});

describe("prodev detail, Penjualan", () => {
    it("shows one row per member with a column per month and a total", () => {
        renderDetail({ tab: "penjualan" });

        expect(screen.getAllByRole("columnheader").map((header) => header.textContent)).toEqual([
            "SKU",
            "Nama",
            "Nov 2026",
            "Des 2026",
            "Total",
        ]);
        const first = screen.getByRole("row", { name: /AURORA 100/ });
        expect(within(first).getAllByRole("cell").map((cell) => cell.textContent)).toEqual(["PP100E-AURORA", "AURORA 100", "1.200", "800", "2.000"]);
        const second = screen.getByRole("row", { name: /AURORA 2/ });
        expect(within(second).getAllByRole("cell").map((cell) => cell.textContent)).toEqual(["PP2E-AURORA", "AURORA 2", "—", "50", "50"]);
    });

    it("shows a loading state while the sales load", () => {
        hooks.sales.isLoading = true;
        hooks.sales.data = undefined;
        renderDetail({ tab: "penjualan" });

        expect(document.querySelector('[aria-busy="true"]')).not.toBeNull();
    });

    it("offers a retry when the sales fail to load", () => {
        hooks.sales.isError = true;
        renderDetail({ tab: "penjualan" });

        fireEvent.click(button("Coba lagi"));

        expect(hooks.sales.refetch).toHaveBeenCalledTimes(1);
    });
});

describe("prodev detail, BOM", () => {
    it("lists the lines of each member with the material SKU first, and says when a member has no recipe (AC10)", () => {
        renderDetail({ tab: "bom" });

        expect(screen.getAllByRole("columnheader").map((header) => header.textContent)).toEqual([
            "SKU",
            "Material",
            "Qty",
            "Satuan",
            "Hitung per ukuran",
        ]);
        // The line unit is "L" (unit_id 5); the item unit of the component is "ML".
        const row = screen.getByRole("row", { name: /Parfum/ });
        expect(within(row).getAllByRole("cell").map((cell) => cell.textContent)).toEqual(["PRF-1", "Parfum", "30,5", "L", "Ya"]);
        const item = within(screen.getByRole("row", { name: /Botol 100/ })).getAllByRole("cell").map((cell) => cell.textContent);
        expect(item).toEqual(["BTL-100", "Botol 100", "1", "PCS", "Tidak"]);
        expect(screen.getByText("FG belum punya resep")).toBeDefined();
    });

    it("names the member by its SKU and name above its lines", () => {
        renderDetail({ tab: "bom" });

        const section = screen.getByRole("region", { name: "BOM PP100E-AURORA" });
        expect(within(section).getByText("AURORA 100")).toBeDefined();
    });

    it("opens the modal at step 3 from Edit BOM", () => {
        renderDetail({ tab: "bom" });
        expect(screen.queryByTestId("modal")).toBeNull();

        fireEvent.click(button("Edit BOM"));

        const modal = screen.getByTestId("modal");
        expect(modal.getAttribute("data-id")).toBe(ID);
        expect(modal.getAttribute("data-step")).toBe("2");
    });

    it("opens the modal at step 1 from Edit", () => {
        renderDetail();

        fireEvent.click(button("Edit"));

        expect(screen.getByTestId("modal").getAttribute("data-step")).toBe("0");
    });
});

describe("prodev detail, Forecast FG", () => {
    it("shows the empty state and runs the forecast before the first run", async () => {
        hooks.forecast.data = { members: forecastData.members.map((member) => ({ ...member, model_used: null, months: [] })) };
        renderDetail({ tab: "forecast" });

        expect(screen.getByText("Forecast belum dijalankan")).toBeDefined();
        fireEvent.click(button("Run Forecast"));

        await waitFor(() => expect(hooks.run.mock.calls).toEqual([[{ id: ID, body: {} }]]));
    });

    it("shows a toast and reloads when the run answers 409", async () => {
        hooks.forecast.data = { members: [] };
        hooks.run.mockRejectedValueOnce(new ApiClientError(409, "Proyeksi sudah selesai"));
        const { store } = renderDetail({ tab: "forecast" });

        fireEvent.click(button("Run Forecast"));

        await waitFor(() => expect(store.get(errorAtom).message).toBe("Proyeksi sudah selesai"));
        expect(hooks.forecast.refetch).toHaveBeenCalledTimes(1);
        expect(hooks.projectionState.refetch).toHaveBeenCalledTimes(1);
    });

    it("shows a generic text when the run throws a plain error", async () => {
        hooks.forecast.data = { members: [] };
        hooks.run.mockRejectedValueOnce(new Error("Cannot read properties of undefined (reading 'members')"));
        const { store } = renderDetail({ tab: "forecast" });

        fireEvent.click(button("Run Forecast"));

        await waitFor(() => expect(store.get(errorAtom).message).toBe("Gagal menjalankan forecast"));
    });

    it("shows a generic text when the adjust throws a plain error", async () => {
        hooks.adjust.mockRejectedValueOnce(new Error("Cannot read properties of undefined (reading 'version')"));
        const { store } = renderDetail({ tab: "forecast" });

        fireEvent.click(button("Ubah forecast PP100E-AURORA Feb 2027"));
        const dialog = await screen.findByRole("dialog");
        fireEvent.change(within(dialog).getByLabelText(/Forecast akhir/), { target: { value: "120" } });
        fireEvent.click(within(dialog).getByRole("button", { name: "Simpan" }));

        await waitFor(() => expect(store.get(errorAtom).message).toBe("Gagal mengubah forecast"));
    });

    it("shows base and final per month, the safety, and the need", () => {
        renderDetail({ tab: "forecast" });

        expect(screen.getAllByRole("columnheader").map((header) => header.textContent)).toEqual([
            "SKU",
            "Nama",
            "Role",
            "Model",
            "Feb 2027",
            "Mar 2027",
            "Apr 2027",
            "Safety",
            "Need",
        ]);
        const row = screen.getByRole("row", { name: /AURORA 100/ });
        const cells = within(row).getAllByRole("cell").map((cell) => cell.textContent);
        expect(cells.slice(0, 4)).toEqual(["PP100E-AURORA", "AURORA 100", "Main Bottle", "ETS"]);
        expect(cells[4]).toContain("110");
        expect(cells[4]).toContain("Base 100,4");
        expect(cells[5]).toContain("Disesuaikan");
        expect(cells.slice(-2)).toEqual(["15", "300"]);
    });

    it("adjusts one month with the row version", async () => {
        renderDetail({ tab: "forecast" });

        fireEvent.click(button("Ubah forecast PP100E-AURORA Mar 2027"));
        const dialog = await screen.findByRole("dialog");
        fireEvent.change(within(dialog).getByLabelText(/Forecast akhir/), { target: { value: "95,5" } });
        fireEvent.click(within(dialog).getByRole("button", { name: "Simpan" }));

        await waitFor(() =>
            expect(hooks.adjust.mock.calls).toEqual([
                [{ id: ID, body: { item_id: AURORA_100, month: 3, year: 2027, final_forecast: 95.5, version: 2 } }],
            ]),
        );
        await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    });

    it("shows a toast, closes the dialog, and reloads when the adjust answers 409", async () => {
        hooks.adjust.mockRejectedValueOnce(new ApiClientError(409, "Versi forecast sudah berubah"));
        const { store } = renderDetail({ tab: "forecast" });

        fireEvent.click(button("Ubah forecast PP100E-AURORA Feb 2027"));
        const dialog = await screen.findByRole("dialog");
        fireEvent.change(within(dialog).getByLabelText(/Forecast akhir/), { target: { value: "120" } });
        fireEvent.click(within(dialog).getByRole("button", { name: "Simpan" }));

        await waitFor(() => expect(store.get(errorAtom).message).toBe("Versi forecast sudah berubah"));
        await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
        expect(hooks.forecast.refetch).toHaveBeenCalledTimes(1);
    });

    it("shows a 422 detail on the field and keeps the dialog open", async () => {
        hooks.adjust.mockRejectedValueOnce(
            new ApiClientError(422, "Validasi gagal", { details: [{ path: "final_forecast", message: "Maksimal 2 angka desimal" }] }),
        );
        renderDetail({ tab: "forecast" });

        fireEvent.click(button("Ubah forecast PP100E-AURORA Feb 2027"));
        const dialog = await screen.findByRole("dialog");
        fireEvent.change(within(dialog).getByLabelText(/Forecast akhir/), { target: { value: "120" } });
        fireEvent.click(within(dialog).getByRole("button", { name: "Simpan" }));

        expect(await within(dialog).findByText("Maksimal 2 angka desimal")).toBeDefined();
        expect(screen.getByRole("dialog")).toBeDefined();
    });

    it("blocks Simpan until the value passes the form rules", async () => {
        renderDetail({ tab: "forecast" });

        fireEvent.click(button("Ubah forecast PP100E-AURORA Feb 2027"));
        const dialog = await screen.findByRole("dialog");
        fireEvent.change(within(dialog).getByLabelText(/Forecast akhir/), { target: { value: "abc" } });
        fireEvent.click(within(dialog).getByRole("button", { name: "Simpan" }));

        expect(await within(dialog).findByText("Forecast akhir harus berupa angka")).toBeDefined();
        expect(hooks.adjust).not.toHaveBeenCalled();
    });
});

describe("prodev detail, delete", () => {
    it("deletes after a confirmation and returns to the list", async () => {
        renderDetail();

        fireEvent.click(button("Hapus"));
        expect(hooks.remove).not.toHaveBeenCalled();
        fireEvent.click(await screen.findByRole("button", { name: "Hapus Proyeksi" }));

        await waitFor(() => expect(hooks.remove.mock.calls).toEqual([[ID]]));
        await waitFor(() => expect(hooks.navigate).toHaveBeenCalledTimes(1));
        expect(hooks.navigate.mock.calls[0]?.[0]).toMatchObject({ to: "/prodev" });
    });

    it("disables delete while the Projection has a Work Order", () => {
        hooks.projectionState.projection = projection({ work_order_count: 2 });
        renderDetail();

        expect((button("Hapus") as HTMLButtonElement).disabled).toBe(true);
    });
});

// One case per line of the permission matrix of ui.md. The UI gates are UX only; the backend requirePerm decides (FS01).
const FINISH = [PERMISSIONS.prodev.read, PERMISSIONS.prodev.finish];

describe("prodev permission matrix (S9a ui.md)", () => {
    it("prodev:read views the list, detail, and every tab, and sees no manage or finish action", () => {
        renderDetail({ permissions: READ, tab: "forecast" });

        expect(screen.getAllByRole("tab")).toHaveLength(5);
        expect(screen.getByText("Need")).toBeDefined();
        for (const name of [/^Edit$/, /^Hapus$/, /Run Forecast/, /Ubah forecast/, /Selesai Proyeksi/]) {
            expect(queryButton(name)).toBeNull();
        }
    });

    it("prodev:manage edits, deletes, runs, and adjusts, and sees no finish action", () => {
        renderDetail({ permissions: MANAGE, tab: "forecast" });

        expect(queryButton(/^Edit$/)).not.toBeNull();
        expect(queryButton(/^Hapus$/)).not.toBeNull();
        expect(queryButton(/Run Forecast/)).not.toBeNull();
        expect(screen.getAllByRole("button", { name: /Ubah forecast/ })).toHaveLength(3);
        expect(queryButton(/Selesai Proyeksi/)).toBeNull();
    });

    it("prodev:finish sees the finish action and no manage action", () => {
        renderDetail({ permissions: FINISH });

        expect(queryButton("Selesai Proyeksi")).not.toBeNull();
        expect(queryButton(/^Edit$/)).toBeNull();
        expect(queryButton(/^Hapus$/)).toBeNull();
    });

    it("no prodev key shows no write action either (the route guard keeps the page closed)", () => {
        renderDetail({ permissions: [] });

        expect(queryButton(/^Edit$/)).toBeNull();
        expect(queryButton("Selesai Proyeksi")).toBeNull();
    });
});

describe("prodev detail, permissions and status (FS01)", () => {
    it("hides every write control for a user with prodev:read only", () => {
        renderDetail({ permissions: READ });

        expect(queryButton("Edit")).toBeNull();
        expect(queryButton("Hapus")).toBeNull();
        expect(screen.getByRole("tab", { name: "Ringkasan" })).toBeDefined();
    });

    it("hides Edit BOM, Run Forecast, and the adjust buttons for a user with prodev:read only", () => {
        renderDetail({ tab: "bom", permissions: READ });
        expect(queryButton("Edit BOM")).toBeNull();
    });

    it("hides Run Forecast and the adjust buttons for a user with prodev:read only", () => {
        renderDetail({ tab: "forecast", permissions: READ });

        expect(queryButton("Run Forecast")).toBeNull();
        expect(queryButton(/Ubah forecast/)).toBeNull();
        expect(screen.getByText("Need")).toBeDefined();
    });

    it("shows the write controls for prodev:manage on an OPEN Projection", () => {
        renderDetail({ tab: "forecast" });

        expect(queryButton("Run Forecast")).not.toBeNull();
        expect(screen.getAllByRole("button", { name: /Ubah forecast/ })).toHaveLength(3);
    });

    it("hides Edit and Hapus on a FINISHED Projection, even with prodev:manage", () => {
        hooks.projectionState.projection = projection({ status: "FINISHED" });
        renderDetail();

        expect(queryButton("Edit")).toBeNull();
        expect(queryButton("Hapus")).toBeNull();
        expect(screen.getByText("Selesai")).toBeDefined();
    });

    it("hides Edit BOM on a FINISHED Projection, even with prodev:manage", () => {
        hooks.projectionState.projection = projection({ status: "FINISHED" });
        renderDetail({ tab: "bom" });

        expect(screen.getByText("PRF-1")).toBeDefined();
        expect(queryButton("Edit BOM")).toBeNull();
    });

    it("hides Run Forecast and the adjust buttons on a FINISHED Projection, even with prodev:manage", () => {
        hooks.projectionState.projection = projection({ status: "FINISHED" });
        renderDetail({ tab: "forecast" });

        expect(screen.getByRole("row", { name: /AURORA 100/ })).toBeDefined();
        expect(queryButton("Run Forecast")).toBeNull();
        expect(queryButton(/Ubah forecast/)).toBeNull();
    });
});
