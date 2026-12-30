/** @vitest-environment jsdom */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, createRootRoute, createRoute, createRouter, Outlet, RouterProvider } from "@tanstack/react-router";
import { createStore, Provider } from "jotai";
import { ResponsePurchaseOrderSchema, type ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { currentUserAtom } from "@/features/auth/auth.store";
import { ApiClientError, ApiOutcomeUnknownError } from "@/lib/api";
import { formatQuantity, formatQuantityWithUnit } from "@/lib/utils";
import { notificationAtom } from "@/shared/store";
import { purchasePoKeys } from "@/features/purchase/po/po.queries";
import { PurchaseOrderDetailPage } from "@/features/purchase/po/components/po-detail-page";

// T22 (plan N17): the PO detail page and the cancel dialog against the raw JSON that T21 recorded from the real routes.
// The file is read as a file; the web app never imports across the apps.
//
// Case to golden row (X1-R1-F4): the same mapping as the header of `apps/api/src/test/purchase/po/po.cancel-dialog.integration.test.ts`.
//   C1 → G1 first step only (the fixture holds one step); C4 → G3; C5 → G4; C6 step a → G5; C7 → G11; C8 → G15; C9 → G13; C10 → G14.
//   C2, C3, C11, C12, and C13 have no golden row (their AC is a route or UI check).

const apiFetchMock = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/lib/api")>()),
    apiFetch: apiFetchMock,
}));

class ResizeObserverMock { observe() {} unobserve() {} disconnect() {} }
globalThis.ResizeObserver = ResizeObserverMock;

type CancellationBody = Array<{ item_slug: string; cancel_qty: number; manual_cancel_qty: number; cancel_unit: string; allocation_cancellations: Array<{ work_order_id: number; cancel_qty: number }> }>;
type FormExpectation = {
    line_open: number;
    line_room: number;
    bucket_rooms: number[];
    typed: { allocations: number[]; manual: number };
    checkbox: null | { enabled: boolean; allocations?: number[]; manual?: number };
};
type FixtureStep = {
    id: string;
    ac: string;
    resend_of?: string;
    form: FormExpectation;
    body: CancellationBody;
    status: number;
    expected_version: number;
    before: unknown;
    response?: unknown;
    /** The raw GET of the PO right after the step (200 steps only): the page reads it apart from the PATCH answer (X1-R1-F3). */
    detail_after?: unknown;
    error_body?: unknown;
};
type FixtureCase = { ac: string; steps: FixtureStep[] };

const FIXTURE_PATH = resolve(__dirname, "../../../../../api/src/test/purchase/po/po.cancel-dialog.fixture.json");
const STAMP = "2026-12-25T00:00:00.000Z";
// The fixture holds placeholders for volatile values; a date field needs a real date to parse.
// `po_date_rule` holds the month and the year as `<now>`; the pinned clock gives December 2026.
const PINNED_PARTS: Record<string, number> = { month: 12, year: 2026 };
const revive = (value: unknown, key = ""): unknown => {
    if (value === "<now>" && key in PINNED_PARTS) return PINNED_PARTS[key];
    if (value === "<timestamp>" || value === "<now>") return STAMP;
    if (Array.isArray(value)) return value.map((entry) => revive(entry));
    if (typeof value === "object" && value !== null) return Object.fromEntries(Object.entries(value).map(([name, entry]) => [name, revive(entry, name)]));
    return value;
};
const fixture: { cases: Record<string, FixtureCase> } = revive(JSON.parse(readFileSync(FIXTURE_PATH, "utf8"))) as { cases: Record<string, FixtureCase> };
const parsePo = (raw: unknown): ResponsePurchaseOrderDTO => ResponsePurchaseOrderSchema.parse(raw);

const REASON = "Tutup sisa PO";
const allSteps = Object.entries(fixture.cases).flatMap(([caseId, entry]) => entry.steps.map((step) => ({ caseId, step, title: `${caseId} step ${step.id} (${step.ac})` })));
const sentSteps = allSteps.filter(({ step }) => step.status === 200);
const blockedSteps = allSteps.filter(({ step }) => step.status === 422);
const closeSteps = allSteps.filter(({ step }) => step.form.checkbox?.enabled === true && step.status === 200);
const disabledCheckboxSteps = allSteps.filter(({ step }) => step.form.checkbox?.enabled === false);

let server: { detail: unknown; patches: Array<() => unknown> };
let client: QueryClient;
let store: ReturnType<typeof createStore>;

const detailPathOf = (slug: string) => `/purchase/po/${slug}`;
const cancelCallsOf = (slug: string) => apiFetchMock.mock.calls.filter(([path]) => path === `${detailPathOf(slug)}/cancel`);
const detailReadsOf = (slug: string) => apiFetchMock.mock.calls.filter(([path, options]) => path === detailPathOf(slug) && options?.method === undefined);
const expectedCall = (step: FixtureStep) => [`/purchase/po/${slugOf(step)}/cancel`, expect.objectContaining({
    method: "PATCH",
    // BR23: the cancel carries the key of one attempt.
    json: { expected_version: step.expected_version, reason: REASON, idempotency_key: expect.stringMatching(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/), cancellations: step.body },
    throwOnUnknownOutcome: true,
})];
const slugOf = (step: FixtureStep) => parsePo(step.before).slug;
/** The PATCH of a 200 step: it answers with the recorded PATCH body, and every GET after it reads the recorded GET body (X1-R1-F3). */
const commits = (step: FixtureStep) => () => { server.detail = step.detail_after; return step.response; };

beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(STAMP));
    apiFetchMock.mockReset();
    server = { detail: undefined, patches: [] };
    apiFetchMock.mockImplementation(async (path: string, options?: { method?: string }) => {
        if (path.startsWith("/purchase/po/") && path.endsWith("/cancel") && options?.method === "PATCH") {
            const next = server.patches.shift();
            if (!next) throw new Error(`Unplanned PATCH ${path}`);
            return next();
        }
        if (server.detail !== undefined && path === detailPathOf(parsePo(server.detail).slug) && options?.method === undefined) return structuredClone(server.detail);
        // T76: the detail of a PO with a waiting revision reads its revision list; the twin answers it empty.
        if (path === `${detailPathOf(parsePo(server.detail ?? {}).slug)}/revisions` && options?.method === undefined) return { items: [] };
        if (path === "/master/exchange-rates") return { id: "a4d25d16-9fd5-497f-8cd2-560291cdfb55", base: "IDR", rates: {}, fetched_at: STAMP, stale: false };
        return { items: [], total: 0, page: 1, take: 100, query: {} };
    });
});
afterEach(() => vi.useRealTimers());

function renderPage(before: unknown, permissions = ["purchase:po:local:read", "purchase:po:local:order"]) {
    const po = parsePo(before);
    server.detail = before;
    const root = createRootRoute({ component: Outlet });
    const application = createRoute({ getParentRoute: () => root, id: "(application)", component: Outlet });
    const purchase = createRoute({ getParentRoute: () => application, path: "/purchase/po/$slug/", component: PurchaseOrderDetailPage });
    const router = createRouter({ routeTree: root.addChildren([application.addChildren([purchase])]), history: createMemoryHistory({ initialEntries: [`/purchase/po/${po.slug}/`] }) });
    client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    store = createStore();
    store.set(currentUserAtom, { id: "a", email: "a@test.local", status: "ACTIVE", role: "STAFF", permissions, profile: { first_name: "A", last_name: null, photo: null } });
    client.setQueryData(purchasePoKeys.detail(po.slug), po);
    return { po, ...render(<Provider store={store}><QueryClientProvider client={client}><RouterProvider router={router} /></QueryClientProvider></Provider>) };
}

async function openDialog() {
    fireEvent.keyDown(await screen.findByRole("button", { name: "Aksi lainnya" }), { key: "Enter" });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Batalkan Sisa" }));
    return screen.findByRole("dialog", { name: "Batalkan Sisa PO" });
}

/** The rendered rooms of the form expectation: Open, the line room, and the room of each WO bucket (BR5, BR13). */
function expectRooms(dialog: HTMLElement, po: ResponsePurchaseOrderDTO, form: FormExpectation) {
    const line = po.items![0]!;
    const unit = line.unit.name;
    expect(within(dialog).getByText(`Open ${formatQuantityWithUnit(form.line_open, unit)}`)).toBeDefined();
    expect(within(dialog).getByText(`Bisa dibatalkan ${formatQuantityWithUnit(form.line_room, unit)}`)).toBeDefined();
    expect(line.allocations).toHaveLength(form.bucket_rooms.length);
    line.allocations.forEach((allocation, index) => {
        expect(within(dialog).getByText(`WO #${allocation.work_order_id} (${allocation.month}/${allocation.year}) · sisa ${formatQuantityWithUnit(form.bucket_rooms[index]!, unit)}`)).toBeDefined();
    });
}

const field = (dialog: HTMLElement, label: string) => within(dialog).getAllByLabelText(label)[0] as HTMLInputElement;
const typeInto = (dialog: HTMLElement, label: string, value: number) => {
    const input = field(dialog, label);
    if (input.value !== String(value)) fireEvent.change(input, { target: { value: String(value) } });
};
const reason = (dialog: HTMLElement) => fireEvent.change(within(dialog).getByLabelText("Catatan pembatalan"), { target: { value: REASON } });
const sumCents = (values: number[]) => values.reduce((sum, value) => sum + Math.round(value * 100), 0) / 100;
const bucketLabel = (po: ResponsePurchaseOrderDTO, index: number) => `Batal alokasi WO ${po.items![0]!.allocations[index]!.work_order_id}`;

function expectSplit(dialog: HTMLElement, po: ResponsePurchaseOrderDTO, allocations: number[], manual: number, total: number) {
    allocations.forEach((value, index) => expect(field(dialog, bucketLabel(po, index)).value).toBe(String(value)));
    expect(field(dialog, "Manual").value).toBe(String(manual));
    expect(field(dialog, "Jumlah dibatalkan").value).toBe(String(total));
}

const save = (dialog: HTMLElement) => fireEvent.click(within(dialog).getByRole("button", { name: "Ajukan Pembatalan" }));
const saveAndSettle = async (dialog: HTMLElement) => { await act(async () => { save(dialog); await new Promise((resolve) => setTimeout(resolve, 0)); }); };

/**
 * The line row of the PurchaseOrderLinesTable: a cell by its column header text. Another table of the page also has an
 * "Open" header, so the table is the one with the "Dibatalkan" header.
 */
function linesTableCell(column: string): string {
    const table = screen.getByRole("columnheader", { name: "Dibatalkan" }).closest("table")!;
    const headers = within(table).getAllByRole("columnheader");
    const index = headers.findIndex((header) => header.textContent === column);
    return within(within(table).getAllByRole("row")[1]!).getAllByRole("cell")[index]!.textContent ?? "";
}

/** After a 200: the toast, the closed dialog, the "after" detail in the cache, and the screen that stays (AC34). */
async function expectAfter(step: FixtureStep) {
    const after = parsePo(step.response);
    await waitFor(() => expect(store.get(notificationAtom).message).toBe("Pembatalan diajukan untuk persetujuan"));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Batalkan Sisa PO" })).toBeNull());
    await waitFor(() => expect(client.getQueryData<ResponsePurchaseOrderDTO>(purchasePoKeys.detail(after.slug))).toEqual(after));
    if (after.status === "CANCELLED") {
        expect(await screen.findByText("Cancelled At")).toBeDefined();
        return;
    }
    const line = after.items![0]!;
    const summary = screen.getByRole("table", { name: "Item PO" });
    const row = within(summary).getAllByRole("row")[1]!;
    expect(within(row).getByText(`Dibatalkan ${formatQuantity(line.cancelled_qty)}`)).toBeDefined();
    expect(within(row).getByText(`Open ${formatQuantity(line.open_qty)}`)).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Lihat Rincian" }));
    await waitFor(() => expect(linesTableCell("Dibatalkan")).toBe(formatQuantity(line.cancelled_qty)));
    expect(linesTableCell("Open")).toBe(formatQuantity(line.open_qty));
}

const PO_QUANTITY_KEYS = ["ordered_qty", "net_received_qty", "missing_qty", "cancelled_qty", "open_qty", "item_quantities"] as const;
const LINE_QUANTITY_KEYS = ["slug", "ordered_qty", "net_received_qty", "missing_qty", "cancelled_qty", "open_qty", "manual_qty", "allocations"] as const;
const pick = (source: Record<string, unknown>, keys: readonly string[]) => Object.fromEntries(keys.map((key) => [key, source[key]]));
/** The status, the version, the quantities of the PO and of each line, and `cancel_capacity` (the same list as the api T21 test). */
const agreedValuesOf = (raw: unknown) => {
    const data = raw as Record<string, unknown>;
    return {
        status: data.status, version: data.version, ...pick(data, PO_QUANTITY_KEYS), cancel_capacity: data.cancel_capacity,
        items: (data.items as Array<Record<string, unknown>>).map((item) => pick(item, LINE_QUANTITY_KEYS)),
    };
};

/** After a 200 step the page reads the PO again: the cache then holds the GET body, which must agree with the PATCH answer (X1-R1-F3). */
async function expectGetAgreesWithPatch(step: FixtureStep) {
    const slug = parsePo(step.response).slug;
    const readsBefore = detailReadsOf(slug).length;
    await act(async () => { await client.refetchQueries({ queryKey: purchasePoKeys.detail(slug) }); });
    expect(detailReadsOf(slug)).toHaveLength(readsBefore + 1);
    const read = client.getQueryData<ResponsePurchaseOrderDTO>(purchasePoKeys.detail(slug));
    expect(read).toEqual(parsePo(step.detail_after));
    expect(agreedValuesOf(read)).toEqual(agreedValuesOf(parsePo(step.response)));
}

describe("the GET after each 200 step agrees with the PATCH answer (X1-R1-F3)", () => {
    test.each(sentSteps)("$title: status, version, quantities, and cancel_capacity are the same", ({ step }) => {
        expect(step.detail_after).toBeDefined();
        expect(agreedValuesOf(step.detail_after)).toEqual(agreedValuesOf(step.response));
    });
});

describe("PO cancel dialog, typed path on every step (N17)", () => {
    test.each(sentSteps.filter(({ step }) => step.resend_of === undefined))("$title: the typed buckets send exactly the file body", async ({ step }) => {
        server.patches.push(commits(step));
        const { po } = renderPage(step.before);
        const dialog = await openDialog();
        expectRooms(dialog, po, step.form);
        reason(dialog);
        step.form.typed.allocations.forEach((value, index) => typeInto(dialog, bucketLabel(po, index), value));
        typeInto(dialog, "Manual", step.form.typed.manual);
        expectSplit(dialog, po, step.form.typed.allocations, step.form.typed.manual, sumCents([...step.form.typed.allocations, step.form.typed.manual]));
        save(dialog);
        await waitFor(() => expect(cancelCallsOf(po.slug)).toHaveLength(1));
        expect(cancelCallsOf(po.slug)).toEqual([expectedCall(step)]);
        await expectAfter(step);
        await expectGetAgreesWithPatch(step);
    });

    test.each(blockedSteps)("$title: the typed total above the room shows its field message and sends nothing", async ({ step }) => {
        const { po } = renderPage(step.before);
        const dialog = await openDialog();
        expectRooms(dialog, po, step.form);
        reason(dialog);
        step.form.typed.allocations.forEach((value, index) => typeInto(dialog, bucketLabel(po, index), value));
        const unit = po.items![0]!.unit.name;
        expect(within(dialog).getByText(`Qty pembatalan melebihi sisa yang bisa dibatalkan (${formatQuantityWithUnit(step.form.line_room, unit)})`)).toBeDefined();
        await saveAndSettle(dialog);
        expect(cancelCallsOf(po.slug)).toEqual([]);
    });
});

describe("PO cancel dialog, the 'Batalkan sisa' checkbox on each close step (N17)", () => {
    test.each(closeSteps)("$title: the checkbox fills the split of the file and sends the empty split", async ({ step }) => {
        server.patches.push(commits(step));
        const { po } = renderPage(step.before);
        const dialog = await openDialog();
        expectRooms(dialog, po, step.form);
        reason(dialog);
        const checkbox = within(dialog).getByRole("checkbox", { name: "Batalkan sisa" });
        expect(checkbox).toHaveProperty("disabled", false);
        fireEvent.click(checkbox);
        expectSplit(dialog, po, step.form.checkbox!.allocations!, step.form.checkbox!.manual!, step.form.line_open);
        save(dialog);
        await waitFor(() => expect(cancelCallsOf(po.slug)).toHaveLength(1));
        expect(cancelCallsOf(po.slug)).toEqual([expectedCall(step)]);
        await expectAfter(step);
        await expectGetAgreesWithPatch(step);
    });

    test.each(disabledCheckboxSteps)("$title: the checkbox is off with the room-known text and its partial offer", async ({ step }) => {
        const { po } = renderPage(step.before);
        const dialog = await openDialog();
        expectRooms(dialog, po, step.form);
        const unit = po.items![0]!.unit.name;
        expect(within(dialog).getByRole("checkbox", { name: "Batalkan sisa" })).toHaveProperty("disabled", true);
        expect(within(dialog).getByText(/Tidak bisa batalkan semua sisa: sebagian sisa masih tertahan Incoming/)).toBeDefined();
        expect(within(dialog).getByText(`Anda bisa membatalkan sebagian sampai ${formatQuantityWithUnit(step.form.line_room, unit)}.`)).toBeDefined();
    });

    // X1-R1-F2 (AC26): the dialog loaded a bound of 100 PCS; an Incoming took 60 PCS after that read, so the server refuses the close.
    test("C11: the loaded bound is 100 PCS, the PATCH answers the 422 of C11, and the field of the line shows the server message", async () => {
        const step = fixture.cases.C11!.steps[0]!;
        const loaded = structuredClone(step.before) as { cancel_capacity: Record<string, { room_qty: number; allocations: Record<string, number> }> };
        const po = parsePo(step.before);
        const line = po.items![0]!;
        loaded.cancel_capacity[line.slug] = { room_qty: 100, allocations: Object.fromEntries(line.allocations.map((allocation) => [String(allocation.work_order_id), 100])) };
        const refusal = step.error_body as { message: string; details: Array<{ path: Array<string | number>; message: string }> };
        expect(step.status).toBe(422);
        expect(refusal.details).toEqual([{ path: ["cancellations", 0, "cancel_qty"], message: refusal.message }]);
        server.patches.push(() => { throw new ApiClientError(422, refusal.message, step.error_body); });
        renderPage(loaded);
        const dialog = await openDialog();
        expect(within(dialog).getByText("Bisa dibatalkan 100 PCS")).toBeDefined();
        reason(dialog);
        const checkbox = within(dialog).getByRole("checkbox", { name: "Batalkan sisa" });
        expect(checkbox).toHaveProperty("disabled", false);
        fireEvent.click(checkbox);
        save(dialog);
        await waitFor(() => expect(cancelCallsOf(po.slug)).toHaveLength(1));
        expect(cancelCallsOf(po.slug)).toEqual([expectedCall(step)]);
        const message = await within(dialog).findByText(refusal.message);
        expect(message.closest("[data-cancel-line]")?.getAttribute("data-cancel-line")).toBe(line.slug);
        expect(screen.getByRole("dialog", { name: "Batalkan Sisa PO" })).toBeDefined();
        expect(store.get(notificationAtom).message).not.toBe("Pembatalan diajukan untuk persetujuan");
        expect(within(dialog).getByRole("button", { name: "Ajukan Pembatalan" })).toHaveProperty("disabled", false);
    });

    test("C11 and C13 name their partial offer: 40 PCS and 70 PCS (AC26)", async () => {
        for (const [caseId, offer] of [["C11", "sampai 40 PCS."], ["C13", "sampai 70 PCS."]] as const) {
            const { unmount } = renderPage(fixture.cases[caseId]!.steps[0]!.before);
            const dialog = await openDialog();
            expect(within(dialog).getByText(new RegExp(`Anda bisa membatalkan sebagian ${offer.replace(".", "\\.")}$`))).toBeDefined();
            unmount();
        }
    });
});

describe("PO cancel dialog, values that only the browser can break (N17)", () => {
    test("C12 (AC32): 0.10 + 0.20 is 0.30 in the body, not a float sum", async () => {
        const step = fixture.cases.C12!.steps[0]!;
        server.patches.push(commits(step));
        const { po } = renderPage(step.before);
        const dialog = await openDialog();
        reason(dialog);
        typeInto(dialog, bucketLabel(po, 0), 0.1);
        typeInto(dialog, "Manual", 0.2);
        expect(field(dialog, "Jumlah dibatalkan").value).toBe("0.3");
        save(dialog);
        await waitFor(() => expect(cancelCallsOf(po.slug)).toHaveLength(1));
        const json = (cancelCallsOf(po.slug)[0]![1] as { json: { cancellations: CancellationBody } }).json;
        expect(json.cancellations[0]!.cancel_qty).toBe(0.3);
        expect(json.cancellations[0]!.manual_cancel_qty).toBe(0.2);
        expect(cancelCallsOf(po.slug)).toEqual([expectedCall(step)]);
    });

    // T14 (BR21): the cancel of the open quantity is a request. The PO keeps its status and its quantities until an Approver PO decides.
    test("C8 (AC13): after the close request the lines table keeps Dibatalkan 0 and Open 0,01, and the banner shows the waiting request", async () => {
        const step = fixture.cases.C8!.steps[0]!;
        server.patches.push(commits(step));
        const { po } = renderPage(step.before);
        const dialog = await openDialog();
        reason(dialog);
        fireEvent.click(within(dialog).getByRole("checkbox", { name: "Batalkan sisa" }));
        save(dialog);
        await waitFor(() => expect(cancelCallsOf(po.slug)).toHaveLength(1));
        expect(await screen.findByText("Revisi menunggu persetujuan")).toBeDefined();
        fireEvent.click(screen.getByRole("button", { name: "Lihat Rincian" }));
        expect(linesTableCell("Dibatalkan")).toBe("0");
        expect(linesTableCell("Open")).toBe("0,01");
        expect(store.get(notificationAtom).message).toBe("Pembatalan diajukan untuk persetujuan");
    });

    test("C7 (AC12): the close request of 0.02 keeps the PO active, and the banner shows the Cancel Sisa request", async () => {
        const step = fixture.cases.C7!.steps[0]!;
        server.patches.push(commits(step));
        const { po } = renderPage(step.before);
        const dialog = await openDialog();
        reason(dialog);
        typeInto(dialog, "Manual", 0.02);
        save(dialog);
        await waitFor(() => expect(cancelCallsOf(po.slug)).toEqual([expectedCall(step)]));
        expect(cancelCallsOf(po.slug)[0]![1]).toMatchObject({ json: { cancellations: [{ cancel_qty: 0.02, manual_cancel_qty: 0, allocation_cancellations: [] }] } });
        const banner = (await screen.findByText("Revisi menunggu persetujuan")).closest("[role=alert]") as HTMLElement;
        expect(banner.textContent).toContain("Cancel Sisa");
        expect(screen.queryByText("Cancelled At")).toBeNull();
    });
});

describe("PO cancel dialog, a resend after a lost answer (AC22, AC23, AC34)", () => {
    test("C2: Kirim Ulang answers 409; the dialog shows the after values and keeps the line open; the page keeps the active detail until it closes", async () => {
        const first = fixture.cases.C2!.steps.find((step) => step.id === "a")!;
        const resend = fixture.cases.C2!.steps.find((step) => step.id === "b")!;
        expect(resend.resend_of).toBe("a");
        expect(resend.body).toEqual(first.body);
        // The first send commits on the server, but its answer is lost.
        server.patches.push(() => { server.detail = first.detail_after; throw new ApiOutcomeUnknownError("network", new TypeError("offline")); });
        const conflict = resend.error_body as { message: string };
        server.patches.push(() => { throw new ApiClientError(409, conflict.message, resend.error_body); });
        const { po } = renderPage(first.before);
        const dialog = await openDialog();
        reason(dialog);
        first.form.typed.allocations.forEach((value, index) => typeInto(dialog, bucketLabel(po, index), value));
        typeInto(dialog, "Manual", first.form.typed.manual);
        save(dialog);
        expect(await screen.findByText("Status penyimpanan belum pasti")).toBeDefined();
        const readsBefore = detailReadsOf(po.slug).length;
        fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));
        // The 409 starts one reload of the detail; its answer is applied at once, with no click on "Periksa Data".
        const after = parsePo(first.response);
        const unit = after.items![0]!.unit.name;
        expect(await within(dialog).findByText(`Dibatalkan ${formatQuantityWithUnit(after.items![0]!.cancelled_qty, unit)}`)).toBeDefined();
        expect(detailReadsOf(po.slug)).toHaveLength(readsBefore + 1);
        expect(cancelCallsOf(po.slug)).toEqual([expectedCall(first), expectedCall(resend)]);
        // T14: the first send stored a request, not a cancel. The PO stays active with open quantity and a waiting revision.
        // T14: a request takes no open quantity, so the sent line stays open and keeps its Manual input (it is no longer read-only, AC23 of the old cancel).
        expect(after.items![0]!.open_qty).toBeGreaterThan(0);
        expect(within(dialog).getAllByLabelText("Manual").length).toBeGreaterThan(0);
        expect(after.status).toBe("ORDERED");
        expect(after.pending_revision?.type).toBe("CANCEL_REMAINDER");
        expect(screen.getByRole("dialog", { name: "Batalkan Sisa PO" })).toBeDefined();
        expect(screen.queryByText("Cancelled At")).toBeNull();
        fireEvent.click(within(dialog).getByRole("button", { name: "Batal" }));
        expect(await screen.findByText("Revisi menunggu persetujuan")).toBeDefined();
        expect(screen.queryByText("Cancelled At")).toBeNull();
        expect(screen.queryByRole("dialog", { name: "Batalkan Sisa PO" })).toBeNull();
    });
});

describe("PO cancel dialog, the quantity of a resend after Periksa Data (R2-F1, AC23)", () => {
    test("a GET that answers the same version resets the inputs, and the dialog shows the quantity that Kirim Ulang sends", async () => {
        const first = fixture.cases.C2!.steps.find((step) => step.id === "a")!;
        const sentLine = first.body[0]!;
        // QA1-F6: the dialog names the PO line unit (ROLL), never the contract marker `cancel_unit` ("LINE").
        expect(sentLine.cancel_unit).toBe("LINE");
        const sentQuantity = formatQuantityWithUnit(sentLine.cancel_qty, parsePo(first.before).items![0]!.unit.name);
        expect(sentQuantity).toBe("2 ROLL");
        // The first send never reached the server: the GET after it answers the same version.
        server.patches.push(() => { throw new ApiOutcomeUnknownError("network", new TypeError("offline")); });
        server.patches.push(() => { server.detail = first.detail_after; return first.response; });
        const { po } = renderPage(first.before);
        const dialog = await openDialog();
        reason(dialog);
        first.form.typed.allocations.forEach((value, index) => typeInto(dialog, bucketLabel(po, index), value));
        typeInto(dialog, "Manual", first.form.typed.manual);
        save(dialog);
        expect(await screen.findByText("Status penyimpanan belum pasti")).toBeDefined();
        fireEvent.click(screen.getByRole("button", { name: "Periksa Data" }));
        await waitFor(() => expect(field(dialog, "Jumlah dibatalkan").value).toBe("0"));
        // The input shows 0, so the screen names what "Kirim Ulang" sends.
        expect(within(dialog).getByText("Akan dikirim ulang")).toBeDefined();
        expect(within(dialog).getByText(`${po.items![0]!.item.sku} · ${sentQuantity}`)).toBeDefined();
        fireEvent.click(await screen.findByRole("button", { name: "Kirim Ulang" }));
        await waitFor(() => expect(cancelCallsOf(po.slug)).toEqual([expectedCall(first), expectedCall(first)]));
        // FQ08: the resend after the lost answer sends the key of the first send.
        const [sentFirst, sentAgain] = cancelCallsOf(po.slug).map(([, options]) => (options as { json: { idempotency_key: string } }).json.idempotency_key);
        expect(sentAgain).toBe(sentFirst);
    });
});
