/** @vitest-environment jsdom */
// draft-move-panel T17 (ui.md → PO list; BR1, BR2, BR3, BR14; AC1, AC2, AC3, AC16, AC17): the menu "Pilih aksi" on the table and on the card,
// with the real list and panels. The services below the hooks are faked (FQ03).
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider } from "jotai";
import type { ReactNode, Ref } from "react";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { ApiClientError } from "@/lib/api";
import { currentUserAtom } from "@/features/auth/auth.store";
import { buildItemLine, buildPurchaseOrder } from "../fixtures";

class ResizeObserverMock { observe() {} unobserve() {} disconnect() {} }
globalThis.ResizeObserver = ResizeObserverMock;
Element.prototype.scrollIntoView = vi.fn();
Element.prototype.hasPointerCapture = () => false;

const held = new Set<string>();
const listMock = vi.fn();
const detailMock = vi.fn();
const mergeMock = vi.fn();
const changeMock = vi.fn();

vi.mock("@/features/purchase/po/po.service", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/features/purchase/po/po.service")>()),
    list: (...args: unknown[]) => listMock(...args),
    detail: (...args: unknown[]) => detailMock(...args),
}));
vi.mock("@/features/purchase/po/supplier-change/supplier-change.service", () => ({
    supplierOptions: () => Promise.resolve({ line_count: 1, suppliers: [] }),
    previewSupplierChange: () => Promise.resolve({ drafts: [], lines: [], targets: [], blockers: [], warnings: [] }),
    changeSupplier: (...args: unknown[]) => changeMock(...args),
}));
vi.mock("@/features/purchase/po/merge/merge.service", () => ({
    previewMerge: (body: { drafts: { slug: string }[] }) => Promise.resolve({
        drafts: body.drafts.map(({ slug }) => ({ slug, label: `Draft ${slug}`, version: 1, priority_summary: null, item_count: 1, total_amount: 1000, periods: [], work_order_ids: [] })),
        differences: [], result: null, blockers: [],
    }),
    mergeDrafts: (...args: unknown[]) => mergeMock(...args),
}));
vi.mock("@tanstack/react-router", () => ({
    useBlocker: () => ({ status: "idle" }),
    Link: ({ children, to, params, ref, className: _className, ...props }: { children?: ReactNode; to?: string; params?: { slug: string }; ref?: Ref<HTMLAnchorElement>; className?: string } & Record<string, unknown>) =>
        <a ref={ref} href={to?.replace("$slug", params?.slug ?? "")} {...props}>{children}</a>,
}));
import { PurchaseOrderInfiniteDocumentList } from "@/features/purchase/po/components/po-infinite-lists";

const LINE = buildItemLine({ slug: "poi-1", name: "Box UK S", qty: 7000, price: 1000 });
const po = (slug: string, over: Partial<ResponsePurchaseOrderDTO> = {}): ResponsePurchaseOrderDTO => {
    const base = buildPurchaseOrder({});
    return { ...base, slug, po_number: null, status: "DRAFT", category: "LOCAL", currency: "IDR", version: 1, supplier: { ...base.supplier, slug: "heliconia", name: "HELICONIA" }, items: [LINE], item_count: 1, ...over };
};
let rows: ResponsePurchaseOrderDTO[];

function renderList(tab: "draft" | "revision" | "ordered" = "draft") {
    const store = createStore();
    store.set(currentUserAtom, { id: "a", email: "a@test.local", status: "ACTIVE", role: "STAFF", permissions: [...held], profile: { first_name: "Mika", last_name: null, photo: null } });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    return render(
        <Provider store={store}><QueryClientProvider client={client}>
            <PurchaseOrderInfiniteDocumentList query={{ tab }} emptyTitle="Kosong" selectable={tab !== "ordered"} />
        </QueryClientProvider></Provider>,
    );
}
/** The loading skeleton is a table too, so wait for the first card. */
const loaded = async () => { await screen.findAllByRole("article"); };
/** Both layouts are in the DOM; CSS shows one. */
const regions = { table: () => within(screen.getByRole("table")), card: () => within(screen.getAllByRole("article")[0]!) };
const menuButton = (region: keyof typeof regions, slug = "dpo-a") => regions[region]().getByRole("button", { name: `Pilih aksi untuk Draft ${slug} HELICONIA` });
/** Radix opens the menu on Enter; jsdom has no pointer events. */
const openMenu = async (region: keyof typeof regions, slug?: string) => {
    const button = menuButton(region, slug);
    button.focus();
    fireEvent.keyDown(button, { key: "Enter" });
    return within(await screen.findByRole("menu"));
};
const choose = async (region: keyof typeof regions, item: string) => fireEvent.click((await openMenu(region)).getByRole("menuitem", { name: item }));

beforeEach(() => {
    held.clear();
    for (const key of ["purchase:po:local:read", "purchase:po:local:write"]) held.add(key);
    for (const mock of [listMock, detailMock, mergeMock, changeMock]) mock.mockReset();
    rows = [po("dpo-a"), po("dpo-b")];
    listMock.mockImplementation(async () => ({ items: rows, total: rows.length, page: 1, take: 25 }));
    detailMock.mockImplementation(async (slug: string) => rows.find((row) => row.slug === slug));
});
afterEach(cleanup);

describe.each(["table", "card"] as const)("menu Pilih aksi on the %s", (region) => {
    test("AC1: a draft that the user may write lists Detail, Ubah Supplier, and Gabung Draft in this order", async () => {
        renderList();
        await loaded();
        const menu = await openMenu(region);
        expect(menu.getAllByRole("menuitem").map((item) => item.textContent?.trim())).toEqual(["Detail", "Ubah Supplier", "Gabung Draft"]);
        expect(menu.getByRole("menuitem", { name: "Detail" }).getAttribute("href")).toBe("/purchase/po/dpo-a");
    });

    test("BR2: a draft without lines has no Ubah Supplier", async () => {
        rows = [po("dpo-a", { items: [], item_count: 0 })];
        renderList();
        await loaded();
        expect((await openMenu(region)).getAllByRole("menuitem").map((item) => item.textContent?.trim())).toEqual(["Detail", "Gabung Draft"]);
    });

    test("AC2: with only the read key the row shows the direct detail link", async () => {
        held.delete("purchase:po:local:write");
        renderList();
        await loaded();
        expect(regions[region]().queryByRole("button", { name: /^Pilih aksi/ })).toBeNull();
        expect(regions[region]().getByRole("link", { name: "Lihat detail Draft dpo-a HELICONIA" }).getAttribute("href")).toBe("/purchase/po/dpo-a");
    });

    test.each(["ORDERED", "PENDING_APPROVAL"] as const)("AC2: a %s PO shows the direct detail link", async (status) => {
        rows = [po("dpo-a", { status, po_number: "PO-9" })];
        renderList("ordered");
        await loaded();
        expect(regions[region]().queryByRole("button", { name: /^Pilih aksi/ })).toBeNull();
        expect(regions[region]().getByRole("link", { name: "Lihat detail PO-9" })).toBeTruthy();
    });

    test("AC3: Ubah Supplier opens the panel of the row; the close keeps the list and gives the focus back", async () => {
        renderList();
        await loaded();
        await choose(region, "Ubah Supplier");
        const panel = await screen.findByRole("dialog", { name: "Ubah Supplier" });
        expect(await within(panel).findByText("Draft dpo-a · HELICONIA · IDR")).toBeTruthy();
        expect((await within(panel).findByRole("checkbox", { name: "Semua item (1)" })).getAttribute("data-state")).toBe("checked");
        const reads = listMock.mock.calls.length;
        fireEvent.click(within(panel).getByRole("button", { name: "Batal" }));
        await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
        await waitFor(() => expect(document.activeElement).toBe(menuButton(region)));
        expect(listMock.mock.calls.length).toBe(reads);
    });

    test("AC16: Gabung Draft opens the panel with the row as the main draft and offers the other draft", async () => {
        renderList();
        await loaded();
        await choose(region, "Gabung Draft");
        const panel = within(await screen.findByRole("dialog", { name: "Gabung Draft" }));
        expect(await panel.findByText("Pilih minimal 2 draft untuk digabung")).toBeTruthy();
        fireEvent.click(panel.getByRole("combobox", { name: "Tambah draft" }));
        fireEvent.click(await screen.findByRole("option", { name: /Draft dpo-b/ }));
        expect((await panel.findByRole("radio", { name: "Draft utama Draft dpo-a" })).getAttribute("aria-checked")).toBe("true");
    });
});

describe("the action column and the panels of the list", () => {
    test.each([["draft", "Aksi"], ["revision", "Aksi"], ["ordered", "Detail"]] as const)("the tab %s names the column %s", async (tab, header) => {
        renderList(tab);
        await loaded();
        expect(screen.getAllByRole("columnheader").at(-1)?.textContent).toBe(header);
    });

    test("AC17: Gabungkan (2) opens the panel with both drafts, and a merge clears the selection", async () => {
        mergeMock.mockResolvedValue({ main: { slug: "dpo-a", version: 2, line_count: 1 }, removed: [{ slug: "dpo-b", po_label: "Draft dpo-b" }], replayed: false });
        renderList();
        await loaded();
        for (const slug of ["dpo-a", "dpo-b"]) fireEvent.click(screen.getByRole("checkbox", { name: `Pilih Draft ${slug} HELICONIA` }));
        fireEvent.click(screen.getAllByRole("button", { name: "Gabungkan (2)" })[0]!);
        const panel = within(await screen.findByRole("dialog", { name: "Gabung Draft" }));
        expect((await panel.findAllByRole("radio")).map((radio) => radio.getAttribute("aria-checked"))).toEqual(["true", "false"]);
        await waitFor(() => expect((panel.getByRole("button", { name: "Gabungkan" }) as HTMLButtonElement).disabled).toBe(false));
        fireEvent.click(panel.getByRole("button", { name: "Gabungkan" }));
        rows = [po("dpo-a")];
        fireEvent.click(within(await screen.findByRole("dialog", { name: /^Gabungkan 2 draft/ })).getByRole("button", { name: "Gabungkan" }));
        await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
        await waitFor(() => expect(screen.queryAllByRole("button", { name: /^Gabungkan \(/ })).toHaveLength(0));
        await waitFor(() => expect(screen.getAllByRole("article")).toHaveLength(1));
    });

    test("a failed reload of the list keeps the open panel and its input; after a save the list says that the PO is saved", async () => {
        mergeMock.mockResolvedValue({ main: { slug: "dpo-a", version: 2, line_count: 1 }, removed: [{ slug: "dpo-b", po_label: "Draft dpo-b" }], replayed: false });
        renderList();
        await loaded();
        for (const slug of ["dpo-a", "dpo-b"]) fireEvent.click(screen.getByRole("checkbox", { name: `Pilih Draft ${slug} HELICONIA` }));
        fireEvent.click(screen.getAllByRole("button", { name: "Gabungkan (2)" })[0]!);
        const panel = within(await screen.findByRole("dialog", { name: "Gabung Draft" }));
        await waitFor(() => expect((panel.getByRole("button", { name: "Gabungkan" }) as HTMLButtonElement).disabled).toBe(false));
        listMock.mockRejectedValue(new ApiClientError(500, "INTERNAL", { success: false, code: "INTERNAL" }));
        fireEvent.click(panel.getByRole("button", { name: "Gabungkan" }));
        fireEvent.click(within(await screen.findByRole("dialog", { name: /^Gabungkan 2 draft/ })).getByRole("button", { name: "Gabungkan" }));
        expect(await screen.findByText("PO tersimpan. Data terbaru gagal dimuat.")).toBeTruthy();
        listMock.mockImplementation(async () => ({ items: [po("dpo-a")], total: 1, page: 1, take: 25 }));
        fireEvent.click(screen.getByRole("button", { name: "Coba lagi" }));
        await loaded();
        expect(screen.queryByText("PO tersimpan. Data terbaru gagal dimuat.")).toBeNull();
    });
});
