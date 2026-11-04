// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MenuSearch } from "@/components/layout/menu-search";
import { PERMISSIONS } from "@/shared/permissions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";

globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
Element.prototype.scrollIntoView ??= () => {};

const state = vi.hoisted(() => ({
    location: { pathname: "/", search: {} as Record<string, unknown> },
    permissions: null as string[] | null,
    fgActive: false,
    approvalEnabled: true,
    pending: 0 as number | null,
}));
const mocks = vi.hoisted(() => ({ navigate: vi.fn(), preload: vi.fn(), settings: vi.fn(), purchase: vi.fn(), pending: vi.fn() }));
vi.mock("@tanstack/react-router", () => ({
    useRouterState: ({ select }: { select: (router: { location: typeof state.location }) => unknown }) => select(state),
    useNavigate: () => mocks.navigate,
    useRouter: () => ({ preloadRoute: mocks.preload }),
}));
vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({
    hasAny: (keys: string[]) => state.permissions === null || keys.some(key => state.permissions?.includes(key)),
}) }));
vi.mock("@/features/forecast/settings/use.settings", () => ({ useGlobalSettings: (enabled: boolean) => {
    mocks.settings(enabled); return { data: { fg_forecast_active: state.fgActive } };
} }));
vi.mock("@/features/purchase/po/use.po", () => ({
    usePurchaseSettings: (enabled: boolean) => { mocks.purchase(enabled); return { poApprovalEnabled: state.approvalEnabled }; },
    usePendingApprovalCount: (enabled: boolean) => { mocks.pending(enabled); return { count: state.pending }; },
}));

beforeEach(() => {
    vi.clearAllMocks();
    state.permissions = null; state.fgActive = false; state.approvalEnabled = true; state.pending = 0;
    state.location = { pathname: "/", search: {} };
});

describe("menu search shortcut", () => {
    it.each([{ ctrlKey: true }, { metaKey: true }])("opens with %o K and restores the original focus", async modifier => {
        render(<><MenuSearch /><Button>Asal</Button></>);
        const opener = screen.getByRole("button", { name: "Asal" });
        opener.focus();
        expect(fireEvent.keyDown(opener, { key: "k", ...modifier })).toBe(false);
        const input = screen.getByRole("combobox", { name: "Cari menu" });
        await waitFor(() => expect(document.activeElement).toBe(input));
        expect(screen.getAllByRole("dialog")).toHaveLength(1);
        expect(fireEvent.keyDown(input, { key: "K", ...modifier })).toBe(false);
        expect(document.activeElement).toBe(input);
        expect(screen.getAllByRole("dialog")).toHaveLength(1);
        fireEvent.keyDown(input, { key: "Escape" });
        await waitFor(() => expect(document.activeElement).toBe(opener));
    });

    it.each(["input", "textarea", "select", "contenteditable"])("ignores editing in %s", tag => {
        render(<MenuSearch />);
        const target = document.createElement(tag === "contenteditable" ? "div" : tag);
        if (tag === "contenteditable") Object.defineProperty(target, "isContentEditable", { value: true });
        document.body.append(target);
        try {
            expect(fireEvent.keyDown(target, { key: "k", ctrlKey: true })).toBe(true);
            expect(screen.queryByRole("dialog")).toBeNull();
        } finally { target.remove(); }
    });

    it.each([{ repeat: true }, { isComposing: true }, { altKey: true }])("ignores key events with %o", event => {
        render(<MenuSearch />);
        expect(fireEvent.keyDown(window, { key: "k", ctrlKey: true, ...event })).toBe(true);
        expect(screen.queryByRole("dialog")).toBeNull();
    });

    it("ignores another modal and plain K", () => {
        render(<><MenuSearch /><Dialog open><DialogContent aria-describedby={undefined}><DialogTitle>Form lain</DialogTitle></DialogContent></Dialog></>);
        expect(fireEvent.keyDown(window, { key: "k", ctrlKey: true })).toBe(true);
        expect(fireEvent.keyDown(window, { key: "k" })).toBe(true);
        expect(screen.getAllByRole("dialog")).toHaveLength(1);
        expect(screen.queryByRole("dialog", { name: "Cari menu" })).toBeNull();
    });

    it("removes the global listener on unmount", () => {
        const view = render(<MenuSearch />);
        view.unmount();
        expect(fireEvent.keyDown(window, { key: "k", ctrlKey: true })).toBe(true);
        expect(screen.queryByRole("dialog")).toBeNull();
    });
});

async function openSearch() {
    const trigger = screen.getByRole("button", { name: "Cari menu" });
    trigger.focus();
    fireEvent.click(trigger);
    const input = screen.getByRole("combobox", { name: "Cari menu" });
    await waitFor(() => expect(document.activeElement).toBe(input));
    return { trigger, input };
}

function search(input: HTMLElement, query: string) { fireEvent.change(input, { target: { value: query } }); }

describe("menu search dialog", () => {
    it("shows all available destinations with context and a single settings result", async () => {
        render(<MenuSearch />);
        await openSearch();
        const dialog = screen.getByRole("dialog", { name: "Cari menu" });
        expect(screen.getByRole("listbox", { name: "Hasil pencarian menu" })).toBeTruthy();
        expect(within(dialog).getByRole("button", { name: "Tutup" })).toBeTruthy();
        expect(screen.getByRole("option", { name: "Profil Saya Akun Saya" })).toBeTruthy();
        expect(screen.getByRole("option", { name: "Struktur Organisasi Administrasi" })).toBeTruthy();
        expect(screen.queryByRole("option", { name: /^Pengaturan Akun Saya/ })).toBeNull();
        expect(screen.getByRole("option", { name: "Fragrance Purchasing › Purchase Order" })).toBeTruthy();
        expect(screen.getByRole("option", { name: "Fragrance Data master › Suppliers" })).toBeTruthy();
        expect(within(dialog).queryAllByRole("link")).toHaveLength(0);
    });

    it("keeps query observers enabled independently of opening, typing, and hovering", async () => {
        render(<MenuSearch />);
        for (const mock of [mocks.settings, mocks.purchase, mocks.pending]) expect(mock).toHaveBeenCalledWith(true);
        const { input } = await openSearch();
        search(input, "pembelian");
        fireEvent.pointerMove(screen.getAllByRole("option")[0]!);
        fireEvent.keyDown(input, { key: "ArrowDown" });
        expect(mocks.navigate).not.toHaveBeenCalled();
        expect(mocks.preload).not.toHaveBeenCalled();
        for (const mock of [mocks.settings, mocks.purchase, mocks.pending]) expect(mock.mock.calls.every(args => args[0] === true)).toBe(true);
    });

    it("navigates once on click and closes even when the destination is current", async () => {
        render(<MenuSearch />);
        await openSearch();
        fireEvent.click(screen.getByRole("option", { name: "Dashboard Umum" }));
        expect(mocks.navigate).toHaveBeenCalledExactlyOnceWith({ to: "/", search: undefined });
        expect(screen.queryByRole("dialog")).toBeNull();
    });

    it("supports ArrowDown, ArrowUp, and Enter without navigating before selection", async () => {
        render(<MenuSearch />);
        const { input } = await openSearch();
        search(input, "pembelian import");
        await waitFor(() => expect(screen.getByRole("option", { name: "Import Purchasing › Purchase Draft" }).getAttribute("aria-selected")).toBe("true"));
        fireEvent.keyDown(input, { key: "ArrowDown" });
        expect(screen.getByRole("option", { name: "Import Purchasing › Purchase Order" }).getAttribute("aria-selected")).toBe("true");
        fireEvent.keyDown(input, { key: "ArrowUp" });
        expect(mocks.navigate).not.toHaveBeenCalled();
        fireEvent.keyDown(input, { key: "Enter", keyCode: 13 });
        expect(mocks.navigate).toHaveBeenCalledExactlyOnceWith({ to: "/purchase/draft/import", search: undefined });
    });

    it("does not navigate for unmatched text and clears the query on reopening", async () => {
        render(<MenuSearch />);
        const { input } = await openSearch();
        search(input, "<script>outside url</script>");
        expect(screen.getByText("Menu tidak ditemukan")).toBeTruthy();
        fireEvent.keyDown(input, { key: "Enter", keyCode: 13 });
        expect(mocks.navigate).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole("button", { name: "Tutup" }));
        const reopened = await openSearch();
        expect((reopened.input as HTMLInputElement).value).toBe("");
        expect(screen.getByRole("option", { name: "Dashboard Umum" })).toBeTruthy();
    });

    it("restores trigger focus after Escape", async () => {
        render(<MenuSearch />);
        const { trigger, input } = await openSearch();
        fireEvent.keyDown(input, { key: "Escape" });
        expect(screen.queryByRole("dialog")).toBeNull();
        await waitFor(() => expect(document.activeElement).toBe(trigger));
    });

    it("removes revoked permissions before Enter can use a stale selection", async () => {
        const view = render(<MenuSearch />);
        const { input } = await openSearch();
        search(input, "supplier");
        expect(screen.getAllByRole("option")).toHaveLength(2);
        state.permissions = [];
        view.rerender(<MenuSearch />);
        expect(screen.queryAllByRole("option")).toHaveLength(0);
        fireEvent.keyDown(input, { key: "Enter", keyCode: 13 });
        expect(mocks.navigate).not.toHaveBeenCalled();
    });

    it("follows forecast and approval visibility updates while open", async () => {
        const view = render(<MenuSearch />);
        await openSearch();
        expect(screen.getByRole("option", { name: "Master RM PPIC › Forecast RM" })).toBeTruthy();
        state.fgActive = true; state.approvalEnabled = false; state.pending = 0;
        view.rerender(<MenuSearch />);
        expect(screen.queryByRole("option", { name: /^Master RM/ })).toBeNull();
        expect(screen.queryByRole("option", { name: /^Approval PO/ })).toBeNull();
        expect(screen.getByRole("option", { name: "FFO PPIC › Rekomendasi" })).toBeTruthy();
    });

    it("passes valid RM context through the shared destination adapter", async () => {
        state.permissions = [PERMISSIONS.forecastRm.read];
        state.location = { pathname: "/forecast/rm", search: { group: "FFO", start_month: 10, start_year: 2026, page: 5 } };
        render(<MenuSearch />);
        const { input } = await openSearch();
        search(input, "fp import");
        fireEvent.click(screen.getByRole("option", { name: "FP Import PPIC › Forecast RM" }));
        expect(mocks.navigate).toHaveBeenCalledOnce();
        expect(mocks.navigate.mock.calls[0]?.[0]).toMatchObject({ to: "/forecast/rm", search: { group: "FP_IMPORT", start_month: 10, start_year: 2026, page: 1 } });
    });

    it("passes the recipe horizon from Forecast", async () => {
        state.location = { pathname: "/forecast", search: { horizon: 12 } };
        render(<MenuSearch />);
        await openSearch();
        fireEvent.click(screen.getByRole("option", { name: "Resep (BOM) PPIC › Forecast FG" }));
        expect(mocks.navigate).toHaveBeenCalledExactlyOnceWith({ to: "/forecast/recipe", search: { horizon: 12 } });
    });
});
