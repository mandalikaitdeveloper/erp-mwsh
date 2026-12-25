// @vitest-environment jsdom
import { beforeEach, describe, expect, test, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Provider as JotaiProvider } from "jotai";
import { createStore } from "jotai/vanilla";
import { useState, type ReactNode } from "react";
import {
    ResponseRecommendationApprovePreviewSchema,
    ResponseRecommendationApproveSchema,
    type ResponseRecommendationApproveDTO,
    type ResponseRecommendationApprovePreviewDTO,
} from "@erp/shared/forecast/recommendation/recommendation-approval.schema";
import type { RecommendationUnitRefDTO, ResponseRecommendationUnitDTO } from "@erp/shared/forecast/recommendation/recommendation.schema";
import { ApiClientError, ApiOutcomeUnknownError } from "@/lib/api";
import { actAsTokenAtom } from "@/features/auth/auth.store";
import { recommendationApprovalKeys } from "@/features/purchase/po/recommendation-approval/recommendation-approval.queries";
import { errorAtom, notificationAtom } from "@/shared/store";

class ResizeObserverMock {
    observe() {}
    unobserve() {}
    disconnect() {}
}
globalThis.ResizeObserver = ResizeObserverMock;

const api = vi.hoisted(() => ({ apiFetch: vi.fn() }));
vi.mock("@/lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/api")>()), apiFetch: api.apiFetch }));

const permission = vi.hoisted(() => ({ keys: new Set<string>() }));
vi.mock("@/features/auth/use.permissions", () => {
    const has = (key: string) => permission.keys.has(key);
    return { usePermissions: () => ({ has, hasAny: (keys: string[]) => keys.some(has), hasAll: (keys: string[]) => keys.every(has) }) };
});
vi.mock("@tanstack/react-router", () => ({
    Link: ({ to, params, children, ...rest }: { to: string; params?: Record<string, string>; children: ReactNode }) => {
        const path = Object.entries(params ?? {}).reduce((acc, [key, value]) => acc.replace(`$${key}`, value), to);
        return <a href={path} {...rest}>{children}</a>;
    },
}));

import { useRecommendationCommandSlot, type RecommendationCommandSlot } from "@/features/forecast/recommendation/use.recommendation";
import {
    RecommendationApproveDialog,
    type ApproveEmptyRow,
    type ApproveReadyRow,
    type RecommendationApproveDialogProps,
} from "@/features/forecast/recommendation/components/recommendation-approve-dialog";
import { RecommendationApprovePreview } from "@/features/forecast/recommendation/components/recommendation-approve-preview";
import { RecommendationUnitPanel, type RecommendationPanelDialogContext } from "@/features/forecast/recommendation/components/recommendation-unit-panel";
import { RecommendationSignedDialogs } from "@/features/forecast/recommendation/components/recommendation-signed-dialogs";
import { PO_READ_KEY } from "@/features/forecast/recommendation/components/po-read-key";
import { FINGERPRINT, LIFECYCLE_ID, MAKER_ID } from "./fixtures";
import { newFlowUnit, RM_UNIT, withApprover, withMaker } from "./unit-panel.fixtures";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const PREVIEW_PATH = "/purchase/po/recommendation-approval/preview";
const APPROVE_PATH = "/purchase/po/recommendation-approval/approve";
const UNIT_PATH = "/forecast/recommendation/unit";
const ITEM_ID = "4a1b2c3d-5e6f-4a7b-8c9d-0e1f2a3b4c5d";

// ─── fake API ───────────────────────────────────────────────────────────────

type Body = { units: Array<{ mode: string; unit: { key: string; month: number } }>; grouping?: string; idempotency_key?: string };
let previews: (body: Body) => unknown;
let approves: () => unknown;
let unitResponse: ResponseRecommendationUnitDTO;

const rejection = (status: number, code: string, extra: Record<string, unknown> = {}) => new ApiClientError(status, code, { code, ...extra });
const lost = () => new ApiOutcomeUnknownError("network", new TypeError("offline"));
const callsTo = (path: string) => api.apiFetch.mock.calls.filter(([called]) => called === path);
const bodyOf = (call: unknown[] | undefined): Body => (call?.[1] as { json: Body }).json;
const lastBody = (path: string): Body => bodyOf(callsTo(path).at(-1));

const previewOf = (overrides: Record<string, unknown> = {}): ResponseRecommendationApprovePreviewDTO =>
    ResponseRecommendationApprovePreviewSchema.parse({
        unit_count: 3, work_order_count: 24, merge_po_count: 2, separate_po_count: 2, grouping_required: false,
        empty_unit_count: 0, skipped: [], min_buy_notes: [], ...overrides,
    });
/** A preview that counts the units of the request body, with equal PO counts (no grouping choice). */
const previewOfBody = (body: Body) => previewOf({ unit_count: body.units.length, work_order_count: body.units.length * 5 });

const approveRow = (unit: RecommendationUnitRefDTO, label: string, result: string, cause: string | null = null, extra: Record<string, unknown> = {}) =>
    ({ unit, label, result, cause, draft_pos: [], ...extra });
const approveAnswer = (counts: Partial<Record<"approved_count" | "already_approved_count" | "confirmed_empty_count" | "draft_po_count" | "skipped_count", number>>, results: Array<ReturnType<typeof approveRow>>, replayed = false): ResponseRecommendationApproveDTO =>
    ResponseRecommendationApproveSchema.parse({
        results, approved_count: 0, already_approved_count: 0, confirmed_empty_count: 0, draft_po_count: 0, skipped_count: 0, ...counts, replayed,
    });

beforeEach(() => {
    api.apiFetch.mockReset();
    permission.keys = new Set(["forecast:rm:read", "forecast:rm:submit", "forecast:rm:approve"]);
    previews = previewOfBody;
    approves = () => { throw new Error("no approve handler"); };
    unitResponse = newFlowUnit({ stage: "WAITING_APPROVAL", ...withMaker("Rina PPIC") });
    api.apiFetch.mockImplementation(async (path: string, options?: { json?: Body }) => {
        if (path === PREVIEW_PATH) return previews(options!.json!);
        if (path === APPROVE_PATH) return approves();
        if (path === UNIT_PATH) return unitResponse;
        if (path === `${UNIT_PATH}/draft-pos` || path === `${UNIT_PATH}/history`) return { items: [], total: 0, page: 1, take: 20 };
        if (path === "/me/signature") return { id: "7f6e5d4c-3b2a-4190-8f7e-6d5c4b3a2918", url: "https://files.example.com/sig.png", created_at: "2026-12-01T00:00:00.000Z" };
        throw new Error(`no handler for ${path}`);
    });
});

// ─── fixtures of the dialog (a fake unit list, never the Sheet) ─────────────

const guid = (prefix: string, index: number) => `${prefix}0000000-0000-4000-8000-${String(index).padStart(12, "0")}`;
const readyRows = (count: number, workOrders = 5, month = 1, from = 0): ApproveReadyRow[] =>
    Array.from({ length: count }, (_, index) => ({
        unit: { kind: "PRODEV", key: guid("0", from + index), month, year: 2027 }, label: `Prodev ${from + index + 1}`, fingerprint: FINGERPRINT,
        maker_sign_off_id: MAKER_ID, lifecycle_id: LIFECYCLE_ID, work_order_count: workOrders,
    }));
const emptyRows = (count: number, workOrders = 0, month = 1, from = 0): ApproveEmptyRow[] =>
    Array.from({ length: count }, (_, index) => ({
        unit: { kind: "PRODEV", key: guid("1", from + index), month, year: 2027 }, label: `Kosong ${from + index + 1}`, fingerprint: FINGERPRINT,
        lifecycle_id: LIFECYCLE_ID, work_order_count: workOrders,
    }));

let store: ReturnType<typeof createStore>;
let client: QueryClient;
function providers(ui: ReactNode) {
    store = createStore();
    client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    return render(<JotaiProvider store={store}><QueryClientProvider client={client}>{ui}</QueryClientProvider></JotaiProvider>);
}
function SlotHost({ children }: { children: (slot: RecommendationCommandSlot) => ReactNode }) {
    const slot = useRecommendationCommandSlot();
    return <>{children(slot)}</>;
}

type Extra = Partial<Omit<RecommendationApproveDialogProps, "slot" | "scope" | "ready" | "empty">> & { scope?: RecommendationApproveDialogProps["scope"]; ready?: ApproveReadyRow[]; empty?: ApproveEmptyRow[] };
function renderDialog(extra: Extra = {}) {
    const onClose = vi.fn();
    const onReload = vi.fn();
    providers(
        <SlotHost>{(slot) => (
            <RecommendationApproveDialog scope="selection" ready={readyRows(3)} empty={[]} {...extra} slot={slot} onClose={onClose} onReload={onReload} />
        )}</SlotHost>,
    );
    return { onClose, onReload };
}
const dialog = () => screen.findByRole("dialog");
const click = (name: string | RegExp, scope?: HTMLElement) => fireEvent.click((scope ? within(scope) : screen).getByRole("button", { name }));
const confirm = (name: string | RegExp = /^Setujui \(\d+\)$/) => screen.getByRole("button", { name }) as HTMLButtonElement;
const notification = () => store.get(notificationAtom).message;
/** The dialog is open and its preview answered. */
const previewLoaded = async () => { const open = await dialog(); await within(open).findByText(/Draft PO dibuat otomatis/); return open; };
const choose = (open: HTMLElement, name: RegExp) => fireEvent.click(within(open).getByRole("radio", { name }));

// ═══ Scope, preview, grouping ═══════════════════════════════════════════════

describe("Setujui dialog: scope line, preview, and grouping (AC9, AC10, AC12, AC14)", () => {
    test("shows the title, the scope line, the preview summary, and sends the preview of the selection (AC9)", async () => {
        renderDialog({ ready: [...readyRows(2, 8, 1), ...readyRows(1, 8, 2, 2)] });
        const open = await previewLoaded();
        expect(within(open).getByText("Setujui 3 unit Rekomendasi?")).toBeTruthy();
        expect(within(open).getByText("Cakupan: 3 unit di Januari 2027, Februari 2027")).toBeTruthy();
        expect(within(open).getByText("3 unit, 15 WO. Draft PO dibuat otomatis.")).toBeTruthy();
        const body = lastBody(PREVIEW_PATH);
        expect(body.units.map((entry) => entry.mode)).toEqual(["SIGNED", "SIGNED", "SIGNED"]);
        expect(body).not.toHaveProperty("idempotency_key");
    });

    test("names a selected unit that is not ready with its cause and does not send it (BR8)", async () => {
        renderDialog({ ready: readyRows(2), notReady: [{ label: "Prodev 9", cause: "Belum diajukan PPIC" }] });
        const open = await previewLoaded();
        expect(within(open).getByText(/1 unit tidak dikirim/)).toBeTruthy();
        expect(within(open).getByText("Prodev 9: Belum diajukan PPIC")).toBeTruthy();
        expect(lastBody(PREVIEW_PATH).units).toHaveLength(2);
    });

    test("lists a unit that the server skips in the preview with its cause, owner, and action", async () => {
        previews = (body) => previewOf({
            unit_count: 1, work_order_count: 5,
            skipped: [{ unit: body.units[1]!.unit, label: "Prodev 2", cause: "SUPPLIER_MISSING", rows: [{ item_id: ITEM_ID, sku: "RM-005", name: "Bibit Melati", cause: "NO_PREFERRED_SUPPLIER" }] }],
        });
        renderDialog({ ready: readyRows(2) });
        const open = await previewLoaded();
        expect(within(open).getByText(/Prodev 2/)).toBeTruthy();
        expect(within(open).getByText("Supplier belum tersedia")).toBeTruthy();
        expect(within(open).getByText(/Atur supplier utama item/)).toBeTruthy();
    });

    test("AC10: when the two PO counts differ, the choice shows with both counts and no default; Setujui waits for it with a reason (DS-G05)", async () => {
        previews = (body) => previewOf({ unit_count: body.units.length, merge_po_count: 2, separate_po_count: 3, grouping_required: true });
        renderDialog();
        const open = await previewLoaded();
        expect(within(open).getByRole("radio", { name: /Gabung per supplier dan mata uang: 2 Draft PO/ })).toBeTruthy();
        expect(within(open).getByRole("radio", { name: /Pisah per supplier, mata uang, dan Priority: 3 Draft PO/ })).toBeTruthy();
        expect(within(open).queryAllByRole("radio", { checked: true })).toHaveLength(0);
        expect(confirm().disabled).toBe(true);
        expect(within(open).getByText("Pilih pengelompokan")).toBeTruthy();
        choose(open, /Pisah per supplier/);
        expect(confirm().disabled).toBe(false);
    });

    test("AC12: when every line is NON_PRIORITY the counts are equal, no choice shows, and the send holds no grouping", async () => {
        approves = () => approveAnswer({ approved_count: 3, draft_po_count: 2 }, []);
        renderDialog();
        const open = await previewLoaded();
        expect(within(open).queryByRole("radio")).toBeNull();
        expect(confirm().disabled).toBe(false);
        click(/^Setujui \(3\)$/, open);
        await waitFor(() => expect(callsTo(APPROVE_PATH)).toHaveLength(1));
        expect(bodyOf(callsTo(APPROVE_PATH)[0])).not.toHaveProperty("grouping");
    });

    test("AC14: a preview line under the minimum buy shows its item, quantity, and minimum as information only", async () => {
        previews = (body) => previewOf({
            unit_count: body.units.length,
            min_buy_notes: [{ item_id: ITEM_ID, sku: "RM-001", name: "Bibit Melati", quantity: 40, min_buy: 100 }],
        });
        renderDialog();
        const open = await previewLoaded();
        expect(within(open).getByText(/Info qty di bawah minimum beli: 1 item/)).toBeTruthy();
        const line = within(open).getByText(/Bibit Melati/).closest("li")!;
        expect(line.textContent).toContain("40");
        expect(line.textContent).toContain("100");
        expect(confirm().disabled).toBe(false);
    });

    test("Setujui stays disabled while the preview is loading and after the preview failed; Perbarui Pratinjau reads again", async () => {
        let attempts = 0;
        previews = (body) => { attempts += 1; if (attempts === 1) throw rejection(500, "INTERNAL_ERROR"); return previewOfBody(body); };
        renderDialog();
        const open = await dialog();
        expect(confirm().disabled).toBe(true);
        await within(open).findByText("Pratinjau gagal dimuat");
        expect(confirm().disabled).toBe(true);
        click("Perbarui Pratinjau", open);
        await within(open).findByText(/Draft PO dibuat otomatis/);
        expect(confirm().disabled).toBe(false);
        expect(callsTo(PREVIEW_PATH)).toHaveLength(2);
    });
});

// ═══ The batch (AC43b, AC43d, AC43e, AC43f) ═════════════════════════════════

describe("Setujui dialog: the batch plan and the wait line (AC43b, AC43d, AC43e, AC43f)", () => {
    const entriesOfPreview = () => lastBody(PREVIEW_PATH).units;

    test("AC43b: ticking the box puts 3 empty entries first and 197 ready entries; 3 ready units wait", async () => {
        renderDialog({ scope: "all-ready", ready: readyRows(200, 5), empty: emptyRows(3, 0) });
        const open = await previewLoaded();
        expect(entriesOfPreview()).toHaveLength(200);
        expect(within(open).queryByText(/menunggu aksi berikutnya/)).toBeNull();
        fireEvent.click(within(open).getByRole("checkbox", { name: "Konfirmasi juga 3 unit kosong" }));
        await waitFor(() => expect(entriesOfPreview().filter((entry) => entry.mode === "EMPTY")).toHaveLength(3));
        const entries = entriesOfPreview();
        expect(entries.slice(0, 3).map((entry) => entry.mode)).toEqual(["EMPTY", "EMPTY", "EMPTY"]);
        expect(entries.filter((entry) => entry.mode === "SIGNED")).toHaveLength(197);
        expect(await within(open).findByText("3 unit siap menunggu aksi berikutnya")).toBeTruthy();
        expect(within(open).getByText("Setujui 200 unit Rekomendasi?")).toBeTruthy();
    });

    test("AC43b: the box is unchecked by default and the send of the unticked dialog holds 200 ready entries", async () => {
        approves = () => approveAnswer({ approved_count: 200, draft_po_count: 4 }, []);
        renderDialog({ scope: "all-ready", ready: readyRows(200, 5), empty: emptyRows(3, 0) });
        const open = await previewLoaded();
        expect((within(open).getByRole("checkbox", { name: "Konfirmasi juga 3 unit kosong" }) as HTMLElement).getAttribute("aria-checked")).toBe("false");
        click(/^Setujui \(200\)$/, open);
        await waitFor(() => expect(callsTo(APPROVE_PATH)).toHaveLength(1));
        const body = bodyOf(callsTo(APPROVE_PATH)[0]);
        expect(body.units).toHaveLength(200);
        expect(new Set(body.units.map((entry) => entry.mode))).toEqual(new Set(["SIGNED"]));
    });

    test("AC43d: 201 empty units and 5 ready units: 200 empty entries, no ready unit, and the wait line names both kinds", async () => {
        renderDialog({ scope: "all-ready", ready: readyRows(5, 3), empty: emptyRows(201, 0) });
        const open = await previewLoaded();
        fireEvent.click(within(open).getByRole("checkbox", { name: "Konfirmasi juga 201 unit kosong" }));
        expect(await within(open).findByText("1 unit kosong dan 5 unit siap menunggu aksi berikutnya")).toBeTruthy();
        await waitFor(() => expect(entriesOfPreview()).toHaveLength(200));
        expect(new Set(entriesOfPreview().map((entry) => entry.mode))).toEqual(new Set(["EMPTY"]));
    });

    test("AC43d: a selection of 200 ready units and 1 empty unit with the tick sends the empty entry and 199 ready units", async () => {
        renderDialog({ scope: "selection", ready: readyRows(200, 5), empty: emptyRows(1, 0) });
        const open = await previewLoaded();
        fireEvent.click(within(open).getByRole("checkbox", { name: "Konfirmasi juga 1 unit kosong" }));
        expect(await within(open).findByText("1 unit siap menunggu aksi berikutnya")).toBeTruthy();
        await waitFor(() => expect(entriesOfPreview().filter((entry) => entry.mode === "EMPTY")).toHaveLength(1));
        expect(entriesOfPreview().filter((entry) => entry.mode === "SIGNED")).toHaveLength(199);
    });

    test("AC43e: the first ready unit holds 2500 WOs: the request holds that unit alone and 4 units wait", async () => {
        renderDialog({ scope: "all-ready", ready: [...readyRows(1, 2500, 1, 0), ...readyRows(4, 10, 1, 1)] });
        const open = await previewLoaded();
        expect(entriesOfPreview().map((entry) => entry.unit.key)).toEqual([guid("0", 0)]);
        expect(await within(open).findByText("4 unit siap menunggu aksi berikutnya")).toBeTruthy();
        expect(within(open).getByText("Setujui 1 unit Rekomendasi?")).toBeTruthy();
    });

    test("AC43f: 200 empty units of 11 WOs and 1 ready unit: 181 empty entries, and the wait line names 19 empty and 1 ready unit", async () => {
        renderDialog({ scope: "all-ready", ready: readyRows(1, 10), empty: emptyRows(200, 11) });
        const open = await previewLoaded();
        fireEvent.click(within(open).getByRole("checkbox", { name: "Konfirmasi juga 200 unit kosong" }));
        expect(await within(open).findByText("19 unit kosong dan 1 unit siap menunggu aksi berikutnya")).toBeTruthy();
        await waitFor(() => expect(entriesOfPreview()).toHaveLength(181));
        expect(new Set(entriesOfPreview().map((entry) => entry.mode))).toEqual(new Set(["EMPTY"]));
    });

    test("the box shows whenever n is above 0 and not at 0", async () => {
        renderDialog({ ready: readyRows(2), empty: [] });
        const open = await previewLoaded();
        expect(within(open).queryByRole("checkbox", { name: /Konfirmasi juga/ })).toBeNull();
    });

    test("the box is disabled with the reason when the empty units span more than one month (BR14)", async () => {
        renderDialog({ ready: readyRows(2), empty: [...emptyRows(1, 0, 1, 0), ...emptyRows(1, 0, 2, 1)] });
        const open = await previewLoaded();
        const box = within(open).getByRole("checkbox", { name: "Konfirmasi juga 2 unit kosong" });
        expect(box.hasAttribute("disabled")).toBe(true);
        expect(within(open).getByText("Hanya untuk satu bulan")).toBeTruthy();
    });
});

// ═══ The month filter (S4-R2-F5, S4-R3-F5) ══════════════════════════════════

describe("Setujui dialog: the month filter and Perbarui Pratinjau", () => {
    const TWO_MONTHS = [...readyRows(2, 5, 1, 0), ...readyRows(1, 5, 2, 2)];

    test("Setujui (n): removing a month drops its selected units, shows the new scope line, and waits for Perbarui Pratinjau", async () => {
        renderDialog({ scope: "selection", ready: TWO_MONTHS });
        const open = await previewLoaded();
        fireEvent.click(within(open).getByRole("checkbox", { name: "Februari 2027" }));
        expect(within(open).getByText("Cakupan: 2 unit di Januari 2027")).toBeTruthy();
        expect(confirm(/^Setujui \(2\)$/).disabled).toBe(true);
        expect(within(open).getByText("Perbarui pratinjau dulu")).toBeTruthy();
        const before = callsTo(PREVIEW_PATH).length;
        click("Perbarui Pratinjau", open);
        await waitFor(() => expect(callsTo(PREVIEW_PATH).length).toBe(before + 1));
        expect(lastBody(PREVIEW_PATH).units.map((entry) => entry.unit.month)).toEqual([1, 1]);
        await waitFor(() => expect(confirm(/^Setujui \(2\)$/).disabled).toBe(false));
    });

    test("Setujui (n) never reads units: only the preview and the approve are sent", async () => {
        approves = () => approveAnswer({ approved_count: 3, draft_po_count: 2 }, []);
        renderDialog({ scope: "selection", ready: TWO_MONTHS });
        const open = await previewLoaded();
        // T61 r1 (R2-R1-F15): the test now sends the approve, so "only the preview and the approve" holds for the whole run.
        click(/^Setujui \(3\)$/, open);
        await waitFor(() => expect(notification()).toBe("3 unit disetujui, 2 Draft PO dibuat"));

        expect(callsTo(APPROVE_PATH)).toHaveLength(1);
        expect(api.apiFetch.mock.calls.every(([path]) => path === PREVIEW_PATH || path === APPROVE_PATH)).toBe(true);
    });

    test("Setujui Semua yang Siap: a month change asks the host to read the ready units of the chosen months and waits for Perbarui Pratinjau", async () => {
        const onMonthsChange = vi.fn();
        renderDialog({
            scope: "all-ready", ready: TWO_MONTHS, onMonthsChange,
            monthOptions: [{ month: 1, year: 2027 }, { month: 2, year: 2027 }],
        });
        const open = await previewLoaded();
        fireEvent.click(within(open).getByRole("checkbox", { name: "Februari 2027" }));
        expect(onMonthsChange).toHaveBeenCalledWith([{ month: 1, year: 2027 }]);
        expect(confirm(/^Setujui \(3\)$/).disabled).toBe(true);
        expect(within(open).getByText("Perbarui pratinjau dulu")).toBeTruthy();
    });
});

// ═══ Send, errors, "Hasil" ══════════════════════════════════════════════════

describe("Setujui dialog: the send and the messages (AC16, AC58, AC60, AC63, R37, G5)", () => {
    const send = async (name: string | RegExp = /^Setujui \(\d+\)$/) => {
        const open = await previewLoaded();
        click(name, open);
        return open;
    };

    test("sends the SIGNED entries, the grouping, and one UUID key; the success toast closes the dialog (AC16)", async () => {
        previews = (body) => previewOf({ unit_count: body.units.length, merge_po_count: 1, separate_po_count: 2, grouping_required: true });
        approves = () => approveAnswer({ approved_count: 3, draft_po_count: 2 }, []);
        const { onClose } = renderDialog();
        const open = await previewLoaded();
        choose(open, /Gabung per supplier/);
        click("Setujui (3)", open);
        await waitFor(() => expect(notification()).toBe("3 unit disetujui, 2 Draft PO dibuat"));
        const body = bodyOf(callsTo(APPROVE_PATH)[0]);
        expect(body.idempotency_key).toMatch(UUID);
        expect(body.grouping).toBe("MERGE");
        expect(body.units).toEqual(readyRows(3).map(({ unit }) => ({ mode: "SIGNED", unit, fingerprint: FINGERPRINT, maker_sign_off_id: MAKER_ID })));
        expect(onClose).toHaveBeenCalledTimes(1);
        expect(screen.queryByText("Hasil")).toBeNull();
    });

    test("409 RECOMMENDATION_GROUPING_REQUIRED shows the new counts and the choice; the chosen grouping is sent with the same key", async () => {
        approves = vi.fn()
            .mockImplementationOnce(() => { throw rejection(409, "RECOMMENDATION_GROUPING_REQUIRED", { details: { merge_po_count: 1, separate_po_count: 4 } }); })
            .mockImplementationOnce(() => approveAnswer({ approved_count: 3, draft_po_count: 4 }, []));
        renderDialog();
        const open = await send();
        expect(await within(open).findByRole("radio", { name: /Gabung per supplier dan mata uang: 1 Draft PO/ })).toBeTruthy();
        expect(within(open).getByRole("radio", { name: /Pisah per supplier, mata uang, dan Priority: 4 Draft PO/ })).toBeTruthy();
        expect(confirm().disabled).toBe(true);
        choose(open, /Pisah per supplier/);
        click(/^Setujui \(3\)$/, open);
        await waitFor(() => expect(callsTo(APPROVE_PATH)).toHaveLength(2));
        const [first, second] = callsTo(APPROVE_PATH).map(bodyOf);
        expect(second!.idempotency_key).toBe(first!.idempotency_key);
        expect(first).not.toHaveProperty("grouping");
        expect(second!.grouping).toBe("SEPARATE");
    });

    test("AC58 request one: 422 RECOMMENDATION_BATCH_TOO_LARGE is an Alert in the dialog with Kurangi Pilihan and no result row", async () => {
        approves = () => { throw rejection(422, "RECOMMENDATION_BATCH_TOO_LARGE"); };
        renderDialog();
        const open = await send();
        expect(await within(open).findByText("Terlalu banyak WO dalam satu aksi. Kurangi unit yang dipilih.")).toBeTruthy();
        expect(within(open).getByRole("button", { name: "Kurangi Pilihan" })).toBeTruthy();
        expect(within(open).queryByText("Dilewati", { selector: "dt" })).toBeNull();
        expect(within(open).getByRole("button", { name: /^Setujui \(3\)$/ })).toBeTruthy();
    });

    test("AC58 request two: 200 with 2 of 3 units skipped for SUPPLIER_MISSING opens Hasil with a row and cause for each skipped unit", async () => {
        const rows = readyRows(3);
        approves = () => approveAnswer({ approved_count: 1, draft_po_count: 1, skipped_count: 2 }, [
            approveRow(rows[0]!.unit, "Prodev 1", "APPROVED"),
            approveRow(rows[1]!.unit, "Prodev 2", "SKIPPED", "SUPPLIER_MISSING", { rows: [{ item_id: ITEM_ID, sku: "RM-005", name: "Bibit Melati", cause: "NO_PREFERRED_SUPPLIER" }] }),
            approveRow(rows[2]!.unit, "Prodev 3", "SKIPPED", "SUPPLIER_MISSING"),
        ]);
        renderDialog({ ready: rows });
        const open = await send();
        await waitFor(() => expect(notification()).toBe("1 unit disetujui, 1 Draft PO dibuat"));
        expect(await within(open).findByText("Dilewati", { selector: "dt" })).toBeTruthy();
        expect(within(open).getByText("Dilewati", { selector: "dt" }).nextElementSibling?.textContent).toBe("2");
        expect(within(open).getAllByText("Supplier belum tersedia")).toHaveLength(2);
        expect(within(open).getByText("Prodev 2")).toBeTruthy();
        expect(within(open).getByText("Prodev 3")).toBeTruthy();
    });

    test("AC60: a unit that an earlier call approved shows no toast and opens Hasil with the row and the Draft PO link (with the read key)", async () => {
        permission.keys.add(PO_READ_KEY.FRAGRANCE);
        const [one] = readyRows(1);
        approves = () => approveAnswer({ already_approved_count: 1 }, [
            approveRow(one!.unit, "Prodev 1", "ALREADY_APPROVED", null, { draft_pos: [{ po_slug: "po-ffo-1", po_category: "FRAGRANCE", supplier_name: "PT Wangi" }] }),
        ]);
        renderDialog({ ready: [one!] });
        const open = await send(/^Setujui \(1\)$/);
        expect(await within(open).findByText("Sudah disetujui", { selector: "td" })).toBeTruthy();
        expect(within(open).getByRole("link", { name: "PT Wangi" }).getAttribute("href")).toBe("/purchase/po/po-ffo-1");
        expect(notification()).toBe("");
    });

    test("AC60: without the read key of the PO category the supplier name is plain text", async () => {
        const [one] = readyRows(1);
        approves = () => approveAnswer({ already_approved_count: 1 }, [
            approveRow(one!.unit, "Prodev 1", "ALREADY_APPROVED", null, { draft_pos: [{ po_slug: "po-ffo-1", po_category: "FRAGRANCE", supplier_name: "PT Wangi" }] }),
        ]);
        renderDialog({ ready: [one!] });
        const open = await send(/^Setujui \(1\)$/);
        expect(await within(open).findByText("PT Wangi")).toBeTruthy();
        expect(within(open).queryByRole("link", { name: "PT Wangi" })).toBeNull();
    });

    test("AC63: 200 empty entries all confirmed: the toast says 200 unit kosong dikonfirmasi, Hasil stays closed, the dialog closes", async () => {
        approves = () => approveAnswer({ confirmed_empty_count: 200 }, []);
        const { onClose } = renderDialog({ scope: "all-ready", ready: readyRows(1), empty: emptyRows(200, 0) });
        const open = await previewLoaded();
        fireEvent.click(within(open).getByRole("checkbox", { name: "Konfirmasi juga 200 unit kosong" }));
        await waitFor(() => expect(lastBody(PREVIEW_PATH).units).toHaveLength(200));
        await within(open).findByText("Setujui 200 unit Rekomendasi?");
        click(/^Setujui \(200\)$/, open);
        await waitFor(() => expect(notification()).toBe("200 unit kosong dikonfirmasi"));
        expect(notification()).not.toMatch(/0 unit disetujui/);
        await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
        expect(screen.queryByText("Dilewati", { selector: "dt" })).toBeNull();
    });

    test("AC63: 199 confirmed and 1 skipped shows the toast of 199 and opens Hasil", async () => {
        const entries = emptyRows(200, 0);
        approves = () => approveAnswer({ confirmed_empty_count: 199, skipped_count: 1 }, [approveRow(entries[0]!.unit, "Kosong 1", "SKIPPED", "NOT_EMPTY")]);
        renderDialog({ scope: "all-ready", ready: readyRows(1), empty: entries });
        const open = await previewLoaded();
        fireEvent.click(within(open).getByRole("checkbox", { name: "Konfirmasi juga 200 unit kosong" }));
        await within(open).findByText("Setujui 200 unit Rekomendasi?");
        await waitFor(() => expect(confirm(/^Setujui \(200\)$/).disabled).toBe(false));
        click(/^Setujui \(200\)$/, open);
        await waitFor(() => expect(notification()).toBe("199 unit kosong dikonfirmasi"));
        expect(await within(open).findByText("Dilewati", { selector: "dt" })).toBeTruthy();
    });

    test("AC63: 3 entries all skipped show no success toast and open Hasil", async () => {
        const rows = readyRows(3);
        approves = () => approveAnswer({ skipped_count: 3 }, rows.map((row, index) => approveRow(row.unit, `Prodev ${index + 1}`, "SKIPPED", "WRONG_STAGE", { current_stage: "APPROVED" })));
        renderDialog({ ready: rows });
        const open = await send();
        expect(await within(open).findByText("Dilewati", { selector: "dt" })).toBeTruthy();
        expect(notification()).toBe("");
        expect(within(open).getAllByText(/Tahap unit tidak cocok: Disetujui/)).toHaveLength(3);
    });

    test("AC63: a mixed run shows 3 approved, 2 Draft POs, and 1 confirmed empty in one toast", async () => {
        approves = () => approveAnswer({ approved_count: 3, draft_po_count: 2, confirmed_empty_count: 1 }, []);
        renderDialog({ ready: readyRows(3), empty: emptyRows(1, 0) });
        const open = await previewLoaded();
        fireEvent.click(within(open).getByRole("checkbox", { name: "Konfirmasi juga 1 unit kosong" }));
        await within(open).findByText("Setujui 4 unit Rekomendasi?");
        await waitFor(() => expect(confirm(/^Setujui \(4\)$/).disabled).toBe(false));
        click(/^Setujui \(4\)$/, open);
        await waitFor(() => expect(notification()).toBe("3 unit disetujui, 2 Draft PO dibuat. 1 unit kosong dikonfirmasi"));
    });

    test("409 SIGN_OFF_STALE for one unit shows the Alert; Muat Ulang reads again and closes the dialog", async () => {
        approves = () => { throw rejection(409, "SIGN_OFF_STALE"); };
        const { onClose, onReload } = renderDialog({ ready: readyRows(1) });
        const open = await send(/^Setujui \(1\)$/);
        await within(open).findByText("Rekomendasi sudah berubah. Muat ulang data.");
        click("Muat Ulang", open);
        expect(onReload).toHaveBeenCalledTimes(1);
        expect(onClose).toHaveBeenCalledTimes(1);
    });

    test("409 IDEMPOTENCY_CONFLICT is a toast, never a unit cause or an Alert", async () => {
        approves = () => { throw rejection(409, "IDEMPOTENCY_CONFLICT"); };
        renderDialog();
        const open = await send();
        await waitFor(() => expect(store.get(errorAtom).message).toMatch(/bentrok/));
        expect(within(open).queryByRole("alert")).toBeNull();
    });

    test("413 shows the Alert of ui.md", async () => {
        approves = () => { throw rejection(413, "PAYLOAD_TOO_LARGE"); };
        renderDialog();
        const open = await send();
        expect(await within(open).findByText("Permintaan terlalu besar. Kurangi jumlah unit.")).toBeTruthy();
    });

    test("503 RECOMMENDATION_NOT_RELEASED shows Fitur belum aktif", async () => {
        approves = () => { throw rejection(503, "RECOMMENDATION_NOT_RELEASED"); };
        renderDialog();
        const open = await send();
        expect(await within(open).findByText("Fitur belum aktif.")).toBeTruthy();
    });

    test("429 is the toast of ui.md, never an Alert in the dialog", async () => {
        approves = () => { throw rejection(429, "RATE_LIMITED"); };
        renderDialog();
        const open = await send();
        await waitFor(() => expect(store.get(errorAtom).message).toBe("Terlalu sering. Coba lagi sebentar."));
        expect(within(open).queryByRole("alert")).toBeNull();
    });

    test("422 supplier missing for a one-unit approve closes the dialog and reads the unit again so the strip lists the rows (AC5)", async () => {
        approves = () => { throw rejection(422, "RECOMMENDATION_SUPPLIER_MISSING", { details: { rows: [{ item_id: ITEM_ID, sku: "RM-005", name: "Bibit Melati", cause: "NO_PREFERRED_SUPPLIER" }] } }); };
        const { onClose, onReload } = renderDialog({ ready: readyRows(1) });
        await send(/^Setujui \(1\)$/);
        await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
        expect(onReload).toHaveBeenCalledTimes(1);
    });
});

// T61 r1 (R2-R1-F15): the 422 and the hand-off through the production host, with the rows that the title names.
describe("Setujui from the unit panel: 422 on supplier and the hand-off (AC5, R37, FQ08)", () => {
    const SUPPLIER_ROW = { item_id: ITEM_ID, sku: "RM-005", name: "Bibit Melati", cause: "NO_PREFERRED_SUPPLIER" } as const;

    test("422 supplier: the dialog closes, and the strip of the panel lists the SKU and the cause after the unit read", async () => {
        approves = () => {
            unitResponse = newFlowUnit({
                stage: "WAITING_APPROVAL", ...withMaker("Rina PPIC"),
                blockers: [{ cause: "SUPPLIER_MISSING", owners: ["PURCHASE"], action: "SET_PREFERRED_SUPPLIER", rows: [SUPPLIER_ROW] }],
            });
            throw rejection(422, "RECOMMENDATION_SUPPLIER_MISSING", { details: { rows: [SUPPLIER_ROW] } });
        };
        providers(<RecommendationUnitPanel unit={RM_UNIT} renderLegacy={() => <p>panel lama</p>} renderDialog={(context: RecommendationPanelDialogContext) => <RecommendationSignedDialogs {...context} />} />);
        await screen.findByRole("region", { name: "Rekomendasi unit" });
        fireEvent.click(screen.getByRole("button", { name: "Setujui" }));
        const open = await dialog();
        await within(open).findByText(/Draft PO dibuat otomatis/);
        click(/^Setujui \(1\)$/, open);

        await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
        expect(await screen.findByText("RM-005 (Bibit Melati) — Supplier belum tersedia")).toBeTruthy();
    });

    test.each([
        ["Konfirmasi Kosong", "/forecast/recommendation/confirm-empty", { stage: "DRAFT", empty: true, totals: { work_order_count: 0, priority_count: 0, non_priority_count: 0 } }, "forecast:rm:approve"],
        ["Mulai Revisi", "/forecast/recommendation/revise", { stage: "APPROVED", ...withMaker("Rina PPIC") }, "forecast:rm:submit"],
    ] as const)("%s: a commit whose refresh fails leaves the unit query error state on the page that stays, and Coba Lagi reads again", async (label, path, unit, key) => {
        permission.keys = new Set(["forecast:rm:read", key]);
        unitResponse = newFlowUnit({ ...unit, ...(label === "Mulai Revisi" ? withApprover() : {}) });
        const base = api.apiFetch.getMockImplementation()!;
        let unitReadFails = false;
        api.apiFetch.mockImplementation(async (called: string, options?: { json?: Body }) => {
            if (called === path) {
                unitReadFails = true;
                return label === "Mulai Revisi"
                    ? { unit: RM_UNIT, stage: "REVISION_REQUIRED", ended_sign_off_ids: [MAKER_ID], reset_work_order_count: 0, replayed: false }
                    : { results: [{ unit: RM_UNIT, label: "FFO Januari 2027", result: "CONFIRMED_EMPTY", cause: null }], confirmed_empty_count: 1, skipped_count: 0, replayed: false };
            }
            if (called === UNIT_PATH && unitReadFails) throw rejection(500, "INTERNAL_ERROR");
            return base(called, options);
        });
        providers(<RecommendationUnitPanel unit={RM_UNIT} renderLegacy={() => <p>panel lama</p>} renderDialog={(context: RecommendationPanelDialogContext) => <RecommendationSignedDialogs {...context} />} />);
        await screen.findByRole("region", { name: "Rekomendasi unit" });
        fireEvent.click(screen.getByRole("button", { name: label }));
        click(label, await dialog());

        await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
        // T61 r5 (R5-F2): the standard error state of the unit query, not a warning state of the panel.
        expect(await screen.findByText("Data terbaru gagal dimuat")).toBeTruthy();
        expect(screen.queryByText("Tersimpan, tetapi data gagal dimuat ulang")).toBeNull();
        unitReadFails = false;
        const before = api.apiFetch.mock.calls.filter(([called]) => called === UNIT_PATH).length;
        fireEvent.click(screen.getByRole("button", { name: "Coba Lagi" }));
        await waitFor(() => expect(api.apiFetch.mock.calls.filter(([called]) => called === UNIT_PATH).length).toBeGreaterThan(before));
        await waitFor(() => expect(screen.queryByText("Data terbaru gagal dimuat")).toBeNull());
    });
});

// ═══ FQ08 ═══════════════════════════════════════════════════════════════════

describe("Setujui dialog: the uncertain outcome (FQ08, DS-M07, FS12)", () => {
    test("a lost answer, then Kirim Ulang with the same key and body: the stored replay shows its first-run counts and the replay note in Hasil", async () => {
        const rows = readyRows(3);
        const first = approveAnswer({ approved_count: 2, draft_po_count: 1, skipped_count: 1 }, [
            approveRow(rows[0]!.unit, "Prodev 1", "APPROVED"), approveRow(rows[1]!.unit, "Prodev 2", "APPROVED"),
            approveRow(rows[2]!.unit, "Prodev 3", "SKIPPED", "SIGN_OFF_STALE"),
        ], true);
        approves = vi.fn().mockImplementationOnce(() => { throw lost(); }).mockImplementationOnce(() => first);
        renderDialog({ ready: rows });
        const open = await previewLoaded();
        click(/^Setujui \(3\)$/, open);
        await within(open).findByText("Status penyimpanan belum pasti");
        click("Kirim Ulang", open);
        expect(await within(open).findByText(/Permintaan ini sudah tersimpan sebelumnya/)).toBeTruthy();
        expect(within(open).getByText("Disetujui", { selector: "dt" }).nextElementSibling?.textContent).toBe("2");
        const [one, two] = callsTo(APPROVE_PATH).map(bodyOf);
        expect(two).toEqual(one);
        expect(one!.idempotency_key).toMatch(UUID);
    });

    test("the saved-but-stale notice shows in the open Hasil, and then on the page that stays after Tutup", async () => {
        const rows = readyRows(2);
        approves = () => approveAnswer({ approved_count: 1, draft_po_count: 1, skipped_count: 1 }, [
            approveRow(rows[0]!.unit, "Prodev 1", "APPROVED"), approveRow(rows[1]!.unit, "Prodev 2", "SKIPPED", "WRONG_STAGE"),
        ]);
        const retry = vi.fn();
        const NEVER_CACHED_READ = ["forecast.recommendation", "unit", "never-read"] as const;
        function Page() {
            const [stale, setStale] = useState(false);
            const [openDialog, setOpenDialog] = useState(true);
            return (
                <SlotHost>{(slot) => (
                    <>
                        {openDialog && (
                            <RecommendationApproveDialog
                                scope="selection" ready={rows} empty={[]} slot={slot} onClose={() => setOpenDialog(false)} onReload={vi.fn()}
                                refreshQueryKeys={[NEVER_CACHED_READ]} onRefreshResult={(fresh) => setStale(!fresh)} savedStale={stale} onRetryRefresh={retry}
                            />
                        )}
                        {!openDialog && stale && <p>Tersimpan, tetapi data gagal dimuat ulang (halaman)</p>}
                    </>
                )}</SlotHost>
            );
        }
        providers(<Page />);
        const open = await previewLoaded();
        click(/^Setujui \(2\)$/, open);
        await within(open).findByText("Dilewati", { selector: "dt" });
        expect(await within(open).findByText("Tersimpan, tetapi data gagal dimuat ulang")).toBeTruthy();
        click("Coba Lagi", open);
        expect(retry).toHaveBeenCalledTimes(1);
        click("Tutup", open);
        expect(await screen.findByText("Tersimpan, tetapi data gagal dimuat ulang (halaman)")).toBeTruthy();
    });
});

// ═══ From the unit panel ════════════════════════════════════════════════════

describe("Setujui from the unit panel (AC7, AC8)", () => {
    test("the panel button opens the dialog for its one unit and sends a SIGNED entry with the maker sign-off id of the read", async () => {
        approves = () => approveAnswer({ approved_count: 1, draft_po_count: 1 }, []);
        providers(<RecommendationUnitPanel unit={RM_UNIT} renderLegacy={() => <p>panel lama</p>} renderDialog={(context: RecommendationPanelDialogContext) => <RecommendationSignedDialogs {...context} />} />);
        await screen.findByRole("region", { name: "Rekomendasi unit" });
        fireEvent.click(screen.getByRole("button", { name: "Setujui" }));
        const open = await dialog();
        expect(within(open).getByText("Setujui Rekomendasi FFO Januari 2027?")).toBeTruthy();
        await within(open).findByText(/Draft PO dibuat otomatis/);
        click(/^Setujui \(1\)$/, open);
        await waitFor(() => expect(notification()).toBe("1 unit disetujui, 1 Draft PO dibuat"));
        expect(bodyOf(callsTo(APPROVE_PATH)[0]).units).toEqual([
            { mode: "SIGNED", unit: RM_UNIT, fingerprint: FINGERPRINT, maker_sign_off_id: MAKER_ID },
        ]);
    });

    // FQ08, L547, DS-M07: a Setujui request whose dialog is gone leaves its outcome on the panel, like the four signed actions.
    test("a Setujui dialog that unmounts while its request runs leaves the outcome on the panel; Buka Dialog restores the uncertain state and Kirim Ulang resends the stored body", async () => {
        let fail: (error: unknown) => void = () => undefined;
        approves = vi.fn()
            .mockImplementationOnce(() => new Promise((_resolve, reject) => { fail = reject; }))
            .mockImplementationOnce(() => approveAnswer({ approved_count: 1, draft_po_count: 1 }, [], true));
        providers(
            <RecommendationUnitPanel
                unit={RM_UNIT}
                renderLegacy={() => <p>panel lama</p>}
                renderDialog={(context: RecommendationPanelDialogContext) => (
                    <>
                        <button type="button" onClick={context.onClose}>sembunyikan dialog</button>
                        <RecommendationSignedDialogs {...context} />
                    </>
                )}
            />,
        );
        await screen.findByRole("region", { name: "Rekomendasi unit" });
        fireEvent.click(screen.getByRole("button", { name: "Setujui" }));
        const open = await dialog();
        await within(open).findByText(/Draft PO dibuat otomatis/);
        click(/^Setujui \(1\)$/, open);
        await waitFor(() => expect(callsTo(APPROVE_PATH)).toHaveLength(1));

        // The open dialog hides the page from the accessibility tree, so the helper button is found by its text.
        fireEvent.click(screen.getByText("sembunyikan dialog"));
        expect(await screen.findByText("Permintaan sedang dikirim")).toBeTruthy();

        await act(async () => { fail(lost()); });
        expect(await screen.findByText("Status penyimpanan belum pasti")).toBeTruthy();

        fireEvent.click(screen.getByRole("button", { name: "Buka Dialog" }));
        const reopened = await dialog();
        expect(within(reopened).getByText("Status penyimpanan belum pasti")).toBeTruthy();
        click("Kirim Ulang", reopened);
        await waitFor(() => expect(notification()).toBe("1 unit disetujui, 1 Draft PO dibuat"));
        const [first, second] = callsTo(APPROVE_PATH).map(bodyOf);
        expect(second).toEqual(first);
        await waitFor(() => expect(screen.queryByText("Status penyimpanan belum pasti")).toBeNull());
    });
});

// ═══ T61 r1 (R2-R1-F1, F5, F6, F7, F10, F11, F13) ═══════════════════════════

describe("Setujui dialog: the scope follows the batch (R2-R1-F5, F6, F7)", () => {
    test("R2-R1-F5: the counts of a 409 belong to their batch; a new month scope uses the new preview counts", async () => {
        const TWO_MONTHS = [...readyRows(2, 5, 1, 0), ...readyRows(1, 5, 2, 2)];
        previews = (body) => previewOf({ unit_count: body.units.length, merge_po_count: body.units.length === 3 ? 2 : 2, separate_po_count: 2 });
        approves = () => { throw rejection(409, "RECOMMENDATION_GROUPING_REQUIRED", { details: { merge_po_count: 1, separate_po_count: 4 } }); };
        renderDialog({ scope: "selection", ready: TWO_MONTHS });
        const open = await previewLoaded();
        click(/^Setujui \(3\)$/, open);
        expect(await within(open).findByRole("radio", { name: /Gabung per supplier dan mata uang: 1 Draft PO/ })).toBeTruthy();

        fireEvent.click(within(open).getByRole("checkbox", { name: "Februari 2027" }));
        click("Perbarui Pratinjau", open);
        await waitFor(() => expect(confirm(/^Setujui \(2\)$/).disabled).toBe(false));

        expect(within(open).queryByRole("radio")).toBeNull();
        expect(within(open).queryByText(/1 Draft PO/)).toBeNull();
    });

    test("R2-R1-F6: a batch of one empty unit names that unit, counts what is sent, lists the waiting ready unit apart, and says no Draft PO follows", async () => {
        renderDialog({ scope: "selection", ready: readyRows(1, 5), empty: emptyRows(1, 2500) });
        const open = await dialog();
        fireEvent.click(await within(open).findByRole("checkbox", { name: /Konfirmasi juga 1 unit kosong/ }));

        expect(await within(open).findByText("Setujui Rekomendasi Kosong 1?")).toBeTruthy();
        expect(within(open).getByText("Cakupan: 1 unit kosong di Januari 2027")).toBeTruthy();
        expect(within(open).getByText("1 unit siap menunggu aksi berikutnya")).toBeTruthy();
        expect(await within(open).findByText("Tidak ada Draft PO. 1 unit kosong dikonfirmasi.")).toBeTruthy();
        expect(within(open).queryByText(/Draft PO dibuat otomatis/)).toBeNull();
    });

    test("R2-R1-F7: a selected unit that waits in another month keeps its month in the filter and its cause in the preview", async () => {
        renderDialog({
            scope: "selection", ready: readyRows(1, 5, 1),
            notReady: [{ label: "Prodev 9", cause: "Belum diajukan PPIC", month: { month: 2, year: 2027 } }],
        });
        const open = await previewLoaded();

        expect(within(open).getByRole("checkbox", { name: "Februari 2027" })).toBeTruthy();
        expect(within(open).getByText("Prodev 9: Belum diajukan PPIC")).toBeTruthy();
    });
});

describe("Setujui dialog: grouping, counts, scope text, and waiting units (T61 r2)", () => {
    test("R2-R2-F2: the grouping is locked once the send starts, and a lost answer shows the grouping of the stored payload", async () => {
        previews = (body) => previewOf({ unit_count: body.units.length, merge_po_count: 2, separate_po_count: 3, grouping_required: true });
        approves = vi.fn()
            .mockImplementationOnce(() => { throw lost(); })
            .mockImplementationOnce(() => approveAnswer({ approved_count: 3, draft_po_count: 2 }, [], true));
        renderDialog();
        const open = await previewLoaded();
        choose(open, /Gabung per supplier/);
        click(/^Setujui \(3\)$/, open);
        await within(open).findByText("Status penyimpanan belum pasti");

        const separate = within(open).getByRole("radio", { name: /Pisah per supplier/ });
        const merge = within(open).getByRole("radio", { name: /Gabung per supplier/ });
        expect(separate.hasAttribute("disabled")).toBe(true);
        fireEvent.click(separate);
        expect(merge.getAttribute("aria-checked")).toBe("true");
        click("Kirim Ulang", open);
        await waitFor(() => expect(callsTo(APPROVE_PATH)).toHaveLength(2));
        expect(bodyOf(callsTo(APPROVE_PATH)[1]).grouping).toBe("MERGE");
    });

    // T61 r3 (S1-R3-F4, DS-M07, BR9): the grouping of the stored payload stays on screen when the preview fails.
    test("S1-R3-F4: a failed preview keeps the grouping of the held request on screen as read-only text", async () => {
        previews = (body) => previewOf({ unit_count: body.units.length, merge_po_count: 2, separate_po_count: 3, grouping_required: true });
        approves = vi.fn().mockImplementationOnce(() => { throw lost(); });
        renderDialog();
        const open = await previewLoaded();
        choose(open, /Gabung per supplier/);
        click(/^Setujui \(3\)$/, open);
        await within(open).findByText("Status penyimpanan belum pasti");

        previews = () => { throw rejection(500, "INTERNAL_ERROR"); };
        await act(async () => { await client.refetchQueries({ queryKey: recommendationApprovalKeys.all }); });
        await waitFor(() => expect(within(open).queryByRole("radio")).toBeNull());

        expect(within(open).getByText("Pengelompokan: Gabung per supplier dan mata uang")).toBeTruthy();
        expect(within(open).getByRole("button", { name: "Kirim Ulang" })).toBeTruthy();
    });

    test("R2-R2-F3: a new preview of the same units replaces the counts of an older 409", async () => {
        previews = (body) => previewOf({ unit_count: body.units.length, merge_po_count: 2, separate_po_count: 2 });
        approves = () => { throw rejection(409, "RECOMMENDATION_GROUPING_REQUIRED", { details: { merge_po_count: 1, separate_po_count: 4 } }); };
        renderDialog();
        const open = await previewLoaded();
        click(/^Setujui \(3\)$/, open);
        expect(await within(open).findByRole("radio", { name: /Gabung per supplier dan mata uang: 1 Draft PO/ })).toBeTruthy();

        previews = (body) => previewOf({ unit_count: body.units.length, merge_po_count: 1, separate_po_count: 2 });
        click("Perbarui Pratinjau", open);

        expect(await within(open).findByRole("radio", { name: /Pisah per supplier, mata uang, dan Priority: 2 Draft PO/ })).toBeTruthy();
        expect(within(open).queryByRole("radio", { name: /: 4 Draft PO/ })).toBeNull();
    });

    test("R2-R2-F4: the scope line takes the months of the entries that the batch sends, and the waiting unit is named apart", async () => {
        renderDialog({ scope: "selection", ready: [...readyRows(1, 1200, 1, 0), ...readyRows(1, 1200, 2, 1)] });
        const open = await previewLoaded();

        expect(within(open).getByText("Cakupan: 1 unit di Januari 2027")).toBeTruthy();
        expect(within(open).getByText("1 unit siap menunggu aksi berikutnya")).toBeTruthy();
    });

    test("R2-R2-F4: a batch of empty units only says that no Draft PO follows", async () => {
        renderDialog({ scope: "selection", ready: readyRows(1, 5), empty: emptyRows(1, 2500) });
        const open = await dialog();
        fireEvent.click(await within(open).findByRole("checkbox", { name: /Konfirmasi juga 1 unit kosong/ }));

        expect(await within(open).findByText("Konfirmasi unit kosong. Tidak ada Draft PO yang dibuat.")).toBeTruthy();
        expect(within(open).queryByText("Persetujuan Manager SC membuat Draft PO per supplier.")).toBeNull();
    });

    test("R2-R2-F6: a selected unit that waits keeps its cause on screen when the month scope leaves no unit to send", async () => {
        renderDialog({
            scope: "selection", ready: readyRows(1, 5, 1),
            notReady: [{ label: "Prodev 9", cause: "Belum diajukan PPIC", month: { month: 2, year: 2027 } }],
        });
        const open = await previewLoaded();

        fireEvent.click(within(open).getByRole("checkbox", { name: "Januari 2027" }));

        expect(within(open).getByText("Prodev 9: Belum diajukan PPIC")).toBeTruthy();
        expect(within(open).getByText(/1 unit tidak dikirim/)).toBeTruthy();
    });

    test("R2-R2-F7: a MOQ line keeps its DOM node when the preview reorders the notes", () => {
        const note = (item: string, quantity: number) => ({ item_id: ITEM_ID, sku: item, name: `Item ${item}`, quantity, min_buy: 100 });
        const view = render(<RecommendationApprovePreview preview={previewOf({ min_buy_notes: [note("A", 20), note("B", 30)] })} notReady={[]} />);
        const nodeOfA = screen.getByText(/Item A/);

        view.rerender(<RecommendationApprovePreview preview={previewOf({ min_buy_notes: [note("B", 30), note("A", 20)] })} notReady={[]} />);

        expect(screen.getByText(/Item A/)).toBe(nodeOfA);
    });

    test("R2-R2-F7: two identical MOQ lines still show twice", () => {
        const same = { item_id: ITEM_ID, sku: "A", name: "Item A", quantity: 20, min_buy: 100 };
        render(<RecommendationApprovePreview preview={previewOf({ min_buy_notes: [same, same] })} notReady={[]} />);

        expect(screen.getAllByText(/Item A/)).toHaveLength(2);
    });
});

describe("Setujui dialog: act-as and the hand-off through the Sheet (T61 r2)", () => {
    test("R3-R2-F1: an act-as session that starts while the dialog is open holds Setujui with the reason and sends nothing", async () => {
        renderDialog({ ready: readyRows(2) });
        const open = await previewLoaded();

        act(() => { store.set(actAsTokenAtom, "act-as-token"); });

        expect(confirm().disabled).toBe(true);
        expect(within(open).getByText("Tidak bisa dilakukan saat act-as")).toBeTruthy();
        fireEvent.click(confirm());
        expect(callsTo(APPROVE_PATH)).toHaveLength(0);
    });
});

describe("Setujui Semua: the sent entries survive a new read of the ready list (R2-R1-F1, FS12)", () => {
    test("a lost answer, then a list without the sent units: Kirim Ulang still sends the first body and key", async () => {
        approves = vi.fn()
            .mockImplementationOnce(() => { throw lost(); })
            .mockImplementationOnce(() => approveAnswer({ approved_count: 2, draft_po_count: 1 }, [], true));
        function Host() {
            const [rows, setRows] = useState(readyRows(2));
            return (
                <>
                    <button type="button" onClick={() => setRows([])}>muat ulang daftar</button>
                    <SlotHost>{(slot) => <RecommendationApproveDialog scope="all-ready" ready={rows} empty={[]} slot={slot} onClose={vi.fn()} onReload={vi.fn()} />}</SlotHost>
                </>
            );
        }
        providers(<Host />);
        const open = await previewLoaded();
        click(/^Setujui \(2\)$/, open);
        await within(open).findByText("Status penyimpanan belum pasti");

        fireEvent.click(screen.getByText("muat ulang daftar"));
        click("Kirim Ulang", screen.getByRole("dialog"));

        await waitFor(() => expect(callsTo(APPROVE_PATH)).toHaveLength(2));
        expect(bodyOf(callsTo(APPROVE_PATH)[1])).toEqual(bodyOf(callsTo(APPROVE_PATH)[0]));
        expect(bodyOf(callsTo(APPROVE_PATH)[1]).units).toHaveLength(2);
    });
});

describe("Setujui dialog: messages and keys (R2-R1-F10, F11, F13)", () => {
    test("R2-R1-F10: from the Sheet, a 422 on supplier keeps the dialog open and shows each item row with its cause", async () => {
        approves = () => { throw rejection(422, "RECOMMENDATION_SUPPLIER_MISSING", { details: { rows: [{ item_id: ITEM_ID, sku: "RM-005", name: "Bibit Melati", cause: "NO_PREFERRED_SUPPLIER" }] } }); };
        const { onClose, onReload } = renderDialog({ ready: readyRows(1), keepOpenOnItemRows: true });
        const open = await previewLoaded();
        click(/^Setujui \(1\)$/, open);

        expect(await within(open).findByText("RM-005 (Bibit Melati) — Supplier belum tersedia")).toBeTruthy();
        expect(onClose).not.toHaveBeenCalled();
        expect(onReload).toHaveBeenCalledTimes(1);
    });

    test.each([
        [413, "PAYLOAD_TOO_LARGE", "Permintaan terlalu besar. Kurangi jumlah unit."],
        [422, "RECOMMENDATION_BATCH_TOO_LARGE", "Terlalu banyak WO dalam satu aksi. Kurangi unit yang dipilih."],
        [429, "TOO_MANY_REQUESTS", "Terlalu sering. Coba lagi sebentar."],
    ])("R2-R1-F11: a preview answered %s shows its own text, not the generic one", async (status, code, text) => {
        previews = () => { throw rejection(status, code); };
        renderDialog();
        const open = await dialog();

        expect(await within(open).findByText(text)).toBeTruthy();
        expect(within(open).queryByText("Pratinjau gagal dimuat")).toBeNull();
    });

    test("R2-R1-F13: two MOQ lines of one item keep their own quantity and need no shared key", async () => {
        const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);
        previews = (body) => previewOf({
            unit_count: body.units.length,
            min_buy_notes: [
                { item_id: ITEM_ID, sku: "RM-001", name: "Bibit Melati", quantity: 20, min_buy: 100 },
                { item_id: ITEM_ID, sku: "RM-001", name: "Bibit Melati", quantity: 30, min_buy: 100 },
            ],
        });
        renderDialog();
        const open = await previewLoaded();

        const lines = within(open).getAllByText(/Bibit Melati/).map((node) => node.closest("li")?.textContent ?? "");
        expect(lines).toHaveLength(2);
        expect(lines[0]).toContain("qty 20");
        expect(lines[1]).toContain("qty 30");
        expect(errors.mock.calls.flat().join(" ")).not.toContain("same key");
        errors.mockRestore();
    });
});
