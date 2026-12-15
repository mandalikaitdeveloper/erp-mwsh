/** @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, createRootRoute, createRoute, createRouter, RouterProvider } from "@tanstack/react-router";
import { Provider } from "jotai";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
    ResponseQCIncomingDetailSchema, type QCSamplingPlanApplicableDTO, type QCSamplingPlanDTO,
    type QCSamplingPlanNotApplicableDTO, type QCSamplingPlanStoredDTO,
} from "@erp/shared/qc/incoming/incoming.schema";
import { IncomingDetailPage } from "@/features/qc/incoming/components/incoming-detail";
import * as incomingService from "@/features/qc/incoming/incoming.service";
import { ApiClientError } from "@/lib/api";
import { wireIncoming, wireItemFields } from "../qc.fixtures";
import { signInWith } from "../../purchase/tracking/render-with-store";

const stored: QCSamplingPlanStoredDTO = {
    state: "APPLICABLE", standard: { slug: "std-historical", version_number: 1, document_code: "IK.QC.01.01", revision: "00" },
    level: "III", lot_min: 3201, lot_max: 10000, lot_qty: 10000, is_provisional: false,
    cell_sample_size: 315, cell_ac: 21, sample_size: 315, ac: 21, re: 22, full_inspection: null,
};
const live: QCSamplingPlanApplicableDTO = { ...stored, plan_key: "0123456789abcdef".repeat(4) };
const provisional = { ...live, lot_qty: 152, lot_min: 151, lot_max: 280, is_provisional: true,
    cell_sample_size: 50, cell_ac: 5, sample_size: 50, ac: 5, re: 6 };
const single = { ...live, lot_qty: 1, lot_min: 2, lot_max: 8, cell_sample_size: 3, cell_ac: 0,
    sample_size: 1, ac: 0, re: 1, full_inspection: "LIMIT" } as const;
const eighteen = { ...live, lot_qty: 18, lot_min: 16, lot_max: 25, cell_sample_size: 20, cell_ac: 1,
    sample_size: 18, ac: 1, re: 2, full_inspection: "LOT_NOT_ABOVE_SAMPLE" } as const;
const two = { ...single, lot_qty: 2, sample_size: 2, cell_sample_size: 5, cell_ac: 2, ac: 1, re: 2 };
const openRange = { ...live, lot_qty: 600000, lot_min: 500001, lot_max: null };
const limit = "Inspeksi penuh: lot tidak melebihi batas inspeksi penuh.";
const cellSize = "Inspeksi penuh: lot tidak lebih besar dari n sel.";
const cap = "Ac dibatasi di bawah jumlah sampel.";
const steps = "Langkah Hitung";
const standardRead = "qc:sampling-standard:read";
let client: QueryClient;
const loadVersion = vi.fn(() => null);

beforeEach(() => {
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
    vi.spyOn(window, "scrollTo").mockImplementation(() => {});
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("Unexpected request"));
    loadVersion.mockClear();
});
afterEach(() => { cleanup(); client.clear(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

async function showLots(plans: QCSamplingPlanDTO[], unit = "PCS", grants: string[] = []) {
    const lots = plans.map((plan, i) => {
        const amount = plan.state === "APPLICABLE" ? plan.lot_qty : 100;
        return {
            ...wireItemFields({ sku: "RM01", name: "Bahan", unit }), item_unit_qty: amount,
            slug: "lot-" + i, lot_code: "LOT-" + i, receipt_item_slug: "receipt-" + i, supplier_batch: null,
            version: 4, received_qty: amount, accepted_qty: amount, hold_qty: plan.plan_key ? amount : 0,
            counted_at: plan.state === "APPLICABLE" && plan.is_provisional ? null : "2026-12-05T03:00:00Z",
            good_qty: plan.plan_key ? 0 : amount, free_good_qty: 0, reject_qty: 0, allocated_good_qty: 0,
            permanent_issue_qty: 0, outstanding_loan_qty: 0,
            counts: [], decisions: [], corrections: [], sampling_plan: plan,
        };
    });
    const item = { slug: "item", po_item_slug: "po-item", ...wireItemFields({ sku: "RM01", name: "Bahan", unit }), item_unit_qty: 100,
        sj_qty: 100, allocated_qty: 100, received_qty: 100, accepted_qty: 100, difference_qty: 0, lots };
    const answer = ResponseQCIncomingDetailSchema.parse({ ...wireIncoming, items: [item] });
    vi.spyOn(incomingService, "detail").mockResolvedValue(answer);
    const store = signInWith(["qc:incoming:read", "purchase:po:local:read", ...grants]);
    const root = createRootRoute();
    const detail = createRoute({ getParentRoute: () => root, path: "/qc/incoming/$slug",
        component: () => <IncomingDetailPage slug={answer.slug} /> });
    const version = createRoute({ getParentRoute: () => root, path: "/qc/sampling-standard/$slug",
        loader: loadVersion, component: () => <p>Halaman standar</p> });
    const history = createMemoryHistory({ initialEntries: ["/qc/incoming/" + answer.slug] });
    const router = createRouter({ routeTree: root.addChildren([detail, version]), history, defaultPreload: "intent", defaultPreloadDelay: 0 });
    render(<Provider store={store}><QueryClientProvider client={client}><RouterProvider router={router} /></QueryClientProvider></Provider>);
    await screen.findByText("LOT-0");
    return history;
}
async function openSteps(plan: QCSamplingPlanApplicableDTO = live, grants: string[] = []) {
    await showLots([plan], "PCS", grants);
    fireEvent.click(screen.getByRole("button", { name: steps }));
    return within(screen.getByRole("dialog", { name: steps }));
}

it.each([
    [provisional, "50 pcs · Ac 5 / Re 6", "PCS"],
    [{ ...live, lot_min: 91, lot_max: 150, lot_qty: 150, cell_sample_size: 32, cell_ac: 3, sample_size: 32, ac: 3, re: 4 },
        "32 pcs · Ac 3 / Re 4", "Pcs"],
    [live, "315 pcs · Ac 21 / Re 22", "PCS"],
    [single, "1 pcs (100%) · Ac 0 / Re 1", "PCS"],
    [{ ...single, lot_qty: 3, sample_size: 3 }, "3 pcs (100%) · Ac 0 / Re 1", "PCS"],
    [{ ...single, lot_qty: 10, lot_min: 9, lot_max: 15, sample_size: 3, full_inspection: null }, "3 pcs · Ac 0 / Re 1", "PCS"],
    [eighteen, "18 pcs (100%) · Ac 1 / Re 2", "PCS"],
    [{ ...openRange, lot_qty: 1000000, sample_size: 1000000, full_inspection: "LIMIT" }, "1.000.000 pcs (100%) · Ac 21 / Re 22", "PCS"],
    [two, "2 pcs (100%) · Ac 1 / Re 2", "PCS"],
] as const)("T23.1 renders $1 ($2)", async (plan, expected, unit) => {
    await showLots([plan], unit);
    const cell = within(screen.getByRole("cell", { name: new RegExp(expected.replace(/[()]/g, "\\$&")) }));
    expect(cell.getByText(expected)).toBeDefined();
    expect(Boolean(cell.queryByText("Sementara"))).toBe(plan.is_provisional);
});

it.each([1, 2, 3])("T23.2 uses the returned version number %i", async (version_number) => {
    const popover = await openSteps({ ...live, standard: { ...live.standard, version_number } });
    expect(popover.getByText("Versi " + version_number)).toBeDefined();
});

const notApplicable = { state: "NOT_APPLICABLE", plan_key: live.plan_key } as const;
it.each([
    [{ ...notApplicable, reason: "UNIT_NOT_PCS", unit: "ML" }, "Satuan ML"],
    [{ ...notApplicable, reason: "UNIT_NOT_PCS", unit: "ROLL" }, "Satuan ROLL"],
    [{ ...notApplicable, reason: "UNIT_NOT_PCS", unit: "" }, "Satuan kosong"],
    [{ ...notApplicable, reason: "QTY_NOT_WHOLE" }, "Qty lot PCS bukan bilangan bulat"],
    [{ ...notApplicable, reason: "QTY_ABOVE_LIMIT" }, "Qty lot di luar batas hitung"],
    [{ ...notApplicable, reason: "NO_ACTIVE_STANDARD" }, "Standar sampling belum berlaku"],
] satisfies [QCSamplingPlanNotApplicableDTO, string][])("T23.3 displays $1", async (plan, reason) => {
    await showLots([plan]);
    const cell = within(screen.getByRole("cell", { name: /Tidak berlaku/ }));
    expect(cell.getByText("Tidak berlaku")).toBeDefined();
    expect(cell.getByText(reason)).toBeDefined();
    expect(cell.queryByRole("button")).toBeNull();
});

it("T23.4 shows the stored result and version for a lot without HOLD", async () => {
    await showLots([stored]);
    const cell = within(screen.getByRole("cell", { name: /315 pcs · Ac 21 \/ Re 22/ }));
    expect(cell.getByText("Versi 1")).toBeDefined();
});

it.each([
    ["counted quantity", "10.000 pcs", "Hasil hitung"],
    ["version and document", "Versi 1", "IK.QC.01.01", "00"],
    ["level", "Level III"],
    ["range", "3.201–10.000"],
    ["cell values", "n 315 · Ac 21"],
    ["result", "315 pcs · Ac 21 / Re 22"],
    ["acceptance rule", "Terima bila cacat paling banyak 21. Tolak bila cacat 22 atau lebih."],
])("T23.5 explains the %s", async (_clause, ...values) => {
    const popover = await openSteps();
    for (const value of values) expect(popover.getByText(value)).toBeDefined();
});
it("T23.5 names the provisional source", async () => {
    expect((await openSteps(provisional)).getByText("Terima fisik, sementara")).toBeDefined();
});
it.each([
    [openRange, "600.000 pcs", "500.001 dan seterusnya"],
    [single, "1 pcs", "2–8"],
] as const)("T23.5 displays the returned range $2 for $1", async (plan, lot, range) => {
    const popover = await openSteps(plan);
    expect(popover.getByText(lot)).toBeDefined();
    expect(popover.getByText(range)).toBeDefined();
});
it("T23.5 opens the returned standard slug from Lihat Standar", async () => {
    const history = await showLots([live], "PCS", [standardRead]);
    fireEvent.click(screen.getByRole("button", { name: steps }));
    fireEvent.click(screen.getByRole("link", { name: "Lihat Standar" }));
    await screen.findByText("Halaman standar");
    expect(history.location.pathname).toBe("/qc/sampling-standard/std-historical");
});
it.each([
    { plan: eighteen, quantity: 18, cause: cellSize, other: limit },
    { plan: two, quantity: 2, cause: limit, other: cellSize },
    { plan: { ...two, lot_qty: 1, sample_size: 1, ac: 0, re: 1 }, quantity: 1, cause: limit, other: cellSize },
])("T23.6 explains the one full-inspection cause for lot $quantity", async ({ plan, cause, other }) => {
    const popover = await openSteps(plan);
    expect(popover.getByText(cause)).toBeDefined();
    expect(popover.queryByText(other)).toBeNull();
});
it.each([
    { plan: eighteen, quantity: 18, capped: false }, { plan: two, quantity: 2, capped: true },
    { plan: { ...two, lot_qty: 1, sample_size: 1, ac: 0, re: 1 }, quantity: 1, capped: true },
])("T23.6 shows the Ac note for lot $quantity only when capped ($capped)", async ({ plan, capped }) => {
    const popover = await openSteps(plan);
    expect(Boolean(popover.queryByText(cap))).toBe(capped);
});
it("T23.8 opens steps on five lots with exactly one detail read", async () => {
    await showLots(Array.from({ length: 5 }, () => live), "PCS", [standardRead]);
    const buttons = screen.getAllByRole("button", { name: steps });
    expect(buttons).toHaveLength(5);
    for (const button of buttons) {
        fireEvent.click(button);
        const popover = within(screen.getByRole("dialog", { name: steps }));
        fireEvent.focus(popover.getByRole("link", { name: "Lihat Standar" }));
        fireEvent.keyDown(document.activeElement!, { key: "Escape" });
        await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    }
    expect(vi.mocked(incomingService.detail).mock.calls).toEqual([["inc-1", expect.any(Function)]]);
    expect(loadVersion.mock.calls).toEqual([]);
    expect(vi.mocked(fetch).mock.calls).toEqual([]);
});
// sampling-standard-simplify AC13, AC23: the plan of the default version carries its name, also for a reader of the
// Incoming without qc:sampling-standard:read. That reader gets no link to the version page it cannot open.
const umum: QCSamplingPlanApplicableDTO = {
    ...live, level: "II", lot_min: 501, lot_max: 1200, lot_qty: 1000, cell_sample_size: 80, cell_ac: 7, sample_size: 80, ac: 7, re: 8,
    standard: { slug: "umum-aql-4", version_number: 3, document_code: "", revision: "", name: "Umum AQL 4,0", is_default: true },
};
it("T18 AC13 AC23 shows the version name in the lot cell and the steps without a link for a reader without the standard key", async () => {
    const popover = await openSteps(umum);
    const cell = within(screen.getByRole("cell", { name: /80 pcs · Ac 7 \/ Re 8/ }));
    expect(cell.getByText("80 pcs · Ac 7 / Re 8")).toBeDefined();
    expect(cell.getByText("Umum AQL 4,0")).toBeDefined();
    expect(popover.getByText("Umum AQL 4,0")).toBeDefined();
    expect(popover.queryByRole("link", { name: "Lihat Standar" })).toBeNull();
});
it("T18 AC23 offers Lihat Standar with qc:sampling-standard:read", async () => {
    const popover = await openSteps(umum, [standardRead]);
    expect(popover.getByRole("link", { name: "Lihat Standar" })).toBeDefined();
});

it("T23.8 exposes the plan cell and steps to a reader with only the read grants", async () => {
    const popover = await openSteps();
    expect(screen.getByRole("cell", { name: /315 pcs · Ac 21 \/ Re 22/ })).toBeDefined();
    expect(popover.getByText("Versi 1")).toBeDefined();
});
it("T23.8 removes the lot, plan cell and open steps after a 403 detail read", async () => {
    await openSteps();
    vi.mocked(incomingService.detail).mockRejectedValueOnce(new ApiClientError(403, "Akses ditolak"));
    await act(() => client.refetchQueries({ type: "active" }));
    await screen.findByRole("alert");
    expect(screen.queryByText("LOT-0")).toBeNull();
    expect(screen.queryByRole("columnheader", { name: "Rencana Sampling" })).toBeNull();
    expect(screen.queryByText("315 pcs · Ac 21 / Re 22")).toBeNull();
    expect(screen.queryByRole("button", { name: steps })).toBeNull();
    expect(screen.queryByRole("dialog", { name: steps })).toBeNull();
});
