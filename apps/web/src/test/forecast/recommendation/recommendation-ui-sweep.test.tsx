// @vitest-environment jsdom
// The sweep of fe-recommendation (T59, L230): ui.md → Blocking indicators (column Codes) and ui.md → Permission matrix, each
// row proved against the screen. The rows of ui.md → Elements and → States have their tests in the files named in the T59
// report; this file holds the two tables that no other file proves row by row.
import { beforeEach, describe, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Provider as JotaiProvider } from "jotai";
import { createStore } from "jotai/vanilla";
import type { ReactNode } from "react";
import {
    RECOMMENDATION_BLOCKER_ACTION,
    RECOMMENDATION_BLOCKER_CAUSE,
    RECOMMENDATION_BLOCKER_OWNER,
    type RecommendationBlockerActionDTO,
    type RecommendationBlockerCauseDTO,
    type RecommendationBlockerDTO,
    type RecommendationBlockerOwnerDTO,
    type ResponseRecommendationUnitDTO,
} from "@erp/shared/forecast/recommendation/recommendation.schema";
import { BLOCKER_ACTION_TEXT, BLOCKER_OWNER_LABELS } from "@/features/forecast/recommendation/components/blocker-text";
import { RecommendationBlockerStrip } from "@/features/forecast/recommendation/components/recommendation-blocker-strip";
import { RecommendationSignedDialogs } from "@/features/forecast/recommendation/components/recommendation-signed-dialogs";
import { RecommendationUnitPanel } from "@/features/forecast/recommendation/components/recommendation-unit-panel";
import { actAsTokenAtom } from "@/features/auth/auth.store";
import { PERMISSIONS } from "@/shared/permissions";
import { blocker, ITEM_A, newFlowUnit, withApprover, withMaker } from "./unit-panel.fixtures";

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
    Link: ({ to, children, ...rest }: { to: string; children: ReactNode }) => <a href={to} {...rest}>{children}</a>,
}));

// ═══ Blocking indicators (ui.md, column Codes; SE2, P4-R28-F1) ═══════════════════════════════════════════════════

/**
 * The text of ui.md → Blocking indicators, one entry for each code of the three exported lists. A code of the list with no
 * entry here fails the test. The line of a list or PO cause adds the item name or the supplier to the sample text of ui.md
 * (ui.md → Elements, Blocking strip: "the rows (item, cause) ... and the POs"), so the item row and the PO line below are
 * the implemented superset of the ui.md sample.
 */
const UI_CAUSE_LINE: Record<RecommendationBlockerCauseDTO, { blocker: RecommendationBlockerDTO; text: string }> = {
    SUPPLIER_MISSING: { blocker: blocker({ cause: "SUPPLIER_MISSING", owners: ["PURCHASE"], action: "SET_PREFERRED_SUPPLIER", rows: [{ item_id: ITEM_A, sku: "RM-005", name: "Bibit Melati", cause: "NO_PREFERRED_SUPPLIER" }] }), text: "RM-005 (Bibit Melati) — Supplier belum tersedia" },
    NOT_SUBMITTED: { blocker: blocker({ cause: "NOT_SUBMITTED", owners: ["PPIC"], action: "SUBMIT" }), text: "Belum diajukan PPIC" },
    WAITING_APPROVAL: { blocker: blocker({ cause: "WAITING_APPROVAL", owners: ["MANAGER_SC"], action: "APPROVE_OR_REJECT" }), text: "Menunggu Approval Manager Supply Chain" },
    EMPTY_CONFIRMATION_REQUIRED: { blocker: blocker({ cause: "EMPTY_CONFIRMATION_REQUIRED", owners: ["MANAGER_SC"], action: "CONFIRM_EMPTY" }), text: "Perlu konfirmasi kosong — Manager SC" },
    REVISION_REQUIRED: { blocker: blocker({ cause: "REVISION_REQUIRED", owners: ["PPIC"], action: "EDIT_AND_RESUBMIT" }), text: "Perlu revisi: Qty salah" },
    DRAFT_PO_CREATED: { blocker: blocker({ cause: "DRAFT_PO_CREATED", owners: ["PURCHASE"], action: "VIEW_DRAFT_PO", pos: [{ po_slug: "dpo-001", po_number: "DPO-001", supplier_name: "Supplier A", status: "DRAFT", open_qty: 40, item_sku: null, unit_name: null }] }), text: "Draft PO sudah dibuat: DPO-001" },
    DRAFT_PO_OPEN: { blocker: blocker({ cause: "DRAFT_PO_OPEN", owners: ["PURCHASE"], action: "DELETE_DRAFT_WITH_REASON", pos: [{ po_slug: "dpo-001", po_number: "DPO-001", supplier_name: "Supplier A", status: "DRAFT", open_qty: 40, item_sku: null, unit_name: null }] }), text: "Draft PO masih terbuka: DPO-001 — Supplier A" },
    PO_PENDING_APPROVAL: { blocker: blocker({ cause: "PO_PENDING_APPROVAL", owners: ["PURCHASE"], action: "REQUEST_CORRECTION_THEN_DELETE", pos: [{ po_slug: "po-12", po_number: "PO-0012", supplier_name: "Supplier A", status: "PENDING_APPROVAL", open_qty: 40, item_sku: null, unit_name: null }] }), text: "PO menunggu persetujuan: PO-0012" },
    PO_OPEN_QTY: { blocker: blocker({ cause: "PO_OPEN_QTY", owners: ["PURCHASE"], action: "CANCEL_PO_QTY", pos: [{ po_slug: "po-12", po_number: "PO-0012", supplier_name: "Supplier A", status: "ORDERED", open_qty: 40, item_sku: "RM-001", unit_name: "KG" }] }), text: "PO berjalan: PO-0012 — Supplier A, RM-001: 40 KG" },
    SIGN_OFF_STALE: { blocker: blocker({ cause: "SIGN_OFF_STALE", owners: ["MANAGER_SC"], action: "REJECT_THEN_RESUBMIT" }), text: "Isi berubah setelah diajukan" },
    RM_PERIOD_FINALIZED: { blocker: blocker({ cause: "RM_PERIOD_FINALIZED", owners: ["ADMIN_FORECAST"], action: "UNFINALIZE_PERIOD" }), text: "Periode sudah di-finalize" },
    RATE_MISSING: { blocker: blocker({ cause: "RATE_MISSING", owners: ["ADMIN_KURS"], action: "REFRESH_RATE" }), text: "Kurs belum tersedia" },
    LEGACY: { blocker: blocker({ cause: "LEGACY", owners: ["PPIC", "MANAGER_SC"], action: "FINISH_ON_CANDIDATES" }), text: "Unit masih memakai alur lama" },
    LEGACY_FINISHED: { blocker: blocker({ cause: "LEGACY_FINISHED", owners: ["PURCHASE", "PPIC"], action: "NO_ACTION" }), text: "Unit lama sudah selesai. Tidak ada aksi lagi." },
};

/** The owner and the action text of ui.md → Blocking indicators (columns Owner and Action). */
const UI_OWNER: Record<RecommendationBlockerOwnerDTO, string> = {
    PPIC: "PPIC", MANAGER_SC: "Manager SC", PURCHASE: "Purchase", ADMIN_FORECAST: "Admin Forecast", ADMIN_KURS: "Admin Kurs",
};
const UI_ACTION: Record<RecommendationBlockerActionDTO, string> = {
    SET_PREFERRED_SUPPLIER: "Atur supplier utama item",
    SUBMIT: "Ajukan",
    APPROVE_OR_REJECT: "Setujui atau Tolak",
    CONFIRM_EMPTY: "Konfirmasi Kosong",
    EDIT_AND_RESUBMIT: "Ubah, lalu ajukan ulang",
    VIEW_DRAFT_PO: "Lihat Draft PO",
    DELETE_DRAFT_WITH_REASON: "Hapus draft dengan alasan",
    REQUEST_CORRECTION_THEN_DELETE: "Minta koreksi, lalu hapus draft",
    CANCEL_PO_QTY: "Batalkan qty PO",
    REJECT_THEN_RESUBMIT: "Tolak, lalu PPIC mengajukan ulang",
    UNFINALIZE_PERIOD: "Buka periode (Unfinalize)",
    REFRESH_RATE: "Perbarui kurs",
    FINISH_ON_CANDIDATES: "Selesaikan di halaman Kandidat WO",
    NO_ACTION: "Tidak ada aksi",
};

describe("Blocking indicators: every code of the three exported lists has its text of ui.md (SE2, P4-R28-F1, BR24)", () => {
    test.each(RECOMMENDATION_BLOCKER_CAUSE)("cause %s: the strip shows the ui.md text, its owners, and its action", (cause) => {
        const entry = UI_CAUSE_LINE[cause];
        // A code of the list with no row of ui.md fails here before it can ship with no text.
        expect(entry, `no ui.md text for the cause ${cause}`).toBeDefined();
        expect(entry.blocker.cause).toBe(cause);
        render(<RecommendationBlockerStrip blockers={[entry.blocker]} rejectNote="Qty salah" />);
        const text = screen.getByRole("alert").textContent ?? "";
        expect(text).toContain(entry.text);
        expect(text).toContain(`Pemilik: ${entry.blocker.owners.map((owner) => UI_OWNER[owner]).join(" dan ")}`);
        expect(text).toContain(`Aksi: ${UI_ACTION[entry.blocker.action]}`);
    });

    test.each(RECOMMENDATION_BLOCKER_OWNER)("owner %s has the label of ui.md → Actors", (owner) => {
        expect(UI_OWNER[owner], `no ui.md label for the owner ${owner}`).toBeDefined();
        expect(BLOCKER_OWNER_LABELS[owner]).toBe(UI_OWNER[owner]);
    });

    test.each(RECOMMENDATION_BLOCKER_ACTION)("action %s has the text of ui.md → Blocking indicators", (action) => {
        expect(UI_ACTION[action], `no ui.md text for the action ${action}`).toBeDefined();
        expect(BLOCKER_ACTION_TEXT[action]).toBe(UI_ACTION[action]);
    });

    test("the three tables of this file hold exactly the codes of the exported lists (no stale code stays)", () => {
        expect(Object.keys(UI_CAUSE_LINE).sort()).toEqual([...RECOMMENDATION_BLOCKER_CAUSE].sort());
        expect(Object.keys(UI_OWNER).sort()).toEqual([...RECOMMENDATION_BLOCKER_OWNER].sort());
        expect(Object.keys(UI_ACTION).sort()).toEqual([...RECOMMENDATION_BLOCKER_ACTION].sort());
    });
});

// ═══ Permission matrix (ui.md → Permission matrix, the unit panel rows) ══════════════════════════════════════════

type Role = "PPIC" | "Manager SC" | "Both" | "Purchase" | "Reader" | "Admin Forecast" | "Admin Kurs";
type ActionName = "Ajukan" | "Setujui" | "Tolak" | "Konfirmasi Kosong" | "Mulai Revisi";

/** The keys of each role of ui.md (the roles PPIC and Manager SC also hold the read key, "Reader" holds only it). */
const ROLE_KEYS: Record<Role, string[]> = {
    PPIC: [PERMISSIONS.forecastRm.read, PERMISSIONS.forecastRm.submit],
    "Manager SC": [PERMISSIONS.forecastRm.read, PERMISSIONS.forecastRm.approve],
    Both: [PERMISSIONS.forecastRm.read, PERMISSIONS.forecastRm.submit, PERMISSIONS.forecastRm.approve],
    Purchase: [PERMISSIONS.purchase.localRead, PERMISSIONS.purchase.localWrite, PERMISSIONS.purchase.localDelete],
    Reader: [PERMISSIONS.forecastRm.read],
    "Admin Forecast": [PERMISSIONS.forecastRm.unfinalize],
    "Admin Kurs": ["master:exchange_rate:refresh"],
};

/** The row cells "submit (Ajukan) and Mulai Revisi" and "approve, reject, confirm empty" of the matrix, by role. */
const CAN_SUBMIT: Record<Role, boolean> = { PPIC: true, "Manager SC": false, Both: true, Purchase: false, Reader: false, "Admin Forecast": false, "Admin Kurs": false };
const CAN_APPROVE: Record<Role, boolean> = { PPIC: false, "Manager SC": true, Both: true, Purchase: false, Reader: false, "Admin Forecast": false, "Admin Kurs": false };

type Scenario = { name: string; unit: () => ResponseRecommendationUnitDTO; expected: (submit: boolean, approve: boolean) => ActionName[] };
const SCENARIOS: Scenario[] = [
    { name: "a Draf unit with WOs", unit: () => newFlowUnit({ stage: "DRAFT" }), expected: (submit) => (submit ? ["Ajukan"] : []) },
    { name: "a Perlu Revisi unit with WOs", unit: () => newFlowUnit({ stage: "REVISION_REQUIRED", ...withMaker() }), expected: (submit) => (submit ? ["Ajukan"] : []) },
    { name: "a Menunggu Approval unit", unit: () => newFlowUnit({ stage: "WAITING_APPROVAL", ...withMaker() }), expected: (_submit, approve) => (approve ? ["Tolak", "Setujui"] : []) },
    { name: "a Disetujui unit", unit: () => newFlowUnit({ stage: "APPROVED", ...withMaker(), ...withApprover() }), expected: (submit) => (submit ? ["Mulai Revisi"] : []) },
    {
        name: "an empty Draf unit",
        unit: () => newFlowUnit({ stage: "DRAFT", empty: true, totals: { work_order_count: 0, priority_count: 0, non_priority_count: 0 } }),
        expected: (_submit, approve) => (approve ? ["Konfirmasi Kosong"] : []),
    },
];
const ALL_ACTIONS: ActionName[] = ["Ajukan", "Setujui", "Tolak", "Konfirmasi Kosong", "Mulai Revisi"];

let unitResponse: ResponseRecommendationUnitDTO;

beforeEach(() => {
    cleanup();
    api.apiFetch.mockReset();
    api.apiFetch.mockImplementation(async (path: string) => {
        if (path === "/forecast/recommendation/unit") return unitResponse;
        return { items: [], total: 0, page: 1, take: 20 };
    });
});

describe("Permission matrix: the unit panel shows an action only to the role that holds its key; every deny cell hides it (BR19)", () => {
    const cases = (Object.keys(ROLE_KEYS) as Role[]).flatMap((role) => SCENARIOS.map((scenario) => [role, scenario.name, scenario] as const));

    test.each(cases)("%s with %s", async (role, _name, scenario) => {
        permission.keys = new Set(ROLE_KEYS[role]);
        unitResponse = scenario.unit();
        const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        render(
            <JotaiProvider store={createStore()}>
                <QueryClientProvider client={client}>
                    <RecommendationUnitPanel unit={unitResponse.unit} renderLegacy={() => <p>panel lama</p>} />
                </QueryClientProvider>
            </JotaiProvider>,
        );
        await screen.findByRole("region", { name: "Rekomendasi unit" });
        await waitFor(() => expect(screen.queryByLabelText("Memuat rekomendasi")).toBeNull());

        const expected = scenario.expected(CAN_SUBMIT[role], CAN_APPROVE[role]);
        for (const name of ALL_ACTIONS) {
            expect(Boolean(screen.queryByRole("button", { name })), `${role}, ${scenario.name}: ${name}`).toBe(expected.includes(name));
        }
    });
});

// T61 r1 (R3-R1-F13, FQ02, FQ04, T59): the cell "any submit, approve, reject, or confirm under act-as" is `deny` for every role.
// Each role and each scenario of the matrix runs again under act-as. A deny cell of this track is a disabled control with its
// reason and no request; Mulai Revisi follows its key (Q39). The old RM controls (deny for a unit of the new flow) are proved in
// `test/forecast/rm/components/index.test.tsx` (the three cases of "hides bulk approval, row review, and the review dialog").
describe("Permission matrix under act-as: the four signed actions are held with their reason for every role (BR19, Q39)", () => {
    const cases = (Object.keys(ROLE_KEYS) as Role[]).flatMap((role) => SCENARIOS.map((scenario) => [role, scenario.name, scenario] as const));

    test.each(cases)("%s with %s", async (role, _name, scenario) => {
        permission.keys = new Set(ROLE_KEYS[role]);
        unitResponse = scenario.unit();
        const store = createStore();
        store.set(actAsTokenAtom, "act-as-token");
        const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        render(
            <JotaiProvider store={store}>
                <QueryClientProvider client={client}>
                    {/* The production dialogs are wired (T61 r3, S2-R3-F5): a denied control must open none of them. */}
                    <RecommendationUnitPanel unit={unitResponse.unit} renderLegacy={() => <p>panel lama</p>} renderDialog={(context) => <RecommendationSignedDialogs {...context} />} />
                </QueryClientProvider>
            </JotaiProvider>,
        );
        await screen.findByRole("region", { name: "Rekomendasi unit" });
        await waitFor(() => expect(screen.queryByLabelText("Memuat rekomendasi")).toBeNull());

        // The same buttons show as without act-as: the key decides what shows, act-as decides what works.
        const expected = scenario.expected(CAN_SUBMIT[role], CAN_APPROVE[role]);
        for (const name of ALL_ACTIONS) {
            const found = screen.queryByRole("button", { name });
            expect(Boolean(found), `${role}, ${scenario.name}: ${name}`).toBe(expected.includes(name));
            if (!found) continue;
            const denied = name !== "Mulai Revisi";
            expect(found.hasAttribute("disabled"), `${role}, ${scenario.name}: ${name} disabled`).toBe(denied);
            expect(Boolean(found.getAttribute("aria-describedby")), `${role}, ${scenario.name}: ${name} reason`).toBe(denied);
        }
        // T61 r2 (R3-R2-F6): each denied control is tried. No dialog opens (Mulai Revisi is the one live control and is not tried here).
        for (const name of ALL_ACTIONS.filter((candidate) => candidate !== "Mulai Revisi")) {
            const found = screen.queryByRole("button", { name });
            if (found) fireEvent.click(found);
        }
        expect(screen.queryByRole("dialog"), `${role}, ${scenario.name}: a denied control opened a dialog`).toBeNull();
        // No request leaves for a denied control: the panel only reads.
        expect(api.apiFetch.mock.calls.every(([path]) => !String(path).includes("/submit") && !String(path).includes("/reject") && !String(path).includes("/confirm-empty") && !String(path).includes("/approve"))).toBe(true);
    });
});
