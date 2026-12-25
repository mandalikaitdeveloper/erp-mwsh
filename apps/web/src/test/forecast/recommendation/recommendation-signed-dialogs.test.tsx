// @vitest-environment jsdom
import { beforeEach, describe, expect, test, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Provider as JotaiProvider } from "jotai";
import { createStore } from "jotai/vanilla";
import { useState, type ReactNode } from "react";
import {
    ResponseRecommendationConfirmEmptySchema,
    ResponseRecommendationRejectSchema,
    ResponseRecommendationReviseSchema,
    ResponseRecommendationSubmitSchema,
    type ResponseRecommendationConfirmEmptyDTO,
    type ResponseRecommendationRejectDTO,
    type ResponseRecommendationUnitDTO,
} from "@erp/shared/forecast/recommendation/recommendation.schema";
import { ApiClientError, ApiOutcomeUnknownError } from "@/lib/api";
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
import { RecommendationUnitPanel, type RecommendationPanelDialogContext } from "@/features/forecast/recommendation/components/recommendation-unit-panel";
import {
    RecommendationConfirmEmptyDialog,
    RecommendationRejectDialog,
    RecommendationSignedDialogs,
    type RecommendationDialogUnit,
    type RecommendationRejectDialogUnit,
} from "@/features/forecast/recommendation/components/recommendation-signed-dialogs";
import { APPROVER_ID, FINGERPRINT, LIFECYCLE_ID, MAKER_ID, UNIT, UNIT_B } from "./fixtures";
import { newFlowUnit, RM_UNIT, withApprover, withMaker } from "./unit-panel.fixtures";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const BASE = "/forecast/recommendation";
const SUBMIT_PATH = `${BASE}/submit`;
const REJECT_PATH = `${BASE}/reject`;
const CONFIRM_EMPTY_PATH = `${BASE}/confirm-empty`;
const REVISE_PATH = `${BASE}/revise`;

// ─── fake API ───────────────────────────────────────────────────────────────

let unitResponse: ResponseRecommendationUnitDTO;
/** The handler of each POST path. A handler may return a value, throw, or return a held promise. */
let posts: Record<string, () => unknown>;
let unitReadFails = false;

const rejection = (status: number, code: string, extra: Record<string, unknown> = {}) => new ApiClientError(status, code, { code, ...extra });
const lost = () => new ApiOutcomeUnknownError("network", new TypeError("offline"));

const callsTo = (path: string) => api.apiFetch.mock.calls.filter(([called]) => called === path);
const bodyOf = (call: unknown[] | undefined): Record<string, unknown> => (call?.[1] as { json: Record<string, unknown> }).json;
const unitReads = () => callsTo(`${BASE}/unit`).length;

beforeEach(() => {
    api.apiFetch.mockReset();
    permission.keys = new Set(["forecast:rm:read", "forecast:rm:submit", "forecast:rm:approve"]);
    unitResponse = newFlowUnit();
    posts = {};
    unitReadFails = false;
    api.apiFetch.mockImplementation(async (path: string) => {
        if (path === `${BASE}/unit`) {
            if (unitReadFails) throw rejection(500, "INTERNAL_ERROR");
            return unitResponse;
        }
        if (path === `${BASE}/unit/draft-pos` || path === `${BASE}/unit/history`) return { items: [], total: 0, page: 1, take: 20 };
        if (path === "/me/signature") return { id: "7f6e5d4c-3b2a-4190-8f7e-6d5c4b3a2918", url: "https://files.example.com/sig.png", created_at: "2026-12-01T00:00:00.000Z" };
        const handler = posts[path];
        if (!handler) throw new Error(`no handler for ${path}`);
        return handler();
    });
});

// ─── response builders (parsed by the contract schema, L275) ────────────────

const submitOk = (replayed = false) => ResponseRecommendationSubmitSchema.parse({ unit: RM_UNIT, stage: "WAITING_APPROVAL", maker_sign_off_id: MAKER_ID, replayed });
const reviseOk = () => ResponseRecommendationReviseSchema.parse({ unit: RM_UNIT, stage: "REVISION_REQUIRED", ended_sign_off_ids: [MAKER_ID, APPROVER_ID], reset_work_order_count: 2, replayed: false });
const row = (unit: typeof UNIT, label: string, result: string, cause: string | null = null) => ({ unit, label, result, cause });
const rejectAnswer = (rows: Array<ReturnType<typeof row>>, rejected_count: number, skipped_count: number, replayed = false): ResponseRecommendationRejectDTO =>
    ResponseRecommendationRejectSchema.parse({ results: rows, rejected_count, skipped_count, replayed });
const confirmAnswer = (rows: Array<ReturnType<typeof row>>, confirmed_empty_count: number, skipped_count: number, replayed = false): ResponseRecommendationConfirmEmptyDTO =>
    ResponseRecommendationConfirmEmptySchema.parse({ results: rows, confirmed_empty_count, skipped_count, replayed });

// ─── render helpers ─────────────────────────────────────────────────────────

let store: ReturnType<typeof createStore>;
let client: QueryClient;

function providers(ui: ReactNode) {
    store = createStore();
    client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    return render(<JotaiProvider store={store}><QueryClientProvider client={client}>{ui}</QueryClientProvider></JotaiProvider>);
}

/** The real unit panel with the real dialogs: the user path from the button to the toast. */
function renderPanel(renderDialog: (context: RecommendationPanelDialogContext) => ReactNode = (context) => <RecommendationSignedDialogs {...context} />) {
    return providers(<RecommendationUnitPanel unit={RM_UNIT} renderLegacy={() => <p>panel lama</p>} renderDialog={renderDialog} />);
}

const panelReady = () => screen.findByRole("region", { name: "Rekomendasi unit" });
const dialog = () => screen.findByRole("dialog");
const click = (name: string | RegExp, scope?: HTMLElement) => fireEvent.click((scope ? within(scope) : screen).getByRole("button", { name }));
const notification = () => store.get(notificationAtom).message;

const unitOf = (label: string, unit = UNIT): RecommendationDialogUnit => ({ unit, label, fingerprint: FINGERPRINT, lifecycle_id: LIFECYCLE_ID });
const rejectUnit = (label: string, unit = UNIT): RecommendationRejectDialogUnit => ({ ...unitOf(label, unit), maker_sign_off_id: MAKER_ID });
const MONTH_UNITS = [UNIT, { ...UNIT, key: "FP_LOCAL" }, { ...UNIT, key: "FP_IMPORT" }];
/** A refresh target that no query holds: the refresh cannot read it, so it reports "not fresh" (query-refresh.ts). */
const NEVER_CACHED_READ = ["forecast.recommendation", "unit", "never-read"] as const;

/** A host that owns the attempt slot, as the unit panel and the Sheet do. */
function SlotHost({ children }: { children: (slot: RecommendationCommandSlot) => ReactNode }) {
    const slot = useRecommendationCommandSlot();
    return <>{children(slot)}</>;
}

// ═══ Ajukan ═════════════════════════════════════════════════════════════════

describe("Ajukan dialog (AC1, AC5, AC6, AC16f, ui.md → Ajukan dialog)", () => {
    beforeEach(() => { unitResponse = newFlowUnit({ stage: "DRAFT" }); });

    async function openSubmit() {
        renderPanel();
        await panelReady();
        click("Ajukan");
        return dialog();
    }

    test("opens with the title, the signature preview, and the lock warning (DS-F04: no fields)", async () => {
        const open = await openSubmit();
        expect(within(open).getByText("Ajukan Rekomendasi FFO Januari 2027?")).toBeTruthy();
        expect(await within(open).findByRole("img", { name: "Tanda tangan Anda" })).toBeTruthy();
        expect(within(open).getByText("WO tidak bisa diubah sampai Manager SC memutuskan.")).toBeTruthy();
        expect(within(open).queryByRole("textbox")).toBeNull();
    });

    test("sends the unit, the fingerprint, the lifecycle id and one UUID key; the success toast closes the dialog", async () => {
        posts[SUBMIT_PATH] = () => submitOk();
        const open = await openSubmit();
        click("Ajukan", open);

        await waitFor(() => expect(notification()).toBe("Rekomendasi FFO Januari 2027 diajukan"));
        expect(callsTo(SUBMIT_PATH)).toHaveLength(1);
        const call = callsTo(SUBMIT_PATH)[0];
        expect(bodyOf(call)).toEqual({ idempotency_key: expect.stringMatching(UUID), unit: RM_UNIT, fingerprint: FINGERPRINT, lifecycle_id: LIFECYCLE_ID });
        expect(call?.[1]).toMatchObject({ method: "POST", throwOnUnknownOutcome: true });
        await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    });

    test("FS10: a rejected first send keeps the dialog, and a new open makes a new key", async () => {
        posts[SUBMIT_PATH] = () => { throw rejection(409, "SIGN_OFF_STALE"); };
        const first = await openSubmit();
        click("Ajukan", first);
        await within(first).findByRole("alert");
        click("Batal", first);
        await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

        click("Ajukan");
        const second = await dialog();
        click("Ajukan", second);
        await waitFor(() => expect(callsTo(SUBMIT_PATH)).toHaveLength(2));
        const [firstKey, secondKey] = callsTo(SUBMIT_PATH).map((call) => bodyOf(call).idempotency_key);
        expect(firstKey).toMatch(UUID);
        expect(secondKey).toMatch(UUID);
        expect(secondKey).not.toBe(firstKey);
    });

    test("FS12: a lost answer shows the uncertain notice; Kirim Ulang sends the same body and key and shows the stored replay (AC16f)", async () => {
        posts[SUBMIT_PATH] = vi.fn()
            .mockImplementationOnce(() => { throw lost(); })
            .mockImplementationOnce(() => submitOk(true));
        const open = await openSubmit();
        click("Ajukan", open);

        expect(await within(open).findByText("Hasil belum pasti")).toBeTruthy();
        expect(within(open).queryByRole("button", { name: "Ajukan" })).toBeNull();
        click("Kirim Ulang", open);

        await waitFor(() => expect(notification()).toBe("Rekomendasi FFO Januari 2027 diajukan"));
        const [first, second] = callsTo(SUBMIT_PATH);
        expect(bodyOf(second)).toEqual(bodyOf(first));
        await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    });

    test("a close during an uncertain outcome asks first; Tutup drops the attempt and closes", async () => {
        posts[SUBMIT_PATH] = () => { throw lost(); };
        const open = await openSubmit();
        click("Ajukan", open);
        await within(open).findByText("Hasil belum pasti");
        click("Tutup", open);
        expect(screen.getByText("Tutup tanpa memastikan status?")).toBeTruthy();
        const question = screen.getByText("Tutup tanpa memastikan status?").closest("[role=dialog]") as HTMLElement;
        fireEvent.click(within(question).getByRole("button", { name: "Tutup" }));
        await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
        expect(screen.queryByText("Hasil belum pasti")).toBeNull();
    });

    test("409 SIGN_OFF_STALE shows the Alert; Muat Ulang reads the unit again and closes the dialog", async () => {
        posts[SUBMIT_PATH] = () => { throw rejection(409, "SIGN_OFF_STALE"); };
        const open = await openSubmit();
        click("Ajukan", open);
        expect(await within(open).findByText("Rekomendasi sudah berubah. Muat ulang data.")).toBeTruthy();
        const before = unitReads();
        click("Muat Ulang", open);
        await waitFor(() => expect(unitReads()).toBe(before + 1));
        await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    });

    test("409 RECOMMENDATION_SUPPLIER_CHANGED shows the text of ui.md → Forms", async () => {
        posts[SUBMIT_PATH] = () => { throw rejection(409, "RECOMMENDATION_SUPPLIER_CHANGED"); };
        const open = await openSubmit();
        click("Ajukan", open);
        expect(await within(open).findByText("Supplier berubah saat diproses. Muat ulang, lalu ajukan lagi.")).toBeTruthy();
    });

    test("422 supplier missing closes the dialog and reads the unit again so the strip lists the rows (AC5)", async () => {
        posts[SUBMIT_PATH] = () => { throw rejection(422, "RECOMMENDATION_SUPPLIER_MISSING", { details: { rows: [] } }); };
        const open = await openSubmit();
        const before = unitReads();
        click("Ajukan", open);
        await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
        await waitFor(() => expect(unitReads()).toBeGreaterThan(before));
        expect(store.get(notificationAtom).message).toBe("");
    });

    test("403 act-as is an error toast, never an Alert in the dialog", async () => {
        posts[SUBMIT_PATH] = () => { throw rejection(403, "ACT_AS_BLOCKED"); };
        const open = await openSubmit();
        click("Ajukan", open);
        await waitFor(() => expect(store.get(errorAtom).message).toContain("act-as"));
        expect(within(open).queryByRole("alert")).toBeNull();
    });
});

// ═══ Tolak ══════════════════════════════════════════════════════════════════

describe("Tolak dialog (AC17, AC18, AC64, BR13, R37, G5, ui.md → Tolak dialog)", () => {
    beforeEach(() => { unitResponse = newFlowUnit({ stage: "WAITING_APPROVAL", ...withMaker("Rina PPIC") }); });

    async function openReject() {
        renderPanel();
        await panelReady();
        click("Tolak");
        return dialog();
    }
    const reasonField = (scope: HTMLElement) => within(scope).getByLabelText(/Alasan/);
    const type = (scope: HTMLElement, value: string) => fireEvent.change(reasonField(scope), { target: { value } });

    test("shows the title and the required reason field with its limit of 500 characters", async () => {
        const open = await openReject();
        expect(within(open).getByText("Tolak Rekomendasi FFO Januari 2027?")).toBeTruthy();
        expect(reasonField(open).getAttribute("maxlength")).toBe("500");
    });

    test("a blank reason shows the contract message under the field and sends nothing (AC18)", async () => {
        const open = await openReject();
        click("Tolak", open);
        expect(await within(open).findByText("Alasan wajib diisi")).toBeTruthy();
        expect(callsTo(REJECT_PATH)).toHaveLength(0);
    });

    test("sends the unit with its fingerprint and the maker sign-off id from the read, the trimmed reason, and one key", async () => {
        posts[REJECT_PATH] = () => rejectAnswer([row(UNIT, "FFO Januari 2027", "REJECTED")], 1, 0);
        const open = await openReject();
        type(open, "  Qty terlalu besar  ");
        click("Tolak", open);

        await waitFor(() => expect(notification()).toBe("Rekomendasi FFO Januari 2027 ditolak. Menunggu revisi PPIC"));
        expect(bodyOf(callsTo(REJECT_PATH)[0])).toEqual({
            idempotency_key: expect.stringMatching(UUID),
            units: [{ unit: RM_UNIT, fingerprint: FINGERPRINT, maker_sign_off_id: MAKER_ID }],
            reason: "Qty terlalu besar",
        });
        await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    });

    test("a 400 detail on reason reaches the field, not a toast (FF06)", async () => {
        posts[REJECT_PATH] = () => { throw rejection(400, "VALIDATION_ERROR", { details: [{ path: "reason", message: "Alasan maksimal 500 karakter" }] }); };
        const open = await openReject();
        type(open, "x");
        click("Tolak", open);
        expect(await within(open).findByText("Alasan maksimal 500 karakter")).toBeTruthy();
        expect(store.get(errorAtom).message).toBe("");
    });

    test("409 IDEMPOTENCY_CONFLICT is a request error: a toast, never a unit cause or an Alert with Muat Ulang", async () => {
        posts[REJECT_PATH] = () => { throw rejection(409, "IDEMPOTENCY_CONFLICT"); };
        const open = await openReject();
        type(open, "x");
        click("Tolak", open);
        await waitFor(() => expect(store.get(errorAtom).message).toBe("Permintaan bentrok dengan kiriman sebelumnya. Tutup dialog, lalu coba lagi."));
        expect(within(open).queryByRole("button", { name: "Muat Ulang" })).toBeNull();
    });

    test("429 is the toast of ui.md → Forms", async () => {
        posts[REJECT_PATH] = () => { throw rejection(429, "RATE_LIMIT_EXCEEDED"); };
        const open = await openReject();
        type(open, "x");
        click("Tolak", open);
        await waitFor(() => expect(store.get(errorAtom).message).toBe("Terlalu sering. Coba lagi sebentar."));
    });

    test("a single unit that the server refuses (409 WRONG_STAGE) shows an Alert with Muat Ulang", async () => {
        posts[REJECT_PATH] = () => { throw rejection(409, "RECOMMENDATION_WRONG_STAGE", { details: { current_stage: "APPROVED" } }); };
        const open = await openReject();
        type(open, "x");
        click("Tolak", open);
        expect(await within(open).findByText("Status unit sudah berubah. Muat ulang data.")).toBeTruthy();
        expect(within(open).getByRole("button", { name: "Muat Ulang" })).toBeTruthy();
    });

    test("FS12: Kirim Ulang after a lost answer sends the same key and body; the stored replay shows its first-run counts", async () => {
        posts[REJECT_PATH] = vi.fn()
            .mockImplementationOnce(() => { throw lost(); })
            .mockImplementationOnce(() => rejectAnswer([row(UNIT, "FFO Januari 2027", "REJECTED")], 1, 0, true));
        const open = await openReject();
        type(open, "Qty terlalu besar");
        click("Tolak", open);
        await within(open).findByText("Hasil belum pasti");
        click("Kirim Ulang", open);
        await waitFor(() => expect(notification()).toBe("Rekomendasi FFO Januari 2027 ditolak. Menunggu revisi PPIC"));
        const [first, second] = callsTo(REJECT_PATH);
        expect(bodyOf(second)).toEqual(bodyOf(first));
    });
});

describe("Tolak dialog, several units (AC64)", () => {
    const THREE = [rejectUnit("FFO Maret 2027"), rejectUnit("FP_LOCAL Maret 2027", MONTH_UNITS[1]), rejectUnit("FP_IMPORT Maret 2027", MONTH_UNITS[2])];

    function renderBulk(onClose = vi.fn()) {
        providers(<SlotHost>{(slot) => <RecommendationRejectDialog units={THREE} slot={slot} onClose={onClose} onReload={vi.fn()} />}</SlotHost>);
        return onClose;
    }
    const sendReject = async () => {
        const open = await dialog();
        fireEvent.change(within(open).getByLabelText(/Alasan/), { target: { value: "Qty terlalu besar" } });
        click("Tolak", open);
        return open;
    };

    test("the title names the count of units", async () => {
        renderBulk();
        expect(within(await dialog()).getByText("Tolak 3 unit Rekomendasi?")).toBeTruthy();
    });

    test("2 rejected and 1 skipped: the toast says 2 unit ditolak, and Hasil opens with both counts and the row of the skipped unit", async () => {
        posts[REJECT_PATH] = () => rejectAnswer([
            row(UNIT, "FFO Maret 2027", "REJECTED"), row(MONTH_UNITS[1]!, "FP_LOCAL Maret 2027", "REJECTED"),
            row(MONTH_UNITS[2]!, "FP_IMPORT Maret 2027", "SKIPPED", "WRONG_STAGE"),
        ], 2, 1);
        const onClose = renderBulk();
        const open = await sendReject();

        await waitFor(() => expect(notification()).toBe("2 unit ditolak"));
        expect(await within(open).findByText("Ditolak", { selector: "dt" })).toBeTruthy();
        expect(within(open).getByText("Ditolak", { selector: "dt" }).nextElementSibling?.textContent).toBe("2");
        expect(within(open).getByText("Dilewati", { selector: "dt" }).nextElementSibling?.textContent).toBe("1");
        expect(within(open).getByText("FP_IMPORT Maret 2027")).toBeTruthy();
        expect(onClose).not.toHaveBeenCalled();
        click("Tutup", open);
        expect(onClose).toHaveBeenCalledTimes(1);
    });

    test("3 rejected: the toast says 3 unit ditolak, Hasil does not open, the dialog closes", async () => {
        posts[REJECT_PATH] = () => rejectAnswer(THREE.map((entry) => row(entry.unit, entry.label, "REJECTED")), 3, 0);
        const onClose = renderBulk();
        await sendReject();
        await waitFor(() => expect(notification()).toBe("3 unit ditolak"));
        await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
        expect(screen.queryByText("Dilewati", { selector: "dt" })).toBeNull();
    });

    test("3 skipped: no success toast (never 0 unit ditolak), and Hasil opens", async () => {
        posts[REJECT_PATH] = () => rejectAnswer(THREE.map((entry) => row(entry.unit, entry.label, "SKIPPED", "WRONG_STAGE")), 0, 3);
        const onClose = renderBulk();
        const open = await sendReject();
        expect(await within(open).findByText("Dilewati", { selector: "dt" })).toBeTruthy();
        expect(within(open).getByText("Dilewati", { selector: "dt" }).nextElementSibling?.textContent).toBe("3");
        expect(store.get(notificationAtom).message).toBe("");
        expect(onClose).not.toHaveBeenCalled();
    });

    test("FQ08: the stored replay of a lost answer renders its first-run counts and the replay note in Hasil", async () => {
        posts[REJECT_PATH] = vi.fn()
            .mockImplementationOnce(() => { throw lost(); })
            .mockImplementationOnce(() => rejectAnswer([
                row(UNIT, "FFO Maret 2027", "REJECTED"), row(MONTH_UNITS[1]!, "FP_LOCAL Maret 2027", "REJECTED"),
                row(MONTH_UNITS[2]!, "FP_IMPORT Maret 2027", "SKIPPED", "SIGN_OFF_STALE"),
            ], 2, 1, true));
        renderBulk();
        const open = await sendReject();
        await within(open).findByText("Hasil belum pasti");
        click("Kirim Ulang", open);

        expect(await within(open).findByText(/Permintaan ini sudah tersimpan sebelumnya/)).toBeTruthy();
        expect(within(open).getByText("Ditolak", { selector: "dt" }).nextElementSibling?.textContent).toBe("2");
        const [first, second] = callsTo(REJECT_PATH);
        expect(bodyOf(second)).toEqual(bodyOf(first));
    });

    test("FQ08: when the refresh fails after the commit, the saved-but-stale notice shows in the open Hasil and then on the page that stays", async () => {
        posts[REJECT_PATH] = () => rejectAnswer([
            row(UNIT, "FFO Maret 2027", "REJECTED"), row(MONTH_UNITS[1]!, "FP_LOCAL Maret 2027", "REJECTED"),
            row(MONTH_UNITS[2]!, "FP_IMPORT Maret 2027", "SKIPPED", "WRONG_STAGE"),
        ], 2, 1);
        const retry = vi.fn();
        function Page() {
            const [stale, setStale] = useState(false);
            const [open, setOpen] = useState(true);
            return (
                <SlotHost>{(slot) => (
                    <>
                        {open && <RecommendationRejectDialog units={THREE} slot={slot} onClose={() => setOpen(false)} onReload={vi.fn()} refreshQueryKeys={[NEVER_CACHED_READ]} onRefreshResult={(fresh) => setStale(!fresh)} savedStale={stale} onRetryRefresh={retry} />}
                        {!open && stale && <p>Tersimpan, tetapi data gagal dimuat ulang (halaman)</p>}
                    </>
                )}</SlotHost>
            );
        }
        providers(<Page />);
        const open = await sendReject();
        await within(open).findByText("Dilewati", { selector: "dt" });
        expect(await within(open).findByText("Tersimpan, tetapi data gagal dimuat ulang")).toBeTruthy();
        click("Coba Lagi", open);
        expect(retry).toHaveBeenCalledTimes(1);
        click("Tutup", open);
        expect(await screen.findByText("Tersimpan, tetapi data gagal dimuat ulang (halaman)")).toBeTruthy();
    });
});

// ═══ Konfirmasi Kosong ══════════════════════════════════════════════════════

describe("Konfirmasi Kosong dialog (AC19, AC20, AC63, BR14, R37, G5)", () => {
    const EMPTY_UNITS = [unitOf("FFO Januari 2027"), unitOf("FP_LOCAL Januari 2027", { ...UNIT, key: "FP_LOCAL" }), unitOf("FP_IMPORT Januari 2027", { ...UNIT, key: "FP_IMPORT" })];

    function renderEmpty(units: readonly RecommendationDialogUnit[] = EMPTY_UNITS, onClose = vi.fn()) {
        providers(<SlotHost>{(slot) => <RecommendationConfirmEmptyDialog units={units} slot={slot} onClose={onClose} onReload={vi.fn()} />}</SlotHost>);
        return onClose;
    }
    const confirm = async () => {
        const open = await dialog();
        click("Konfirmasi Kosong", open);
        return open;
    };

    test("names the count and the month, the effect (no Draft PO), and the signature preview", async () => {
        renderEmpty();
        const open = await dialog();
        expect(within(open).getByText("Konfirmasi 3 unit kosong Maret 2027?")).toBeTruthy();
        expect(within(open).getByText("Tidak ada Draft PO yang dibuat.")).toBeTruthy();
        expect(await within(open).findByRole("img", { name: "Tanda tangan Anda" })).toBeTruthy();
    });

    test("sends each unit with its fingerprint and lifecycle id, and one key", async () => {
        posts[CONFIRM_EMPTY_PATH] = () => confirmAnswer(EMPTY_UNITS.map((entry) => row(entry.unit, entry.label, "CONFIRMED_EMPTY")), 3, 0);
        renderEmpty();
        await confirm();
        await waitFor(() => expect(callsTo(CONFIRM_EMPTY_PATH)).toHaveLength(1));
        expect(bodyOf(callsTo(CONFIRM_EMPTY_PATH)[0])).toEqual({
            idempotency_key: expect.stringMatching(UUID),
            units: EMPTY_UNITS.map((entry) => ({ unit: entry.unit, fingerprint: FINGERPRINT, lifecycle_id: LIFECYCLE_ID })),
        });
    });

    test("AC63: every unit confirmed shows the toast and no Hasil, then closes", async () => {
        posts[CONFIRM_EMPTY_PATH] = () => confirmAnswer(EMPTY_UNITS.map((entry) => row(entry.unit, entry.label, "CONFIRMED_EMPTY")), 3, 0);
        const onClose = renderEmpty();
        await confirm();
        await waitFor(() => expect(notification()).toBe("3 unit kosong dikonfirmasi"));
        await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
        expect(screen.queryByText("Dilewati", { selector: "dt" })).toBeNull();
    });

    test("AC63: 2 confirmed and 1 skipped shows the toast of 2 and opens Hasil with the cause", async () => {
        posts[CONFIRM_EMPTY_PATH] = () => confirmAnswer([
            row(EMPTY_UNITS[0]!.unit, EMPTY_UNITS[0]!.label, "CONFIRMED_EMPTY"), row(EMPTY_UNITS[1]!.unit, EMPTY_UNITS[1]!.label, "CONFIRMED_EMPTY"),
            row(EMPTY_UNITS[2]!.unit, EMPTY_UNITS[2]!.label, "SKIPPED", "NOT_EMPTY"),
        ], 2, 1);
        const onClose = renderEmpty();
        const open = await confirm();
        await waitFor(() => expect(notification()).toBe("2 unit kosong dikonfirmasi"));
        expect(await within(open).findByText("Unit tidak kosong lagi")).toBeTruthy();
        expect(within(open).getByText("Kosong dikonfirmasi", { selector: "dt" }).nextElementSibling?.textContent).toBe("2");
        expect(onClose).not.toHaveBeenCalled();
    });

    test("AC63: every unit skipped shows no success toast and opens Hasil", async () => {
        posts[CONFIRM_EMPTY_PATH] = () => confirmAnswer(EMPTY_UNITS.map((entry) => row(entry.unit, entry.label, "SKIPPED", "NOT_EMPTY")), 0, 3);
        renderEmpty();
        const open = await confirm();
        expect(await within(open).findByText("Dilewati", { selector: "dt" })).toBeTruthy();
        expect(store.get(notificationAtom).message).toBe("");
    });

    test("422 NOT_EMPTY for a single unit keeps the dialog with the Alert of ui.md", async () => {
        posts[CONFIRM_EMPTY_PATH] = () => { throw rejection(422, "RECOMMENDATION_NOT_EMPTY"); };
        renderEmpty([EMPTY_UNITS[0]!]);
        const open = await confirm();
        expect(await within(open).findByText("Unit ini punya WO dengan qty. Gunakan Setujui.")).toBeTruthy();
    });

    test("409 WRONG_STAGE for a single unit shows an Alert with Muat Ulang", async () => {
        posts[CONFIRM_EMPTY_PATH] = () => { throw rejection(409, "RECOMMENDATION_WRONG_STAGE", { details: { current_stage: "APPROVED" } }); };
        renderEmpty([EMPTY_UNITS[0]!]);
        const open = await confirm();
        expect(await within(open).findByRole("button", { name: "Muat Ulang" })).toBeTruthy();
    });

    test("400 for units of several months is a request error in the dialog (R37)", async () => {
        posts[CONFIRM_EMPTY_PATH] = () => { throw rejection(400, "VALIDATION_ERROR", { details: [{ path: "units", message: "Semua unit kosong harus dalam satu bulan" }] }); };
        renderEmpty([unitOf("FFO Januari 2027"), unitOf("FFO Februari 2027", { ...UNIT_B, month: 2 })]);
        const open = await confirm();
        expect(await within(open).findByText("Pilih unit dalam satu bulan")).toBeTruthy();
    });

    test("FS12: a lost answer, then Kirim Ulang with the same key, passes the stored replay on", async () => {
        posts[CONFIRM_EMPTY_PATH] = vi.fn()
            .mockImplementationOnce(() => { throw lost(); })
            .mockImplementationOnce(() => confirmAnswer(EMPTY_UNITS.map((entry) => row(entry.unit, entry.label, "CONFIRMED_EMPTY")), 3, 0, true));
        renderEmpty();
        const open = await confirm();
        await within(open).findByText("Hasil belum pasti");
        click("Kirim Ulang", open);
        await waitFor(() => expect(notification()).toBe("3 unit kosong dikonfirmasi"));
        const [first, second] = callsTo(CONFIRM_EMPTY_PATH);
        expect(bodyOf(second)).toEqual(bodyOf(first));
    });
});

describe("Konfirmasi Kosong dialog from the unit panel", () => {
    test("opens for one empty unit with the unit label and sends its lifecycle id (AC19)", async () => {
        unitResponse = newFlowUnit({ stage: "DRAFT", empty: true, totals: { work_order_count: 0, priority_count: 0, non_priority_count: 0 } });
        posts[CONFIRM_EMPTY_PATH] = () => confirmAnswer([row(UNIT, "FFO Januari 2027", "CONFIRMED_EMPTY")], 1, 0);
        renderPanel();
        await panelReady();
        click("Konfirmasi Kosong");
        const open = await dialog();
        expect(within(open).getByText("Konfirmasi FFO Januari 2027 kosong?")).toBeTruthy();
        click("Konfirmasi Kosong", open);
        await waitFor(() => expect(notification()).toBe("1 unit kosong dikonfirmasi"));
        expect(bodyOf(callsTo(CONFIRM_EMPTY_PATH)[0]).units).toEqual([{ unit: RM_UNIT, fingerprint: FINGERPRINT, lifecycle_id: LIFECYCLE_ID }]);
    });
});

// ═══ Mulai Revisi ═══════════════════════════════════════════════════════════

describe("Mulai Revisi dialog (AC21, AC22, BR15, ui.md → Mulai Revisi dialog)", () => {
    // The approver sign-off id differs from the maker id, so the test proves the body reads the approver box.
    const approver = { approver: { ...withApprover("Budi Manager").approver, sign_off_id: APPROVER_ID } };
    beforeEach(() => { unitResponse = newFlowUnit({ stage: "APPROVED", ...withMaker("Rina PPIC"), ...approver }); });

    async function openRevise() {
        renderPanel();
        await panelReady();
        click("Mulai Revisi");
        return dialog();
    }

    test("shows the title and the warning that two signatures end", async () => {
        const open = await openRevise();
        expect(within(open).getByText("Mulai revisi Rekomendasi FFO Januari 2027?")).toBeTruthy();
        expect(within(open).getByText("Tanda tangan PPIC dan Manager SC berakhir dan tersimpan di riwayat. WO bisa diubah lagi.")).toBeTruthy();
    });

    test("sends the unit, the approver sign-off id from the read, and one key; the toast closes the dialog", async () => {
        posts[REVISE_PATH] = () => reviseOk();
        const open = await openRevise();
        click("Mulai Revisi", open);
        await waitFor(() => expect(notification()).toBe("Revisi Rekomendasi FFO Januari 2027 dimulai"));
        expect(bodyOf(callsTo(REVISE_PATH)[0])).toEqual({ idempotency_key: expect.stringMatching(UUID), unit: RM_UNIT, approver_sign_off_id: APPROVER_ID });
        await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    });

    test("409 HAS_OPEN_PO shows the blocking POs with their owner and action, and the footer holds only Tutup (AC21)", async () => {
        posts[REVISE_PATH] = () => {
            throw rejection(409, "RECOMMENDATION_HAS_OPEN_PO", { details: { blocking_pos: [
                { po_slug: "dpo-1", po_number: null, supplier_name: "PT Wangi", status: "DRAFT", open_qty: 40 },
                { po_slug: "po-2", po_number: "PO-0012", supplier_name: "PT Botol", status: "PENDING_APPROVAL", open_qty: 10 },
                { po_slug: "po-3", po_number: "PO-0013", supplier_name: "PT Kemasan", status: "ORDERED", open_qty: 5 },
            ] } });
        };
        const open = await openRevise();
        click("Mulai Revisi", open);

        expect(await within(open).findByText("Revisi belum bisa dimulai. PO berikut masih punya qty terbuka.")).toBeTruthy();
        const list = within(open).getByRole("list", { name: "PO yang menahan revisi" });
        const items = within(list).getAllByRole("listitem").map((item) => item.textContent ?? "");
        expect(items[0]).toContain("Draft");
        expect(items[0]).toContain("PT Wangi");
        expect(items[0]).toContain("Hapus draft dengan alasan");
        expect(items[1]).toContain("PO-0012");
        expect(items[1]).toContain("Minta koreksi, lalu hapus draft");
        expect(items[2]).toContain("Batalkan qty PO");
        expect(within(open).getAllByText(/Pemilik: Purchase/).length).toBeGreaterThan(0);
        expect(within(open).queryByRole("button", { name: "Mulai Revisi" })).toBeNull();
        expect(within(open).getByRole("button", { name: "Tutup" })).toBeTruthy();
    });

    test("409 stale shows the Alert with Muat Ulang", async () => {
        posts[REVISE_PATH] = () => { throw rejection(409, "SIGN_OFF_STALE"); };
        const open = await openRevise();
        click("Mulai Revisi", open);
        expect(await within(open).findByRole("button", { name: "Muat Ulang" })).toBeTruthy();
    });

    test("FS12: Kirim Ulang after a lost answer sends the same body and key", async () => {
        posts[REVISE_PATH] = vi.fn()
            .mockImplementationOnce(() => { throw lost(); })
            .mockImplementationOnce(() => ({ ...reviseOk(), replayed: true }));
        const open = await openRevise();
        click("Mulai Revisi", open);
        await within(open).findByText("Hasil belum pasti");
        click("Kirim Ulang", open);
        await waitFor(() => expect(notification()).toBe("Revisi Rekomendasi FFO Januari 2027 dimulai"));
        const [first, second] = callsTo(REVISE_PATH);
        expect(bodyOf(second)).toEqual(bodyOf(first));
    });
});

// ═══ The panel keeps the outcome ════════════════════════════════════════════

describe("the unit panel after a dialog (FQ08, L547)", () => {
    test("a commit whose refresh fails shows the saved-but-stale notice on the panel, and Coba Lagi reads again", async () => {
        unitResponse = newFlowUnit({ stage: "DRAFT" });
        posts[SUBMIT_PATH] = () => { unitReadFails = true; return submitOk(); };
        renderPanel();
        await panelReady();
        click("Ajukan");
        click("Ajukan", await dialog());

        expect(await screen.findByText("Tersimpan, tetapi data gagal dimuat ulang")).toBeTruthy();
        await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
        unitReadFails = false;
        const before = unitReads();
        fireEvent.click(screen.getByRole("button", { name: "Coba Lagi" }));
        await waitFor(() => expect(unitReads()).toBeGreaterThan(before));
        await waitFor(() => expect(screen.queryByText("Tersimpan, tetapi data gagal dimuat ulang")).toBeNull());
    });

    test("a dialog that unmounts while its request runs leaves the outcome on the panel; Buka Dialog restores the uncertain state", async () => {
        unitResponse = newFlowUnit({ stage: "WAITING_APPROVAL", ...withMaker("Rina PPIC") });
        let fail: (error: unknown) => void = () => undefined;
        posts[REJECT_PATH] = vi.fn()
            .mockImplementationOnce(() => new Promise((_resolve, reject) => { fail = reject; }))
            .mockImplementationOnce(() => rejectAnswer([row(UNIT, "FFO Januari 2027", "REJECTED")], 1, 0, true));

        // The host closes the dialog while its request still runs (the panel calls `onClose`, so the dialog unmounts).
        renderPanel((context) => (
            <>
                <button type="button" onClick={context.onClose}>sembunyikan dialog</button>
                <RecommendationSignedDialogs {...context} />
            </>
        ));
        await panelReady();
        click("Tolak");
        const open = await dialog();
        fireEvent.change(within(open).getByLabelText(/Alasan/), { target: { value: "Qty terlalu besar" } });
        click("Tolak", open);
        await waitFor(() => expect(callsTo(REJECT_PATH)).toHaveLength(1));

        // The open dialog hides the page from the accessibility tree, so the helper button is found by its text.
        fireEvent.click(screen.getByText("sembunyikan dialog"));
        expect(await screen.findByText("Permintaan sedang dikirim")).toBeTruthy();

        await act(async () => { fail(lost()); });
        expect(await screen.findByText("Hasil belum pasti")).toBeTruthy();

        fireEvent.click(screen.getByRole("button", { name: "Buka Dialog" }));
        // The remounted dialog reads the attempt of the slot: it shows the uncertain state and resends the stored body.
        const reopened = await screen.findByRole("dialog");
        expect(within(reopened).getByText("Hasil belum pasti")).toBeTruthy();
        click("Kirim Ulang", reopened);
        await waitFor(() => expect(notification()).toBe("Rekomendasi FFO Januari 2027 ditolak. Menunggu revisi PPIC"));
        const [first, second] = callsTo(REJECT_PATH);
        expect(bodyOf(second)).toEqual(bodyOf(first));
        await waitFor(() => expect(screen.queryByText("Hasil belum pasti")).toBeNull());
    });
});
