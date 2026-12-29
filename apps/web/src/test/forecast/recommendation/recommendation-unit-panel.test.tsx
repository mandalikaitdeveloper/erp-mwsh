// @vitest-environment jsdom
import { beforeEach, describe, expect, test, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Provider as JotaiProvider } from "jotai";
import { createStore } from "jotai/vanilla";
import { useEffect, type ReactNode } from "react";
import type { RecommendationUnitDTO, ResponseRecommendationUnitDTO } from "@erp/shared/forecast/recommendation/recommendation.schema";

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

// The router is replaced by a link that prints its target: the test reads the URL that the user would open.
vi.mock("@tanstack/react-router", () => ({
    Link: ({ to, params, search, children, ...rest }: { to: string; params?: Record<string, string>; search?: Record<string, string | number>; children: ReactNode }) => {
        const path = Object.entries(params ?? {}).reduce((acc, [key, value]) => acc.replace(`$${key}`, value), to);
        const query = new URLSearchParams(Object.entries(search ?? {}).map(([key, value]) => [key, String(value)])).toString();
        return <a href={query ? `${path}?${query}` : path} {...rest}>{children}</a>;
    },
}));

import { RecommendationUnitPanel, type RecommendationPanelDialogContext } from "@/features/forecast/recommendation/components/recommendation-unit-panel";
import { blocker, DISCONTINUE_UNIT, historyPage, legacyUnit, newFlowUnit, PRODEV_UNIT, RM_UNIT, withApprover, withMaker } from "./unit-panel.fixtures";
import { FINGERPRINT, LIFECYCLE_ID } from "./fixtures";

let unitResponse: ResponseRecommendationUnitDTO;

function wrap(ui: ReactNode) {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return { client, ...render(<JotaiProvider store={createStore()}><QueryClientProvider client={client}>{ui}</QueryClientProvider></JotaiProvider>) };
}

function renderPanel(unit: RecommendationUnitDTO = RM_UNIT, renderDialog?: (context: RecommendationPanelDialogContext) => ReactNode) {
    const renderLegacy = vi.fn((finished: boolean) => <p>{`panel lama, selesai=${finished}`}</p>);
    const view = wrap(<RecommendationUnitPanel unit={unit} renderLegacy={renderLegacy} renderDialog={renderDialog} />);
    return { ...view, renderLegacy };
}

const loaded = () => screen.findByRole("region", { name: "Rekomendasi unit" });
const button = (name: string) => screen.queryByRole("button", { name });

beforeEach(() => {
    api.apiFetch.mockReset();
    permission.keys = new Set(["forecast:rm:read", "forecast:rm:submit"]);
    unitResponse = newFlowUnit();
    api.apiFetch.mockImplementation(async (path: string) => {
        if (path === "/forecast/recommendation/unit") return unitResponse;
        if (path === "/forecast/recommendation/unit/draft-pos") return { items: [], total: 0, page: 1, take: 20 };
        if (path === "/forecast/recommendation/unit/history") return { items: [], total: 0, page: 1, take: 20 };
        return {};
    });
});

describe("totals and stage (AC3, BR4)", () => {
    test("shows the WO count and the Priority totals of the whole unit: 3 Priority and 5 Non-Priority of 8 WOs", async () => {
        renderPanel();
        const panel = await loaded();
        expect(within(panel).getByText("8 WO")).toBeTruthy();
        expect(within(panel).getByText("Priority 3")).toBeTruthy();
        expect(within(panel).getByText("Non-Priority 5")).toBeTruthy();
    });

    test.each([
        ["DRAFT", "Draf"],
        ["WAITING_APPROVAL", "Menunggu Approval"],
        ["REVISION_REQUIRED", "Perlu Revisi"],
        ["APPROVED", "Disetujui"],
        ["CONFIRMED_EMPTY", "Kosong Terkonfirmasi"],
    ])("the pill of %s reads %s", async (stage, label) => {
        unitResponse = newFlowUnit({ stage });
        renderPanel();
        const panel = await loaded();
        expect(within(panel).getByText(label, { selector: "span" })).toBeTruthy();
    });
});

describe("signature boxes (BR23, AC6, AC7, AC30)", () => {
    test("an unsigned unit shows the three boxes with their captions", async () => {
        renderPanel();
        const panel = await loaded();
        expect(within(panel).getByText("Belum ditandatangani")).toBeTruthy();
        expect(within(panel).getByText("( Head Dept / Manager )")).toBeTruthy();
        expect(within(panel).getByText("( Direktur / CSCO )")).toBeTruthy();
    });

    test("a signed unit shows the maker and the approver name; the third box has no signer", async () => {
        unitResponse = newFlowUnit({ stage: "APPROVED", ...withMaker("Rina PPIC"), ...withApprover("Budi Manager") });
        renderPanel();
        const panel = await loaded();
        expect(within(panel).getByText("Rina PPIC")).toBeTruthy();
        expect(within(panel).getByText("Budi Manager")).toBeTruthy();
        expect(within(panel).getByText("( Direktur / CSCO )")).toBeTruthy();
    });

    // The wire carries every date as an ISO string: a read that skips the schema parse hands a string to the box (R4-H1).
    test("a signed unit read from the wire shape (dates as ISO strings) shows its signers without throwing", async () => {
        unitResponse = JSON.parse(JSON.stringify(newFlowUnit({ stage: "APPROVED", ...withMaker("Rina PPIC"), ...withApprover("Budi Manager") })));
        renderPanel();
        const panel = await loaded();
        expect(within(panel).getByText("Rina PPIC")).toBeTruthy();
        expect(within(panel).getByText("Budi Manager")).toBeTruthy();
    });

    test("an empty confirmation is marked in the approver box", async () => {
        unitResponse = newFlowUnit({ stage: "CONFIRMED_EMPTY", empty: true, ...withApprover("Budi Manager", true) });
        renderPanel();
        const panel = await loaded();
        expect(within(panel).getByText("Kosong dikonfirmasi")).toBeTruthy();
    });
});

describe("actions by stage and permission (AC31, AC51, ui.md → Unit panel)", () => {
    const SUBMIT = ["forecast:rm:read", "forecast:rm:submit"];
    const APPROVE = ["forecast:rm:read", "forecast:rm:approve"];
    const BOTH = ["forecast:rm:read", "forecast:rm:submit", "forecast:rm:approve"];

    test.each([
        ["DRAFT", SUBMIT, ["Ajukan"]],
        ["REVISION_REQUIRED", SUBMIT, ["Ajukan"]],
        ["WAITING_APPROVAL", SUBMIT, []],
        ["APPROVED", SUBMIT, ["Mulai Revisi"]],
        ["DRAFT", APPROVE, []],
        ["WAITING_APPROVAL", APPROVE, ["Tolak", "Setujui"]],
        ["APPROVED", APPROVE, []],
        ["APPROVED", BOTH, ["Mulai Revisi"]],
        ["WAITING_APPROVAL", BOTH, ["Tolak", "Setujui"]],
        ["CONFIRMED_EMPTY", BOTH, []],
        ["DRAFT", ["forecast:rm:read"], []],
    ] as const)("%s with %j shows %j", async (stage, keys, expected) => {
        permission.keys = new Set(keys);
        unitResponse = newFlowUnit({ stage });
        renderPanel();
        await loaded();
        const all = ["Ajukan", "Setujui", "Tolak", "Konfirmasi Kosong", "Mulai Revisi"];
        for (const name of all) expect(Boolean(button(name)), name).toBe((expected as readonly string[]).includes(name));
    });

    test("AC31: a WAITING_APPROVAL unit shows its text and no enabled edit action for PPIC", async () => {
        unitResponse = newFlowUnit({ stage: "WAITING_APPROVAL", blockers: [blocker({ cause: "WAITING_APPROVAL", owners: ["MANAGER_SC"], action: "APPROVE_OR_REJECT" })] });
        renderPanel();
        await loaded();
        expect(screen.getByRole("alert").textContent).toContain("Menunggu Approval Manager Supply Chain");
        expect(screen.queryAllByRole("button").filter((item) => !item.hasAttribute("disabled") && ["Ajukan", "Mulai Revisi", "Setujui"].includes(item.textContent ?? ""))).toHaveLength(0);
    });

    test("AC20a: an empty unit offers no Ajukan; Manager SC gets Konfirmasi Kosong", async () => {
        permission.keys = new Set(BOTH);
        unitResponse = newFlowUnit({ empty: true, totals: { work_order_count: 0, priority_count: 0, non_priority_count: 0 }, blockers: [blocker({ cause: "EMPTY_CONFIRMATION_REQUIRED", owners: ["MANAGER_SC"], action: "CONFIRM_EMPTY" })] });
        renderPanel();
        await loaded();
        expect(screen.getByRole("alert").textContent).toContain("Perlu konfirmasi kosong — Manager SC");
        expect(button("Ajukan")).toBeNull();
        expect(button("Konfirmasi Kosong")).toBeTruthy();
    });

    test("Konfirmasi Kosong is hidden for a unit that is already confirmed and for PPIC", async () => {
        permission.keys = new Set(APPROVE);
        unitResponse = newFlowUnit({ stage: "CONFIRMED_EMPTY", empty: true });
        renderPanel();
        await loaded();
        expect(button("Konfirmasi Kosong")).toBeNull();
    });

    test("Ajukan is disabled with the strip cause while a supplier is missing", async () => {
        unitResponse = newFlowUnit({ blockers: [blocker({ cause: "SUPPLIER_MISSING", owners: ["PURCHASE"], action: "SET_PREFERRED_SUPPLIER" })] });
        renderPanel();
        await loaded();
        const ajukan = button("Ajukan") as HTMLButtonElement;
        expect(ajukan.disabled).toBe(true);
        expect(ajukan.getAttribute("aria-describedby")).toBeTruthy();
        expect(document.getElementById(ajukan.getAttribute("aria-describedby") ?? "")?.textContent).toBe("Supplier belum tersedia");
    });

    test("Setujui is disabled with the stale cause, and Tolak stays enabled (BR8, BR13)", async () => {
        permission.keys = new Set(APPROVE);
        unitResponse = newFlowUnit({ stage: "WAITING_APPROVAL", blockers: [blocker({ cause: "SIGN_OFF_STALE", owners: ["MANAGER_SC"], action: "REJECT_THEN_RESUBMIT" })] });
        renderPanel();
        await loaded();
        const setujui = button("Setujui") as HTMLButtonElement;
        expect(setujui.disabled).toBe(true);
        expect(document.getElementById(setujui.getAttribute("aria-describedby") ?? "")?.textContent).toBe("Isi berubah setelah diajukan");
        expect((button("Tolak") as HTMLButtonElement).disabled).toBe(false);
    });

    test.each(["RM_PERIOD_FINALIZED", "RATE_MISSING"] as const)("Setujui is disabled by %s", async (cause) => {
        permission.keys = new Set(APPROVE);
        unitResponse = newFlowUnit({ stage: "WAITING_APPROVAL", blockers: [blocker({ cause, owners: ["ADMIN_KURS"], action: "REFRESH_RATE" })] });
        renderPanel();
        await loaded();
        expect((button("Setujui") as HTMLButtonElement).disabled).toBe(true);
    });

    test("an information cause does not disable Setujui", async () => {
        permission.keys = new Set(APPROVE);
        unitResponse = newFlowUnit({ stage: "WAITING_APPROVAL", blockers: [blocker({ cause: "WAITING_APPROVAL", owners: ["MANAGER_SC"], action: "APPROVE_OR_REJECT" })] });
        renderPanel();
        await loaded();
        expect((button("Setujui") as HTMLButtonElement).disabled).toBe(false);
    });

    test("Mulai Revisi stays enabled while Purchase POs block it: the dialog lists them on the 409", async () => {
        unitResponse = newFlowUnit({ stage: "APPROVED", blockers: [blocker({ cause: "PO_OPEN_QTY", owners: ["PURCHASE"], action: "CANCEL_PO_QTY", pos: [{ po_slug: "po-12", po_number: "PO-0012", supplier_name: "PT Wangi", status: "ORDERED", open_qty: 40, item_sku: null, unit_name: null }] })] });
        renderPanel();
        await loaded();
        expect((button("Mulai Revisi") as HTMLButtonElement).disabled).toBe(false);
    });

    // ui.md:30 (DS-B01): the edit buttons are the primary action on Prodev and Discontinue, so Ajukan is outline there.
    test.each([
        ["RM_GROUP", RM_UNIT, true],
        ["PRODEV", PRODEV_UNIT, false],
        ["DISCONTINUE", DISCONTINUE_UNIT, false],
    ] as const)("Ajukan is the primary (default) button on %s only: %s", async (_kind, unit, primary) => {
        unitResponse = newFlowUnit({}, unit);
        renderPanel(unit);
        await loaded();
        expect((button("Ajukan") as HTMLButtonElement).className.includes("bg-primary")).toBe(primary);
    });

    test("Setujui is the success button, Tolak the destructive one, Mulai Revisi an outline (ui.md, AC51)", async () => {
        permission.keys = new Set(BOTH);
        unitResponse = newFlowUnit({ stage: "WAITING_APPROVAL" });
        const { unmount } = renderPanel();
        await loaded();
        expect((button("Setujui") as HTMLButtonElement).className).toContain("bg-success");
        expect((button("Tolak") as HTMLButtonElement).className).toContain("destructive");
        unmount();
        unitResponse = newFlowUnit({ stage: "APPROVED" });
        renderPanel();
        await loaded();
        const revise = button("Mulai Revisi") as HTMLButtonElement;
        expect(revise.className).toContain("border-border");
        expect(revise.className).not.toContain("bg-primary");
    });
});

describe("the panel host owns the attempt slot and the dialog state (T18, ui.md:35)", () => {
    test("a click on Ajukan opens the submit dialog through the host; the slot stays the one of the host", async () => {
        const seen: RecommendationPanelDialogContext[] = [];
        renderPanel(RM_UNIT, (context) => {
            seen.push(context);
            return <p>{`dialog: ${context.action ?? "tertutup"}`}</p>;
        });
        await loaded();
        expect(screen.getByText("dialog: tertutup")).toBeTruthy();
        fireEvent.click(button("Ajukan") as HTMLButtonElement);
        expect(screen.getByText("dialog: submit")).toBeTruthy();
        const last = seen.at(-1);
        // The slot belongs to the host: the closed and the open render hold the same slot, never a new one per open (T61 r1, R1-R1-F17).
        expect(last?.slot.get).toBe(seen[0]?.slot.get);
        expect(last?.view.flow).toBe("RECOMMENDATION");
        last?.onClose();
        await waitFor(() => expect(screen.getByText("dialog: tertutup")).toBeTruthy());
    });

    test.each([
        ["WAITING_APPROVAL", "Setujui", "approve"],
        ["WAITING_APPROVAL", "Tolak", "reject"],
        ["APPROVED", "Mulai Revisi", "revise"],
    ] as const)("%s: %s opens the %s dialog", async (stage, name, action) => {
        permission.keys = new Set(["forecast:rm:read", "forecast:rm:submit", "forecast:rm:approve"]);
        unitResponse = newFlowUnit({ stage });
        renderPanel(RM_UNIT, (context) => <p>{`dialog: ${context.action ?? "tertutup"}`}</p>);
        await loaded();
        fireEvent.click(button(name) as HTMLButtonElement);
        expect(screen.getByText(`dialog: ${action}`)).toBeTruthy();
    });

    test("an empty unit: Konfirmasi Kosong opens the confirm-empty dialog", async () => {
        permission.keys = new Set(["forecast:rm:read", "forecast:rm:approve"]);
        unitResponse = newFlowUnit({ empty: true });
        renderPanel(RM_UNIT, (context) => <p>{`dialog: ${context.action ?? "tertutup"}`}</p>);
        await loaded();
        fireEvent.click(button("Konfirmasi Kosong") as HTMLButtonElement);
        expect(screen.getByText("dialog: confirm-empty")).toBeTruthy();
    });

    // T61 r1 (R1-R1-F17, R3-R1-F14, FQ08): a held attempt, not a type check of the slot.
    test("an attempt in the slot survives a close, a reopen, and a refetch of the unit with the same key and payload", async () => {
        let slot: RecommendationPanelDialogContext["slot"] | undefined;
        const { client } = renderPanel(RM_UNIT, (context) => {
            slot = context.slot;
            return <p>{`dialog: ${context.action ?? "tertutup"}`}</p>;
        });
        await loaded();
        const attempt = {
            key: "key-held", identity: "identity-held", postReplayCodes: [] as string[],
            payload: { kind: "submit" as const, body: { unit: RM_UNIT, fingerprint: FINGERPRINT, lifecycle_id: LIFECYCLE_ID } },
            target: { kind: "submit" as const },
        };
        act(() => { expect(slot!.claim(attempt)).toBe(true); });
        await act(async () => { await client.invalidateQueries({ queryKey: ["forecast.recommendation"] }); });

        // The dialog is closed, so the panel names the held request and offers to open the dialog again.
        fireEvent.click(await screen.findByRole("button", { name: "Buka Dialog" }));
        expect(screen.getByText("dialog: submit")).toBeTruthy();
        expect(slot!.get()).toMatchObject({ key: "key-held", payload: attempt.payload });
    });

    test("the dialog subtree stays mounted while the unit refetches (the attempt slot outlives the dialog)", async () => {
        let mounts = 0;
        let unmounts = 0;
        const Probe = () => {
            useEffect(() => {
                mounts += 1;
                return () => { unmounts += 1; };
            }, []);
            return null;
        };
        const { client } = renderPanel(RM_UNIT, () => <Probe />);
        await loaded();
        await act(async () => { await client.invalidateQueries({ queryKey: ["forecast.recommendation"] }); });
        expect(mounts).toBe(1);
        expect(unmounts).toBe(0);
    });
});

describe("responsive RM unit cards", () => {
    test("the submit action reserves a header cell above the draft message", async () => {
        unitResponse = newFlowUnit({ blockers: [blocker({ cause: "NOT_SUBMITTED", owners: ["PPIC"], action: "SUBMIT" })] });
        wrap(<RecommendationUnitPanel responsive unit={RM_UNIT} renderLegacy={() => null} />);
        const panel = within(await loaded());
        const submit = panel.getByRole("button", { name: "Ajukan" });
        const message = panel.getByRole("alert");
        expect(message.textContent).toContain("Belum diajukan PPIC");
        expect(submit.closest(".lg\\:absolute")).toBeNull();
        expect(submit.closest(".lg\\:row-start-1")).toBeTruthy();
        expect(message.closest(".col-span-full")).toBeTruthy();
    });

    test.each(["FFO", "FP_IMPORT", "FP_LOCAL", "TESTER"] as const)("shows the complete legacy %s summary and authorized sections without new commands", async (key) => {
        const unit = { ...RM_UNIT, kind: "RM_GROUP" as const, key };
        unitResponse = legacyUnit(false, { unit, label: `${key} Januari 2027` });
        wrap(<RecommendationUnitPanel responsive unit={unit} renderLegacy={() => <p>Kontrol tanda tangan</p>} />);
        const panel = within(await loaded());
        expect(panel.getByText(`${key} Januari 2027`)).toBeTruthy();
        expect(panel.getByText("Diajukan")).toBeTruthy();
        expect(panel.getByText("8 WO")).toBeTruthy();
        expect(panel.getByText("Prioritas 3")).toBeTruthy();
        expect(panel.getByText("Nonprioritas 5")).toBeTruthy();
        expect(panel.getByText("Kontrol tanda tangan")).toBeTruthy();
        for (const name of ["Pembelian per WO", "Rincian PO", "Riwayat Perubahan"]) {
            expect(panel.getByRole("button", { name }).getAttribute("aria-expanded")).toBe("false");
        }
        expect(button("Ajukan")).toBeNull();
        expect(api.apiFetch).toHaveBeenCalledTimes(1);
    });
});

describe("the legacy flow keeps the old panel (BR20, ui.md:37)", () => {
    test.each([false, true])("responsive legacy RM reads signature history on demand (finished=%s)", async (finished) => {
        unitResponse = legacyUnit(finished);
        permission.keys = new Set(["forecast:rm:read"]);
        wrap(<RecommendationUnitPanel responsive unit={RM_UNIT} renderLegacy={() => <p>Tanda tangan</p>} />);
        await screen.findByText("Tanda tangan");
        expect(api.apiFetch).toHaveBeenCalledTimes(1);
        expect(screen.getByRole("button", { name: "Rincian PO" }).getAttribute("aria-expanded")).toBe("false");
        expect(button("Pembelian per WO")).toBeNull();
        const toggle = screen.getByRole("button", { name: "Riwayat Perubahan" });
        api.apiFetch.mockResolvedValueOnce(historyPage([{ event: "SUBMITTED" }]));
        fireEvent.click(toggle);
        const history = screen.getByRole("region", { name: "Riwayat Perubahan" });
        expect(await within(history).findByText("Rina PPIC")).toBeTruthy();
        expect(within(history).getByText("Rekomendasi diajukan")).toBeTruthy();
        expect(api.apiFetch).toHaveBeenLastCalledWith("/forecast/recommendation/unit/history", {
            searchParams: { ...RM_UNIT, page: 1, take: 5 },
        });
        fireEvent.click(toggle);
        expect(screen.queryByRole("region", { name: "Riwayat Perubahan" })).toBeNull();
    });

    test("a legacy unit renders the old panel and no new action", async () => {
        permission.keys = new Set(["forecast:rm:read", "forecast:rm:submit", "forecast:rm:approve"]);
        unitResponse = legacyUnit(false);
        const { renderLegacy } = renderPanel();
        expect(await screen.findByText("panel lama, selesai=false")).toBeTruthy();
        expect(renderLegacy).toHaveBeenLastCalledWith(false);
        expect(button("Riwayat")).toBeNull();
        for (const name of ["Ajukan", "Setujui", "Tolak", "Konfirmasi Kosong", "Mulai Revisi"]) expect(button(name), name).toBeNull();
        expect(screen.queryByRole("region", { name: "Rekomendasi unit" })).toBeNull();
    });

    test("BR12, AC10: a finished legacy unit shows the label Alur lama; an unfinished legacy unit and a new-flow unit do not", async () => {
        unitResponse = legacyUnit(true);
        const finished = renderPanel();
        expect(await screen.findByText("Alur lama")).toBeTruthy();
        finished.unmount();

        unitResponse = legacyUnit(false);
        const open = renderPanel();
        await screen.findByText("panel lama, selesai=false");
        expect(screen.queryByText("Alur lama")).toBeNull();
        open.unmount();

        unitResponse = newFlowUnit();
        renderPanel();
        await loaded();
        expect(screen.queryByText("Alur lama")).toBeNull();
    });

    test("AC59: a finished legacy unit says so, names Purchase and PPIC, and tells the old panel to hide its controls", async () => {
        unitResponse = legacyUnit(true, { blockers: [blocker({ cause: "LEGACY_FINISHED", owners: ["PURCHASE", "PPIC"], action: "NO_ACTION" })] });
        const { renderLegacy } = renderPanel();
        expect(await screen.findByText("panel lama, selesai=true")).toBeTruthy();
        expect(renderLegacy).toHaveBeenLastCalledWith(true);
        expect(screen.getByRole("alert").textContent).toContain("Unit lama sudah selesai. Tidak ada aksi lagi.");
        expect(screen.getByRole("alert").textContent).toContain("Pemilik: Purchase dan PPIC");
    });
});

describe("states (ui.md → States)", () => {
    test("loading: a skeleton of the boxes, busy", () => {
        api.apiFetch.mockImplementation(() => new Promise(() => {}));
        renderPanel();
        expect(screen.getByLabelText("Memuat rekomendasi").getAttribute("aria-busy")).toBe("true");
    });

    test("error: the Alert with Coba Lagi reads the unit again", async () => {
        api.apiFetch.mockRejectedValueOnce(new Error("gagal"));
        renderPanel();
        expect(await screen.findByText("Rekomendasi tidak dapat dimuat")).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "Coba Lagi" }));
        await loaded();
        expect(api.apiFetch.mock.calls.filter(([path]) => path === "/forecast/recommendation/unit").length).toBeGreaterThanOrEqual(2);
    });
});

describe("link Total Pembelian is replaced by the tab (BR18, AC33)", () => {
    // T48, BR18: the link to /purchase/po is removed; the totals are the tab "Total Pembelian" of the panel.
    test("the link is gone for a holder of the submit key, and the tab takes its place", async () => {
        permission.keys = new Set(["forecast:rm:read", "forecast:rm:submit"]);
        renderPanel();
        await loaded();
        expect(screen.queryByRole("link", { name: "Total Pembelian" })).toBeNull();
        expect(screen.getByRole("tab", { name: "Total Pembelian" })).toBeTruthy();
    });

    test("a reader without a forecast submit or approve key sees neither the link nor the tab", async () => {
        permission.keys = new Set(["forecast:rm:read"]);
        renderPanel();
        await loaded();
        expect(screen.queryByRole("link", { name: "Total Pembelian" })).toBeNull();
        expect(screen.queryByRole("tab", { name: "Total Pembelian" })).toBeNull();
    });
});
