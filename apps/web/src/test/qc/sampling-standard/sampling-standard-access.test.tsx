/** @vitest-environment jsdom */
import { act, cleanup, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, createRootRoute, createRoute, createRouter, RouterProvider } from "@tanstack/react-router";
import { createStore, Provider } from "jotai";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { QCInspectionLevel } from "@erp/shared";
import type { ResponseQCSamplingStandardDTO } from "@erp/shared/qc/sampling-standard/sampling-standard.schema";
import { currentUserAtom } from "@/features/auth/auth.store";
import { requireSamplingStandardRead } from "@/features/qc/sampling-standard/require-sampling-standard-read";
import { SamplingStandardPage } from "@/features/qc/sampling-standard/components/sampling-standard-page";
import { samplingStandardKeys } from "@/features/qc/sampling-standard/sampling-standard.queries";
import { watchSamplingStandardScope } from "@/features/qc/sampling-standard/sampling-standard-scope";

// Cases T46.1 and T46.2 of docs/plans/2026-12-04-qc-sampling-standard.md: QA finding Q1 (FS01). A grant change while the
// version page stays mounted. The route guard runs on entry only; the page guard and the scope watcher cover the rest.

const service = vi.hoisted(() => ({ detail: vi.fn(), publish: vi.fn(), remove: vi.fn() }));
vi.mock("@/features/qc/sampling-standard/sampling-standard.service", () => service);
const slug = "standard-1";
const versionPath = "/qc/sampling-standard/" + slug;
const bounds = [8, 15, 25, 50, 90, 150, 280, 500, 1200, 3200, 10000, 35000, 150000, 500000, null];
const draft: ResponseQCSamplingStandardDTO = {
    slug, name: "Umum AQL 4,0", status: "DRAFT", version_number: null, version: 3, is_default: false, iso_based: false,
    effective_from: "2026-12-05", default_level: "III", aql: 2.125, full_inspection_limit: 3,
    document_code: "", revision: "", basis: "ISO 2859", notes: "Inspeksi awal",
    created_at: new Date("2026-12-02T03:45:00Z"), created_by: "staff@example.test",
    published_at: null, published_by: null,
    ranges: bounds.map((lot_max, i) => ({
        lot_min: i === 0 ? 2 : Number(bounds[i - 1]) + 1, lot_max,
        cells: [...QCInspectionLevel].reverse().map((level) => ({
            level, sample_size: 20, ac: 1, re: 2, iso_sample_size: null, iso_ac: null, is_corrected: null,
        })),
    })),
};
const manager = {
    id: "staff", role: "STAFF" as const, status: "ACTIVE" as const, email: draft.created_by,
    permissions: ["qc:incoming:read", "qc:sampling-standard:read", "qc:sampling-standard:write", "qc:sampling-standard:publish"], profile: { first_name: "QC", last_name: null, photo: null },
};
let client: QueryClient;
let store: ReturnType<typeof createStore>;

beforeEach(() => {
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    store = createStore();
    store.set(currentUserAtom, manager);
    vi.resetAllMocks();
    vi.spyOn(window, "scrollTo").mockImplementation(() => {});
});
afterEach(() => { cleanup(); client.clear(); vi.restoreAllMocks(); });

async function load() {
    service.detail.mockResolvedValueOnce(draft);
    const root = createRootRoute();
    const list = createRoute({ getParentRoute: () => root, path: "/qc/sampling-standard" });
    const detail = createRoute({
        getParentRoute: () => root, path: "/qc/sampling-standard/$slug",
        beforeLoad: () => requireSamplingStandardRead({ context: { store } }),
        component: () => <SamplingStandardPage slug={slug} />,
    });
    const router = createRouter({ routeTree: root.addChildren([list, detail]), history: createMemoryHistory({ initialEntries: [versionPath] }) });
    await router.load();
    render(<Provider store={store}><QueryClientProvider client={client}><RouterProvider router={router} /></QueryClientProvider></Provider>);
    await screen.findByRole("heading", { level: 1, name: draft.name });
}

it("T46.1 hides the draft notes and the actor email when the read grant goes while the page is open (FS01)", async () => {
    await load();
    expect(screen.getByText(draft.notes)).toBeTruthy();
    expect(screen.getByText(draft.created_by, { exact: false })).toBeTruthy();

    act(() => store.set(currentUserAtom, { ...manager, permissions: [] }));

    expect(screen.queryByRole("button", { name: "Ubah" })).toBeNull();
    expect(screen.queryByText(draft.notes)).toBeNull();
    expect(screen.queryByText(draft.created_by, { exact: false })).toBeNull();
    expect(service.detail).toHaveBeenCalledTimes(1);
});

it("T46.1 keeps the page when only the write and publish grants go; the read grant stays", async () => {
    await load();

    act(() => store.set(currentUserAtom, { ...manager, permissions: ["qc:sampling-standard:read"] }));

    expect(screen.queryByRole("button", { name: "Ubah" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Terbitkan" })).toBeNull();
    expect(await screen.findByText(draft.notes)).toBeTruthy();
});

it("T17 AC23 hides the page when the standard read grant goes and only Incoming read stays (FS01)", async () => {
    await load();

    act(() => store.set(currentUserAtom, { ...manager, permissions: ["qc:incoming:read", "qc:incoming:decide"] }));

    expect(screen.queryByText(draft.notes)).toBeNull();
    expect(screen.queryByText(draft.created_by, { exact: false })).toBeNull();
    expect(service.detail).toHaveBeenCalledTimes(1);
});

it("T46.2 a change of the session or its grants removes every cached sampling standard read", () => {
    const stop = watchSamplingStandardScope(client, store);
    client.setQueryData(samplingStandardKeys.detail(slug), draft);
    client.setQueryData(samplingStandardKeys.list({ page: 2 }), { items: [] });
    client.setQueryData(["qc.incoming", "detail", "inc-1"], { slug: "inc-1" });

    store.set(currentUserAtom, { ...manager, permissions: ["qc:sampling-standard:read"] });

    expect(client.getQueryData(samplingStandardKeys.detail(slug))).toBeUndefined();
    expect(client.getQueryData(samplingStandardKeys.list({ page: 2 }))).toBeUndefined();
    expect(client.getQueryData(["qc.incoming", "detail", "inc-1"])).toEqual({ slug: "inc-1" });
    stop();
});
