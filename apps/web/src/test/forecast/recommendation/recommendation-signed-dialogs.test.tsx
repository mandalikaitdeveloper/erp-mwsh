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
import { actAsTokenAtom } from "@/features/auth/auth.store";
import { recommendationKeys } from "@/features/forecast/recommendation/recommendation.queries";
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

        expect(await within(open).findByText("Status penyimpanan belum pasti")).toBeTruthy();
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
        await within(open).findByText("Status penyimpanan belum pasti");
        click("Tutup", open);
        expect(screen.getByText("Tutup tanpa memastikan status?")).toBeTruthy();
        const question = screen.getByText("Tutup tanpa memastikan status?").closest("[role=dialog]") as HTMLElement;
        fireEvent.click(within(question).getByRole("button", { name: "Tutup" }));
        await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
        expect(screen.queryByText("Status penyimpanan belum pasti")).toBeNull();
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
        expect(within(open).getByText("0/500")).toBeTruthy();
    });

    test("m2-R1-F4: the field counts the normalized text and keeps the raw text whole; over 500 normalized characters shows the contract message", async () => {
        const open = await openReject();
        const pasted = `${"a".repeat(499)}\nb`;
        type(open, pasted);
        expect(reasonField(open).hasAttribute("maxlength")).toBe(false);
        expect((reasonField(open) as HTMLTextAreaElement).value).toBe(pasted);
        expect(within(open).getByText("500/500")).toBeTruthy();

        type(open, `${"a".repeat(500)}\nb`);
        expect(within(open).getByText("501/500")).toBeTruthy();
        click("Tolak", open);
        expect(await within(open).findByText("Alasan maksimal 500 karakter")).toBeTruthy();
        expect(callsTo(REJECT_PATH)).toHaveLength(0);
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
        // The Alert names the current stage of the answer (T61 r1, R2-R1-F11, ui.md:415).
        expect(await within(open).findByText("Tahap unit tidak cocok: Disetujui. Muat ulang data.")).toBeTruthy();
        expect(within(open).getByRole("button", { name: "Muat Ulang" })).toBeTruthy();
    });

    test("FS12: Kirim Ulang after a lost answer sends the same key and body; the stored replay shows its first-run counts", async () => {
        posts[REJECT_PATH] = vi.fn()
            .mockImplementationOnce(() => { throw lost(); })
            .mockImplementationOnce(() => rejectAnswer([row(UNIT, "FFO Januari 2027", "REJECTED")], 1, 0, true));
        const open = await openReject();
        type(open, "Qty terlalu besar");
        click("Tolak", open);
        await within(open).findByText("Status penyimpanan belum pasti");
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
        await within(open).findByText("Status penyimpanan belum pasti");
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
        await within(open).findByText("Status penyimpanan belum pasti");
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
                { po_slug: "dpo-1", po_number: null, supplier_name: "PT Wangi", status: "DRAFT", open_qty: 40, item_sku: null, unit_name: null },
                { po_slug: "po-2", po_number: "PO-0012", supplier_name: "PT Botol", status: "PENDING_APPROVAL", open_qty: 10, item_sku: null, unit_name: null },
                { po_slug: "po-3", po_number: "PO-0013", supplier_name: "PT Kemasan", status: "ORDERED", open_qty: 5, item_sku: null, unit_name: null },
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

    test("409 HAS_OPEN_PO groups the entries of one PO by po_slug: one card per PO, each line under it with its own quantity (ARC item)", async () => {
        posts[REVISE_PATH] = () => {
            throw rejection(409, "RECOMMENDATION_HAS_OPEN_PO", { details: { blocking_pos: [
                { po_slug: "po-3", po_number: "PO-0013", supplier_name: "PT Kemasan", status: "ORDERED", open_qty: 10, item_sku: "RM-010", unit_name: "KG" },
                { po_slug: "po-3", po_number: "PO-0013", supplier_name: "PT Kemasan", status: "ORDERED", open_qty: 3, item_sku: "RM-003", unit_name: "PCS" },
                { po_slug: "po-4", po_number: "PO-0014", supplier_name: "PT Botol", status: "ORDERED", open_qty: 5, item_sku: "RM-005", unit_name: "LTR" },
            ] } });
        };
        const open = await openRevise();
        click("Mulai Revisi", open);

        const list = await within(open).findByRole("list", { name: "PO yang menahan revisi" });
        const items = within(list).getAllByRole("listitem").map((item) => item.textContent ?? "");
        expect(items).toHaveLength(2);
        expect(items[0]).toContain("PO-0013");
        expect(items[0]).toContain("RM-010: 10 KG");
        expect(items[0]).toContain("RM-003: 3 PCS");
        expect(items[1]).toContain("PO-0014");
        expect(items[1]).toContain("RM-005: 5 LTR");
    });

    test("F1-R1-F5 (FU07, DS-W03): the blocking PO shows the standard status label, for one line and for several lines", async () => {
        posts[REVISE_PATH] = () => {
            throw rejection(409, "RECOMMENDATION_HAS_OPEN_PO", { details: { blocking_pos: [
                { po_slug: "po-2", po_number: "PO-0012", supplier_name: "PT Botol", status: "PENDING_APPROVAL", open_qty: 10, item_sku: null, unit_name: null },
                { po_slug: "po-3", po_number: "PO-0013", supplier_name: "PT Kemasan", status: "ORDERED", open_qty: 10, item_sku: "RM-010", unit_name: "KG" },
                { po_slug: "po-3", po_number: "PO-0013", supplier_name: "PT Kemasan", status: "ORDERED", open_qty: 3, item_sku: "RM-003", unit_name: "PCS" },
            ] } });
        };
        const open = await openRevise();
        click("Mulai Revisi", open);
        const list = await within(open).findByRole("list", { name: "PO yang menahan revisi" });
        const items = within(list).getAllByRole("listitem").map((item) => item.textContent ?? "");
        expect(items[0]).toContain("Status Menunggu Persetujuan");
        expect(items[0]).not.toContain("PENDING_APPROVAL");
        expect(items[1]).toContain("Status Dipesan");
        expect(items[1]).not.toContain("ORDERED");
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
        await within(open).findByText("Status penyimpanan belum pasti");
        click("Kirim Ulang", open);
        await waitFor(() => expect(notification()).toBe("Revisi Rekomendasi FFO Januari 2027 dimulai"));
        const [first, second] = callsTo(REVISE_PATH);
        expect(bodyOf(second)).toEqual(bodyOf(first));
    });
});

// ═══ The panel keeps the outcome ════════════════════════════════════════════

describe("the unit panel after a dialog (FQ08, L547)", () => {
    // T61 r5 (R5-F2): the panel has no warning of its own. A failed refresh after a commit is a failed unit read: the standard error state shows.
    test("a commit whose refresh fails leaves the unit query error state on the panel, and Coba Lagi reads again", async () => {
        unitResponse = newFlowUnit({ stage: "DRAFT" });
        posts[SUBMIT_PATH] = () => { unitReadFails = true; return submitOk(); };
        renderPanel();
        await panelReady();
        click("Ajukan");
        click("Ajukan", await dialog());

        await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
        expect(await screen.findByText("Data terbaru gagal dimuat")).toBeTruthy();
        expect(screen.queryByText("Tersimpan, tetapi data gagal dimuat ulang")).toBeNull();
        unitReadFails = false;
        const before = unitReads();
        fireEvent.click(screen.getByRole("button", { name: "Coba Lagi" }));
        await waitFor(() => expect(unitReads()).toBeGreaterThan(before));
        await waitFor(() => expect(screen.queryByText("Data terbaru gagal dimuat")).toBeNull());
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
        expect(await screen.findByText("Status penyimpanan belum pasti")).toBeTruthy();

        fireEvent.click(screen.getByRole("button", { name: "Buka Dialog" }));
        // The remounted dialog reads the attempt of the slot: it shows the uncertain state and resends the stored body.
        const reopened = await screen.findByRole("dialog");
        expect(within(reopened).getByText("Status penyimpanan belum pasti")).toBeTruthy();
        click("Kirim Ulang", reopened);
        await waitFor(() => expect(notification()).toBe("Rekomendasi FFO Januari 2027 ditolak. Menunggu revisi PPIC"));
        const [first, second] = callsTo(REJECT_PATH);
        expect(bodyOf(second)).toEqual(bodyOf(first));
        await waitFor(() => expect(screen.queryByText("Status penyimpanan belum pasti")).toBeNull());
    });
});

/**
 * A period of the panel reads its own unit (the fake answers by the month of the request, never one unit for all months), so a
 * read of another period cannot overwrite the cache of this one (T61 r3).
 */
function answerEachMonthOwnUnit(stage: "DRAFT" | "WAITING_APPROVAL") {
    const base = api.apiFetch.getMockImplementation()!;
    api.apiFetch.mockImplementation(async (path: string, options?: { searchParams?: { month?: number } }) => {
        if (path !== `${BASE}/unit`) return base(path, options);
        const month = options?.searchParams?.month ?? 1;
        const unit = { ...RM_UNIT, month };
        return newFlowUnit(month === 1 ? { stage, ...(stage === "DRAFT" ? {} : withMaker("Rina PPIC")) } : { stage, label: `FFO bulan ${month}`, ...(stage === "DRAFT" ? {} : withMaker("Rina PPIC")) }, unit);
    });
}

// ═══ T61 r1: the lost answer survives a read of the unit (R1-R1-F1, F2, F3; R2-R1-F1, F2, F9) ═══

describe("a lost answer survives a read of the unit (FS12, DS-M07)", () => {
    const NEW_LIFECYCLE = "0f6d6d8e-2f0a-4d0e-9d4e-3f8f2f0a1c11";
    const resendButton = (scope: HTMLElement) => within(scope).findByRole("button", { name: "Kirim Ulang" });
    async function checkData() {
        const open = screen.getByRole("dialog");
        const before = unitReads();
        click("Periksa Data", open);
        await waitFor(() => expect(unitReads()).toBeGreaterThan(before));
        return screen.getByRole("dialog");
    }

    test("Ajukan: Periksa Data reads a new lifecycle id, and Kirim Ulang still resends the first body and key", async () => {
        unitResponse = newFlowUnit({ stage: "DRAFT" });
        posts[SUBMIT_PATH] = vi.fn().mockImplementationOnce(() => { throw lost(); }).mockImplementationOnce(() => submitOk(true));
        renderPanel();
        await panelReady();
        click("Ajukan");
        const open = await dialog();
        click("Ajukan", open);
        await resendButton(open);

        unitResponse = newFlowUnit({ stage: "WAITING_APPROVAL", lifecycle_id: NEW_LIFECYCLE, ...withMaker("Rina PPIC") });
        const still = await checkData();

        click("Kirim Ulang", await within(still).findByRole("button", { name: "Kirim Ulang" }).then(() => still));
        await waitFor(() => expect(callsTo(SUBMIT_PATH)).toHaveLength(2));
        const [first, second] = callsTo(SUBMIT_PATH);
        expect(bodyOf(second)).toEqual(bodyOf(first));
        expect(bodyOf(first).lifecycle_id).toBe(LIFECYCLE_ID);
    });

    test("Tolak: the unit read answers no maker row, the dialog stays and Kirim Ulang resends the first reason", async () => {
        unitResponse = newFlowUnit({ stage: "WAITING_APPROVAL", ...withMaker("Rina PPIC") });
        posts[REJECT_PATH] = vi.fn()
            .mockImplementationOnce(() => { throw lost(); })
            .mockImplementationOnce(() => rejectAnswer([row(UNIT, "FFO Januari 2027", "REJECTED")], 1, 0, true));
        renderPanel();
        await panelReady();
        click("Tolak");
        const open = await dialog();
        fireEvent.change(within(open).getByLabelText(/Alasan/), { target: { value: "Qty terlalu besar" } });
        click("Tolak", open);
        await resendButton(open);

        unitResponse = newFlowUnit({ stage: "REVISION_REQUIRED", maker: null });
        const still = await checkData();

        await resendButton(still);
        click("Kirim Ulang", still);
        await waitFor(() => expect(callsTo(REJECT_PATH)).toHaveLength(2));
        expect(bodyOf(callsTo(REJECT_PATH)[1])).toEqual(bodyOf(callsTo(REJECT_PATH)[0]));
    });

    test("Mulai Revisi: the unit read answers no approver row, the dialog stays and Kirim Ulang resends the first body", async () => {
        unitResponse = newFlowUnit({ stage: "APPROVED", ...withMaker("Rina PPIC"), ...withApprover("Budi Manager") });
        posts[REVISE_PATH] = vi.fn().mockImplementationOnce(() => { throw lost(); }).mockImplementationOnce(() => reviseOk());
        renderPanel();
        await panelReady();
        click("Mulai Revisi");
        const open = await dialog();
        click("Mulai Revisi", open);
        await resendButton(open);

        unitResponse = newFlowUnit({ stage: "REVISION_REQUIRED", maker: null, approver: null });
        const still = await checkData();

        await resendButton(still);
        click("Kirim Ulang", still);
        await waitFor(() => expect(callsTo(REVISE_PATH)).toHaveLength(2));
        expect(bodyOf(callsTo(REVISE_PATH)[1])).toEqual(bodyOf(callsTo(REVISE_PATH)[0]));
    });

    test("R2-R1-F9: the reason is locked while the request runs, and Kirim Ulang sends the reason of the first request", async () => {
        unitResponse = newFlowUnit({ stage: "WAITING_APPROVAL", ...withMaker("Rina PPIC") });
        let fail: (error: unknown) => void = () => undefined;
        posts[REJECT_PATH] = vi.fn()
            .mockImplementationOnce(() => new Promise((_resolve, reject) => { fail = reject; }))
            .mockImplementationOnce(() => rejectAnswer([row(UNIT, "FFO Januari 2027", "REJECTED")], 1, 0, true));
        renderPanel();
        await panelReady();
        click("Tolak");
        const open = await dialog();
        const field = within(open).getByLabelText(/Alasan/) as HTMLTextAreaElement;
        fireEvent.change(field, { target: { value: "Qty terlalu besar" } });
        click("Tolak", open);
        await waitFor(() => expect(callsTo(REJECT_PATH)).toHaveLength(1));

        expect(field.readOnly).toBe(true);
        await act(async () => { fail(lost()); });
        await resendButton(open);

        expect(field.value).toBe("Qty terlalu besar");
        click("Kirim Ulang", open);
        await waitFor(() => expect(callsTo(REJECT_PATH)).toHaveLength(2));
        expect(bodyOf(callsTo(REJECT_PATH)[1]).reason).toBe("Qty terlalu besar");
    });
});

// ═══ T61 r1: the panel keeps the attempt over a change of period and shows the state of the read (R1-R1-F3, F10, F15; R3-R1-F1) ═══

describe("the unit panel after T61 r1", () => {
    test("R1-R1-F3: a change of period keeps the attempt; the new unit names it and holds its actions, and the first unit restores it", async () => {
        unitResponse = newFlowUnit({ stage: "WAITING_APPROVAL", ...withMaker("Rina PPIC") });
        const FEB = { ...RM_UNIT, month: 2 };
        let releaseFeb: (value: ResponseRecommendationUnitDTO) => void = () => undefined;
        const feb = new Promise<ResponseRecommendationUnitDTO>((resolve) => { releaseFeb = resolve; });
        const base = api.apiFetch.getMockImplementation()!;
        api.apiFetch.mockImplementation(async (path: string, options?: { searchParams?: { month?: number } }) =>
            path === `${BASE}/unit` && options?.searchParams?.month === 2 ? feb : base(path, options));
        let fail: (error: unknown) => void = () => undefined;
        posts[REJECT_PATH] = vi.fn()
            .mockImplementationOnce(() => new Promise((_resolve, reject) => { fail = reject; }))
            .mockImplementationOnce(() => rejectAnswer([row(UNIT, "FFO Januari 2027", "REJECTED")], 1, 0, true));
        const tree = (unit: typeof RM_UNIT) => (
            <RecommendationUnitPanel unit={unit} renderLegacy={() => <p>panel lama</p>} renderDialog={(context) => (
                <><button type="button" onClick={context.onClose}>sembunyikan dialog</button><RecommendationSignedDialogs {...context} /></>
            )} />
        );
        const view = providers(tree(RM_UNIT));
        // A new period re-renders the same host under the same providers.
        const rerenderWith = (unit: typeof RM_UNIT) => view.rerender(<JotaiProvider store={store}><QueryClientProvider client={client}>{tree(unit)}</QueryClientProvider></JotaiProvider>);
        await panelReady();
        click("Tolak");
        const open = await dialog();
        fireEvent.change(within(open).getByLabelText(/Alasan/), { target: { value: "Qty terlalu besar" } });
        click("Tolak", open);
        await waitFor(() => expect(callsTo(REJECT_PATH)).toHaveLength(1));
        fireEvent.click(screen.getByText("sembunyikan dialog"));
        await act(async () => { fail(lost()); });
        await screen.findByText("Status penyimpanan belum pasti");

        rerenderWith(FEB);
        expect(screen.queryByRole("region", { name: "Rekomendasi unit" })).toBeNull();
        await act(async () => { releaseFeb(newFlowUnit({ stage: "WAITING_APPROVAL", label: "FFO Februari 2027", ...withMaker("Rina PPIC") }, FEB)); });
        const panel = await panelReady();

        const notice = within(panel).getByRole("alert");
        expect(notice.textContent).toContain("Permintaan unit lain belum selesai");
        expect(notice.textContent).toContain("Januari 2027");
        // T61 r2 (R1-R2-F4): the request of the first unit holds nothing of this unit. Its own actions stay live, with their own slot.
        expect(within(panel).getByRole("button", { name: "Tolak" }).hasAttribute("disabled")).toBe(false);
        expect(within(panel).queryByRole("button", { name: "Buka Dialog" })).toBeNull();
        fireEvent.click(within(panel).getByRole("button", { name: "Tolak" }));
        const febDialog = await screen.findByRole("dialog");
        expect(within(febDialog).getByText("Tolak Rekomendasi FFO Februari 2027?")).toBeTruthy();
        click("Batal", febDialog);
        await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

        rerenderWith(RM_UNIT);
        fireEvent.click(await screen.findByRole("button", { name: "Buka Dialog" }));
        const reopened = await screen.findByRole("dialog");
        click("Kirim Ulang", reopened);
        await waitFor(() => expect(callsTo(REJECT_PATH)).toHaveLength(2));
        expect(bodyOf(callsTo(REJECT_PATH)[1])).toEqual(bodyOf(callsTo(REJECT_PATH)[0]));
    });

    // T61 r3 (S1-R3-F2, FS12): the lock follows the unit of the request, with no limit on the number of held requests.
    test("S1-R3-F2: requests held for three periods never hold the actions of a fourth period", async () => {
        unitResponse = newFlowUnit({ stage: "WAITING_APPROVAL", ...withMaker("Rina PPIC") });
        answerEachMonthOwnUnit("WAITING_APPROVAL");
        let latest: RecommendationPanelDialogContext | undefined;
        const tree = (unit: typeof RM_UNIT) => (
            <RecommendationUnitPanel unit={unit} renderLegacy={() => <p>panel lama</p>} renderDialog={(context) => { latest = context; return <RecommendationSignedDialogs {...context} />; }} />
        );
        const view = providers(tree(RM_UNIT));
        const rerenderWith = (unit: typeof RM_UNIT) => view.rerender(<JotaiProvider store={store}><QueryClientProvider client={client}>{tree(unit)}</QueryClientProvider></JotaiProvider>);
        await panelReady();
        for (const month of [1, 2, 3, 4]) {
            const unit = { ...RM_UNIT, month };
            if (month > 1) {
                client.setQueryData(recommendationKeys.unit(unit), newFlowUnit({ stage: "WAITING_APPROVAL", label: `FFO bulan ${month}`, ...withMaker("Rina PPIC") }, unit));
                rerenderWith(unit);
                await screen.findByRole("heading", { name: `FFO bulan ${month}` });
            }
            if (month === 4) break;
            act(() => {
                expect(latest!.slot.claim({
                    key: `held-${month}`, identity: `identity-${month}`, postReplayCodes: [], target: { kind: "reject" },
                    payload: { kind: "reject", body: { units: [{ unit, fingerprint: FINGERPRINT, maker_sign_off_id: MAKER_ID }], reason: "x" } },
                })).toBe(true);
            });
        }

        const panel = await panelReady();
        expect(within(panel).getByRole("button", { name: "Tolak" }).hasAttribute("disabled")).toBe(false);
        expect(within(panel).getByRole("button", { name: "Setujui" }).hasAttribute("disabled")).toBe(false);
        expect(within(panel).getAllByRole("alert")).toHaveLength(3);
    });

    // T61 r3 (S1-R3-F3, FD05), changed by T61 r5 (R5-F2, R5-F3): the failed refresh stays on the unit query that failed, with no warning state of its own.
    test("S1-R3-F3: a failed refresh of the request's unit shows the unit query error state on that unit, and Coba Lagi reads only that unit", async () => {
        unitResponse = newFlowUnit({ stage: "DRAFT" });
        answerEachMonthOwnUnit("DRAFT");
        const FEB = { ...RM_UNIT, month: 2 };
        posts[SUBMIT_PATH] = vi.fn().mockImplementationOnce(() => { throw lost(); }).mockImplementationOnce(() => submitOk(true));
        const tree = (unit: typeof RM_UNIT) => <RecommendationUnitPanel unit={unit} renderLegacy={() => <p>panel lama</p>} renderDialog={(context) => <RecommendationSignedDialogs {...context} />} />;
        const view = providers(tree(RM_UNIT));
        await panelReady();
        client.setQueryData(recommendationKeys.unit(FEB), newFlowUnit({ stage: "DRAFT", label: "FFO Februari 2027" }, FEB));
        click("Ajukan");
        const open = await dialog();
        click("Ajukan", open);
        await within(open).findByRole("button", { name: "Kirim Ulang" });
        view.rerender(<JotaiProvider store={store}><QueryClientProvider client={client}>{tree(FEB)}</QueryClientProvider></JotaiProvider>);

        const base = api.apiFetch.getMockImplementation()!;
        let januaryFails = true;
        api.apiFetch.mockImplementation(async (path: string, options?: { searchParams?: { month?: number } }) => {
            if (path === `${BASE}/unit` && options?.searchParams?.month === 1 && januaryFails) throw rejection(500, "INTERNAL_ERROR");
            return base(path, options);
        });
        click("Kirim Ulang", screen.getByRole("dialog"));
        await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
        await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
        // T61 r5 (R5-F2, R5-F3): no cross-unit warning. The failed read belongs to the January query, so the February panel stays clean.
        await waitFor(() => expect(callsTo(`${BASE}/unit`).some(([, options]) => (options as { searchParams: { month: number } }).searchParams.month === 1)).toBe(true));
        expect(screen.queryByText("Tersimpan, tetapi data gagal dimuat ulang")).toBeNull();
        expect(screen.queryByText("Data terbaru gagal dimuat")).toBeNull();

        // The standard error state of the January query shows when the user goes back to January, and Coba Lagi reads January only.
        view.rerender(<JotaiProvider store={store}><QueryClientProvider client={client}>{tree(RM_UNIT)}</QueryClientProvider></JotaiProvider>);
        expect(await screen.findByText("Data terbaru gagal dimuat")).toBeTruthy();
        const monthsRead = () => callsTo(`${BASE}/unit`).map(([, options]) => (options as { searchParams: { month: number } }).searchParams.month);
        const before = monthsRead().length;
        fireEvent.click(screen.getByRole("button", { name: "Coba Lagi" }));
        await waitFor(() => expect(monthsRead().length).toBeGreaterThan(before));
        expect(monthsRead().slice(before).every((month) => month === 1)).toBe(true);
        expect(screen.getByText("Data terbaru gagal dimuat")).toBeTruthy();

        januaryFails = false;
        fireEvent.click(screen.getByRole("button", { name: "Coba Lagi" }));
        await waitFor(() => expect(screen.queryByText("Data terbaru gagal dimuat")).toBeNull());
    });

    // T61 r2 (R3-R2-F1, BR19, FS01): the session can change to act-as after the dialog opened; the dialog must not send.
    test.each([
        ["Ajukan", { stage: "DRAFT" }, "forecast:rm:submit", SUBMIT_PATH],
        ["Tolak", { stage: "WAITING_APPROVAL", ...withMaker("Rina PPIC") }, "forecast:rm:approve", REJECT_PATH],
        ["Konfirmasi Kosong", { stage: "DRAFT", empty: true, totals: { work_order_count: 0, priority_count: 0, non_priority_count: 0 } }, "forecast:rm:approve", CONFIRM_EMPTY_PATH],
    ] as const)("%s: an act-as session that starts while the dialog is open holds the confirm button with the reason", async (label, unit, key, path) => {
        permission.keys = new Set(["forecast:rm:read", key]);
        unitResponse = newFlowUnit(unit);
        renderPanel();
        await panelReady();
        click(label);
        const open = await dialog();
        if (label === "Tolak") fireEvent.change(within(open).getByLabelText(/Alasan/), { target: { value: "Qty terlalu besar" } });

        act(() => { store.set(actAsTokenAtom, "act-as-token"); });

        const confirmButton = within(open).getByRole("button", { name: label });
        expect(confirmButton.hasAttribute("disabled")).toBe(true);
        expect(within(open).getByText("Tidak bisa dilakukan saat act-as")).toBeTruthy();
        fireEvent.click(confirmButton);
        expect(callsTo(path)).toHaveLength(0);
    });

    test("an act-as session that starts while Mulai Revisi is open keeps its confirm button live (Q39)", async () => {
        unitResponse = newFlowUnit({ stage: "APPROVED", ...withMaker("Rina PPIC"), ...withApprover("Budi Manager") });
        renderPanel();
        await panelReady();
        click("Mulai Revisi");
        const open = await dialog();

        act(() => { store.set(actAsTokenAtom, "act-as-token"); });

        expect(within(open).getByRole("button", { name: "Mulai Revisi" }).hasAttribute("disabled")).toBe(false);
    });

    // T61 r2 (R1-R2-F3, FS12): Back can show another period that is already in the cache while the dialog of the first one stays open.
    test("R1-R2-F3: an open dialog checks and reloads the unit of its own open, not the unit now on screen", async () => {
        unitResponse = newFlowUnit({ stage: "DRAFT" });
        answerEachMonthOwnUnit("DRAFT");
        const FEB = { ...RM_UNIT, month: 2 };
        posts[SUBMIT_PATH] = vi.fn().mockImplementationOnce(() => { throw lost(); }).mockImplementationOnce(() => submitOk(true));
        const tree = (unit: typeof RM_UNIT) => <RecommendationUnitPanel unit={unit} renderLegacy={() => <p>panel lama</p>} renderDialog={(context) => <RecommendationSignedDialogs {...context} />} />;
        const view = providers(tree(RM_UNIT));
        await panelReady();
        client.setQueryData(recommendationKeys.unit(FEB), newFlowUnit({ stage: "DRAFT", label: "FFO Februari 2027" }, FEB));
        click("Ajukan");
        const open = await dialog();
        click("Ajukan", open);
        await within(open).findByRole("button", { name: "Kirim Ulang" });

        view.rerender(<JotaiProvider store={store}><QueryClientProvider client={client}>{tree(FEB)}</QueryClientProvider></JotaiProvider>);
        const still = screen.getByRole("dialog");
        const before = callsTo(`${BASE}/unit`).length;
        click("Periksa Data", still);

        await waitFor(() => expect(callsTo(`${BASE}/unit`).length).toBeGreaterThan(before));
        const read = callsTo(`${BASE}/unit`).at(-1)?.[1] as { searchParams: { month: number } };
        expect(read.searchParams.month).toBe(1);
    });

    describe("act-as denies the four signed actions and keeps Mulai Revisi (BR19, ui.md → Permission matrix)", () => {
        const startActAs = () => act(() => { store.set(actAsTokenAtom, "act-as-token"); });
        const disabledWithReason = (name: string) => {
            const button = screen.getByRole("button", { name });
            expect(button.hasAttribute("disabled")).toBe(true);
            expect(button.getAttribute("aria-describedby")).toBeTruthy();
        };

        test("Ajukan is disabled with its reason, and no dialog opens", async () => {
            unitResponse = newFlowUnit({ stage: "DRAFT" });
            renderPanel();
            await panelReady();
            startActAs();

            disabledWithReason("Ajukan");
            expect(screen.getByText("Tidak bisa dilakukan saat act-as")).toBeTruthy();
            fireEvent.click(screen.getByRole("button", { name: "Ajukan" }));
            expect(screen.queryByRole("dialog")).toBeNull();
        });

        test("Tolak and Setujui are disabled with the same reason", async () => {
            unitResponse = newFlowUnit({ stage: "WAITING_APPROVAL", ...withMaker("Rina PPIC") });
            renderPanel();
            await panelReady();
            startActAs();

            disabledWithReason("Tolak");
            disabledWithReason("Setujui");
        });

        test("Konfirmasi Kosong is disabled with the same reason", async () => {
            unitResponse = newFlowUnit({ stage: "DRAFT", empty: true, totals: { work_order_count: 0, priority_count: 0, non_priority_count: 0 } });
            permission.keys = new Set(["forecast:rm:read", "forecast:rm:approve"]);
            renderPanel();
            await panelReady();
            startActAs();

            disabledWithReason("Konfirmasi Kosong");
        });

        test("Mulai Revisi stays live: it follows the key under act-as (Q39)", async () => {
            unitResponse = newFlowUnit({ stage: "APPROVED", ...withMaker("Rina PPIC"), ...withApprover("Budi Manager") });
            renderPanel();
            await panelReady();
            startActAs();

            expect(screen.getByRole("button", { name: "Mulai Revisi" }).hasAttribute("disabled")).toBe(false);
        });
    });

    test("R1-R1-F15: a failed read after a first answer keeps the numbers, marks them old, holds the actions, and offers Coba Lagi", async () => {
        unitResponse = newFlowUnit({ stage: "DRAFT" });
        renderPanel();
        const panel = await panelReady();
        expect(within(panel).getByRole("button", { name: "Ajukan" }).hasAttribute("disabled")).toBe(false);

        unitReadFails = true;
        await act(async () => { await client.refetchQueries({ queryKey: recommendationKeys.unit(RM_UNIT) }); });

        expect(await within(panel).findByText("Data terbaru gagal dimuat")).toBeTruthy();
        expect(within(panel).getByText("8 WO")).toBeTruthy();
        expect(within(panel).getByText("(data lama)")).toBeTruthy();
        expect(within(panel).getByRole("button", { name: "Ajukan" }).hasAttribute("disabled")).toBe(true);
        unitReadFails = false;
        fireEvent.click(within(panel).getByRole("button", { name: "Coba Lagi" }));
        await waitFor(() => expect(within(panel).queryByText("Data terbaru gagal dimuat")).toBeNull());
        expect(within(panel).getByRole("button", { name: "Ajukan" }).hasAttribute("disabled")).toBe(false);
    });
});

// ═══ T61 r1: the limits of Tolak and Konfirmasi Kosong, and their errors (R2-R1-F3, F4) ═══

describe("Tolak and Konfirmasi Kosong stay inside the contract (S15, S22, FS12)", () => {
    const manyUnits = (count: number, workOrders = 1): RecommendationRejectDialogUnit[] =>
        Array.from({ length: count }, (_, index) => ({ ...rejectUnit(`Unit ${index}`, { ...UNIT, kind: "PRODEV", key: `00000000-0000-4000-8000-${String(index).padStart(12, "0")}` }), work_order_count: workOrders }));

    test("Tolak of 201 units is disabled with the limit, and sends nothing", async () => {
        providers(<SlotHost>{(slot) => <RecommendationRejectDialog units={manyUnits(201)} slot={slot} onClose={vi.fn()} onReload={vi.fn()} />}</SlotHost>);
        const open = await dialog();

        expect(within(open).getByRole("button", { name: "Tolak" }).hasAttribute("disabled")).toBe(true);
        expect(within(open).getByText("Pilih paling banyak 200 unit")).toBeTruthy();
        expect(callsTo(REJECT_PATH)).toHaveLength(0);
    });

    test("Tolak of two units with 1100 WOs each is disabled with the WO limit, and one unit above 2000 WOs stays live (BR8)", async () => {
        const { unmount } = providers(<SlotHost>{(slot) => <RecommendationRejectDialog units={manyUnits(2, 1100)} slot={slot} onClose={vi.fn()} onReload={vi.fn()} />}</SlotHost>);
        const open = await dialog();
        expect(within(open).getByRole("button", { name: "Tolak" }).hasAttribute("disabled")).toBe(true);
        expect(within(open).getByText("Terlalu banyak WO dalam satu aksi. Kurangi unit yang dipilih.")).toBeTruthy();
        unmount();

        providers(<SlotHost>{(slot) => <RecommendationRejectDialog units={manyUnits(1, 2500)} slot={slot} onClose={vi.fn()} onReload={vi.fn()} />}</SlotHost>);
        expect(within(await dialog()).getByRole("button", { name: "Tolak" }).hasAttribute("disabled")).toBe(false);
    });

    test("Konfirmasi Kosong of 201 units is disabled with the limit", async () => {
        providers(<SlotHost>{(slot) => <RecommendationConfirmEmptyDialog units={manyUnits(201)} slot={slot} onClose={vi.fn()} onReload={vi.fn()} />}</SlotHost>);
        const open = await dialog();

        expect(within(open).getByRole("button", { name: "Konfirmasi Kosong" }).hasAttribute("disabled")).toBe(true);
        expect(within(open).getByText("Pilih paling banyak 200 unit")).toBeTruthy();
    });

    test("a 400 on the units shows the message in the dialog, never on the hidden field of the reason", async () => {
        posts[REJECT_PATH] = () => { throw rejection(400, "VALIDATION_ERROR", { details: [{ path: "units", message: "Terlalu banyak unit" }] }); };
        providers(<SlotHost>{(slot) => <RecommendationRejectDialog units={manyUnits(2)} slot={slot} onClose={vi.fn()} onReload={vi.fn()} />}</SlotHost>);
        const open = await dialog();
        fireEvent.change(within(open).getByLabelText(/Alasan/), { target: { value: "Qty terlalu besar" } });
        click("Tolak", open);

        expect(await within(open).findByRole("alert")).toBeTruthy();
    });

    test.each([
        ["Tolak", REJECT_PATH, "Alasan"],
        ["Konfirmasi Kosong", CONFIRM_EMPTY_PATH, null],
    ] as const)("%s: a resend answered 422 BATCH_TOO_LARGE is a sure refusal with Kurangi Pilihan, never an uncertain notice (T31)", async (label, path, reasonLabel) => {
        posts[path] = vi.fn()
            .mockImplementationOnce(() => { throw lost(); })
            .mockImplementationOnce(() => { throw rejection(422, "RECOMMENDATION_BATCH_TOO_LARGE"); });
        const onClose = vi.fn();
        providers(<SlotHost>{(slot) => label === "Tolak"
            ? <RecommendationRejectDialog units={manyUnits(2)} slot={slot} onClose={onClose} onReload={vi.fn()} />
            : <RecommendationConfirmEmptyDialog units={manyUnits(2)} slot={slot} onClose={onClose} onReload={vi.fn()} />}</SlotHost>);
        const open = await dialog();
        if (reasonLabel) fireEvent.change(within(open).getByLabelText(new RegExp(reasonLabel)), { target: { value: "Qty terlalu besar" } });
        click(label, open);
        await resendNow(open);

        expect(await within(open).findByText("Terlalu banyak WO dalam satu aksi. Kurangi unit yang dipilih.")).toBeTruthy();
        expect(within(open).queryByText("Status penyimpanan belum pasti")).toBeNull();
        click("Kurangi Pilihan", open);
        expect(onClose).toHaveBeenCalled();
    });
});

const resendNow = async (open: HTMLElement) => {
    click("Kirim Ulang", await within(open).findByRole("button", { name: "Kirim Ulang" }).then(() => open));
};
