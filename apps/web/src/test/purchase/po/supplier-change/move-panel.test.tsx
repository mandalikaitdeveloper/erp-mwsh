/** @vitest-environment jsdom */
// draft-move-panel T15 (ui.md → Panel "Ubah Supplier"): the panel on the real outcome layer and guard, with the service below it faked (FQ03).
// AC3, AC4, AC7, AC9, AC10, AC11, AC12, AC13, AC14, AC19; BR3 to BR11. It replaces the test of the page "Ganti Supplier" (PU2 T42).
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider } from "jotai";
import { useState } from "react";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import type { PoActionBlockerDTO } from "@erp/shared/purchase/po/po-action.schema";
import type {
    ResponseSupplierChangeDTO,
    ResponseSupplierChangePreviewDTO,
    ResponseSupplierOptionsDTO,
} from "@erp/shared/purchase/po/supplier-change/supplier-change.schema";
import { currentUserAtom } from "@/features/auth/auth.store";
import type { AuthUser } from "@/features/auth/auth.schema";
import { ApiClientError, ApiOutcomeUnknownError } from "@/lib/api";
import { notificationAtom } from "@/shared/store";
import { buildItemLine, buildPurchaseOrder } from "../fixtures";

class ResizeObserverMock { observe() {} unobserve() {} disconnect() {} }
globalThis.ResizeObserver = ResizeObserverMock;
Element.prototype.scrollIntoView = vi.fn();

const heldPermissions = new Set<string>();
const detailMock = vi.fn();
const optionsMock = vi.fn();
const previewMock = vi.fn();
const changeMock = vi.fn();
const refreshMock = vi.fn();

vi.mock("@/features/purchase/po/po.service", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/features/purchase/po/po.service")>()),
    detail: (...args: unknown[]) => detailMock(...args),
}));
vi.mock("@/features/purchase/po/supplier-change/supplier-change.service", () => ({
    supplierOptions: (...args: unknown[]) => optionsMock(...args),
    previewSupplierChange: (...args: unknown[]) => previewMock(...args),
    changeSupplier: (...args: unknown[]) => changeMock(...args),
}));
vi.mock("@tanstack/react-router", () => ({ useBlocker: () => ({ status: "idle" }) }));
vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({
        has: (permission: string) => heldPermissions.has(permission),
        hasAny: (permissions: string[]) => permissions.some((permission) => heldPermissions.has(permission)),
        hasAll: (permissions: string[]) => permissions.every((permission) => heldPermissions.has(permission)),
        isSuperAdmin: false,
        perms: [...heldPermissions],
    }),
}));

import { MovePanel } from "@/features/purchase/po/supplier-change/components/move-panel";

const user: AuthUser = { id: "a", email: "a@test.local", status: "ACTIVE", role: "STAFF", permissions: [], profile: { first_name: "Mika", last_name: null, photo: null } };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const lineOf = (slug: string, name: string, sku: string, qty: number, price: number) => buildItemLine({
    slug, sku, name, type: "RM", unitId: 11, unitName: "Pcs", itemUnitId: 11, itemUnitName: "Pcs", ratio: { n: "1", d: "1" }, qty, price,
});
const BOX_S = lineOf("poi-s", "Box UK S", "BOX-S", 7000, 1000);
const BOX_L = lineOf("poi-l", "Box UK L", "BOX-L", 2000, 1500);
/** DPO-A of the README: supplier A (HELICONIA), IDR, 7,000 Box UK S and 2,000 Box UK L. */
const draft = (over: Partial<ResponsePurchaseOrderDTO> = {}): ResponsePurchaseOrderDTO => {
    const base = buildPurchaseOrder({});
    return { ...base, slug: "po-a", version: 3, po_number: null, status: "DRAFT", currency: "IDR", category: "LOCAL", supplier: { ...base.supplier, slug: "heliconia", name: "HELICONIA" }, items: [BOX_S, BOX_L], ...over };
};

const SINAR: ResponseSupplierOptionsDTO["suppliers"][number] = {
    slug: "sinar", name: "SINAR", category: "LOCAL", currency: "IDR", covered_line_count: 2, is_preferred_for: ["poi-s"], links: [],
};
const OCEAN: ResponseSupplierOptionsDTO["suppliers"][number] = {
    slug: "ocean", name: "OCEAN", category: "IMPORT", currency: "USD", covered_line_count: 2, is_preferred_for: [], links: [],
};
const options = (suppliers = [SINAR], lineCount = 2): ResponseSupplierOptionsDTO => ({ line_count: lineCount, suppliers });

/** The answer for 3,000 Box UK S to a new draft of supplier B at Rp900 (AC4). */
const preview = (over: Partial<ResponseSupplierChangePreviewDTO> = {}): ResponseSupplierChangePreviewDTO => ({
    drafts: [
        { slug: "po-a", label: "po-a", version: 3, total_before: 10_000_000, total_after: 7_000_000, category_before: "LOCAL", category_after: "LOCAL", currency_after: "IDR" },
        { slug: null, label: "Draft baru", version: null, total_before: null, total_after: 2_700_000, category_before: null, category_after: "LOCAL", currency_after: "IDR" },
    ],
    lines: [{ line_slug: "poi-s", item_name: "Box UK S", ordered_qty: 3000, unit_price_before: 1000, unit_price_after: 900, line_total_after: 2_700_000, work_order_ids: [412], priority: "PRIORITY" }],
    targets: [],
    blockers: [],
    warnings: [],
    ...over,
});
/** The answer for every full line to supplier B: the draft keeps its slug (AC11). */
const wholePreview = (over: Partial<ResponseSupplierChangePreviewDTO> = {}) => preview({
    drafts: [{ slug: "po-a", label: "DPO-001", version: 3, total_before: 10_000_000, total_after: 9_100_000, category_before: "LOCAL", category_after: "LOCAL", currency_after: "IDR" }],
    ...over,
});
const blocker = (cause: PoActionBlockerDTO["cause"], over: Partial<PoActionBlockerDTO> = {}): PoActionBlockerDTO =>
    ({ cause, owners: ["PURCHASE_STAFF"], action: "CHANGE_SUPPLIER", item_slugs: [], details: null, ...over });

const WHOLE: ResponseSupplierChangeDTO = { origin: { slug: "po-a", version: 4, line_count: 2 }, target: null, replayed: false };
const MOVED: ResponseSupplierChangeDTO = { origin: { slug: "po-a", version: 4, line_count: 2 }, target: { slug: "dpo-new", version: 1, created: true }, replayed: false };
const JOINED: ResponseSupplierChangeDTO = { ...MOVED, target: { slug: "dpo-009", version: 8, created: false } };
const lost = () => new ApiOutcomeUnknownError("network", new TypeError("offline"));
const refusal = (status: number, code: string, details?: unknown) => new ApiClientError(status, code, { success: false, code, ...(details === undefined ? {} : { details }) });

let store: ReturnType<typeof createStore>;
/** A screen with the button that opens the panel, as the list and the detail do. */
function Screen({ lines }: { lines?: string[] }) {
    const [opener, setOpener] = useState<HTMLElement | null>(null);
    return (
        <>
            <button type="button" onClick={(event) => setOpener(event.currentTarget)}>Buka panel</button>
            {opener && <MovePanel slug="po-a" lines={lines} opener={opener} onClose={() => setOpener(null)} onRefreshResult={refreshMock} />}
        </>
    );
}
const view = (lines?: string[]) => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    const result = render(<Provider store={store}><QueryClientProvider client={client}><Screen lines={lines} /></QueryClientProvider></Provider>);
    fireEvent.click(screen.getByRole("button", { name: "Buka panel" }));
    return result;
};
const panel = () => screen.queryByRole("dialog", { name: "Ubah Supplier" });
const openSuppliers = async () => fireEvent.click(await screen.findByRole("combobox", { name: "Supplier" }));
const pickSupplier = async (name = "SINAR") => {
    await openSuppliers();
    fireEvent.click(await screen.findByRole("option", { name: new RegExp(name) }));
};
const typeNote = (text: string) => fireEvent.change(screen.getByLabelText(/Catatan perubahan/), { target: { value: text } });
const typeQty = (item: string, text: string) => fireEvent.change(screen.getByLabelText(`Qty pindah ${item}`), { target: { value: text } });
const save = () => screen.getByRole("button", { name: "Simpan" }) as HTMLButtonElement;
const clickSave = async () => {
    await waitFor(() => expect(save().disabled).toBe(false));
    fireEvent.click(save());
};
const bodyOf = (call: number): Record<string, unknown> => changeMock.mock.calls[call]?.[1] as Record<string, unknown>;
const lastPreview = (): unknown => previewMock.mock.calls.at(-1)?.[1];
const headings = () => screen.getAllByRole("heading", { level: 3 }).map((heading) => heading.textContent?.replace("*", ""));

beforeEach(() => {
    store = createStore();
    store.set(currentUserAtom, user);
    heldPermissions.clear();
    for (const key of ["purchase:po:local:read", "purchase:po:local:write"]) heldPermissions.add(key);
    for (const mock of [detailMock, optionsMock, previewMock, changeMock, refreshMock]) mock.mockReset();
    detailMock.mockResolvedValue(draft());
    optionsMock.mockResolvedValue(options());
    previewMock.mockResolvedValue(preview());
});
afterEach(() => vi.clearAllMocks());

describe("panel Ubah Supplier: a quantity per line (BR4, BR5)", () => {
    test("AC4: 3,000 of 7,000 to another supplier sends one line and a new draft, closes the panel, and names the new draft", async () => {
        changeMock.mockResolvedValue(MOVED);
        view(["poi-s"]);
        expect(await screen.findByText("Draft po-a · HELICONIA · IDR")).toBeTruthy();
        typeQty("Box UK S", "3000");
        expect(screen.getByText("Sisa 4.000 Pcs")).toBeTruthy();
        await pickSupplier();
        await screen.findByText("Rp1.000 → Rp900");
        expect(screen.getAllByText("Rp2.700.000").length).toBeGreaterThan(0);
        expect(screen.getByText("Rp7.000.000")).toBeTruthy();
        expect(headings()).toEqual(["Item yang dipindah", "Supplier", "Tujuan", "Dampak", "Ringkasan", "Catatan perubahan"]);
        typeNote("Harga lebih murah");
        await clickSave();
        await waitFor(() => expect(changeMock).toHaveBeenCalledTimes(1));
        expect(changeMock.mock.calls[0]?.[0]).toBe("po-a");
        expect(bodyOf(0)).toEqual({
            expected_version: 3, supplier_slug: "sinar", lines: [{ line_slug: "poi-s", quantity: 3000 }], target: { kind: "NEW" }, note: "Harga lebih murah", idempotency_key: expect.stringMatching(UUID),
        });
        await waitFor(() => expect(panel()).toBeNull());
        expect(store.get(notificationAtom).message).toBe("1 item dipindah ke Draft dpo-new (draft baru)");
    });

    test("U5: from an item row only that line starts checked; an unchecked line has no quantity field", async () => {
        view(["poi-l"]);
        expect((await screen.findByRole("checkbox", { name: "Box UK L" })).getAttribute("data-state")).toBe("checked");
        expect(screen.getByRole("checkbox", { name: "Box UK S" }).getAttribute("data-state")).toBe("unchecked");
        expect((screen.getByLabelText("Qty pindah Box UK L") as HTMLInputElement).value).toBe("2000");
        expect(screen.queryByLabelText("Qty pindah Box UK S")).toBeNull();
        expect(screen.getByText("Dipesan 7.000 Pcs")).toBeTruthy();
    });

    test.each([["0", "Qty pindah harus lebih dari 0"], ["7500", "Maksimal 7.000"], ["", "Isi qty pindah"]])("BR4: quantity '%s' shows '%s' at the field and stops the preview", async (text, message) => {
        view(["poi-s"]);
        await pickSupplier();
        await screen.findByText("Rp1.000 → Rp900");
        const reads = previewMock.mock.calls.length;
        typeQty("Box UK S", text);
        expect(await screen.findByText(message)).toBeTruthy();
        expect(screen.queryByText("Rp1.000 → Rp900")).toBeNull();
        expect(previewMock.mock.calls.length).toBe(reads);
        typeNote("Harga lebih murah");
        fireEvent.click(save());
        await act(async () => { await Promise.resolve(); });
        expect(changeMock).not.toHaveBeenCalled();
    });

    test("no checked line shows its message and sends nothing", async () => {
        view();
        fireEvent.click(await screen.findByRole("checkbox", { name: "Semua item (2)" }));
        fireEvent.click(save());
        expect(await screen.findByText("Pilih minimal 1 item")).toBeTruthy();
        expect(changeMock).not.toHaveBeenCalled();
    });

    test("a quantity that the server refuses shows at the row of the form", async () => {
        changeMock.mockRejectedValue(refusal(400, "VALIDATION_ERROR", [{ path: ["lines", 0, "quantity"], message: "Qty Box UK L harus bulat" }]));
        view(["poi-l"]);
        await pickSupplier();
        await screen.findByText("Rp1.000 → Rp900");
        typeNote("Harga lebih murah");
        await clickSave();
        const message = await screen.findByText("Qty Box UK L harus bulat");
        expect(message.id).toBe("lines.1.quantity-error");
    });

    test("a preview that refuses the input shows its reason, without Coba Lagi", async () => {
        previewMock.mockRejectedValue(new ApiClientError(400, "Qty Box UK S harus bulat", { success: false }));
        view(["poi-s"]);
        await pickSupplier();
        expect(await screen.findByText("Qty Box UK S harus bulat")).toBeTruthy();
        expect(screen.queryByRole("button", { name: "Coba Lagi" })).toBeNull();
    });
});

describe("panel Ubah Supplier: whole draft (BR8)", () => {
    beforeEach(() => previewMock.mockResolvedValue(wholePreview()));

    test("AC11: every full line to another supplier hides Tujuan, sends no target, and names the supplier", async () => {
        changeMock.mockResolvedValue(WHOLE);
        view();
        expect((await screen.findByRole("checkbox", { name: "Semua item (2)" })).getAttribute("data-state")).toBe("checked");
        await pickSupplier();
        await screen.findByText("Rp1.000 → Rp900");
        expect(screen.getByText("Rp10.000.000")).toBeTruthy();
        expect(screen.getByText("Rp9.100.000")).toBeTruthy();
        expect(headings()).toEqual(["Item yang dipindah", "Supplier", "Dampak", "Ringkasan", "Catatan perubahan"]);
        typeNote("Harga lebih murah");
        await clickSave();
        await waitFor(() => expect(changeMock).toHaveBeenCalledTimes(1));
        expect(bodyOf(0)).toEqual({
            expected_version: 3, supplier_slug: "sinar", lines: [{ line_slug: "poi-s", quantity: 7000 }, { line_slug: "poi-l", quantity: 2000 }], note: "Harga lebih murah", idempotency_key: expect.stringMatching(UUID),
        });
        await waitFor(() => expect(panel()).toBeNull());
        expect(store.get(notificationAtom).message).toBe("Supplier Draft po-a diubah ke SINAR");
    });

    test("a smaller quantity of one line turns the change into a move and shows Tujuan", async () => {
        view();
        await pickSupplier();
        await screen.findByText("Rp1.000 → Rp900");
        expect(screen.queryByRole("radio", { name: "Draft baru" })).toBeNull();
        typeQty("Box UK S", "6999");
        expect(await screen.findByRole("radio", { name: "Draft baru" })).toBeTruthy();
        await waitFor(() => expect(lastPreview()).toMatchObject({ lines: [{ line_slug: "poi-s", quantity: 6999 }, { line_slug: "poi-l", quantity: 2000 }], target: { kind: "NEW" } }));
    });

    test("a whole IDR draft moving to a USD supplier shows the before total in IDR and the change of category and currency (FD08)", async () => {
        optionsMock.mockResolvedValue(options([OCEAN]));
        previewMock.mockResolvedValue(wholePreview({
            drafts: [{ slug: "po-a", label: "DPO-001", version: 3, total_before: 10_000_000, total_after: 2500, category_before: "LOCAL", category_after: "IMPORT", currency_after: "USD" }],
        }));
        view();
        await pickSupplier("OCEAN");
        const summary = (await screen.findByText("DPO-001")).closest("li") as HTMLElement;
        const row = (label: string) => (within(summary).getByText(label).nextElementSibling as HTMLElement).textContent;
        expect(row("Total sebelum")).toBe("Rp10.000.000");
        expect(row("Total sesudah")).toBe("$2.500,00");
        expect(row("Kategori")).toBe("LOCAL → IMPORT");
        expect(row("Currency")).toBe("IDR → USD");
    });
});

describe("panel Ubah Supplier: the supplier (BR5, BR11)", () => {
    test("AC7: the current supplier is the first option, needs no note, and is always a move", async () => {
        optionsMock.mockResolvedValue(options([], 1));
        changeMock.mockResolvedValue(MOVED);
        view(["poi-l"]);
        expect(await screen.findByText("Belum ada supplier lain yang terhubung dengan item ini. Tambahkan di master item.")).toBeTruthy();
        await openSuppliers();
        const [first] = await screen.findAllByRole("option");
        expect(first?.textContent).toBe("HELICONIA · LOCAL · IDR · Supplier saat ini");
        fireEvent.click(first!);
        await screen.findByText("Rp1.000 → Rp900");
        expect(screen.getByLabelText(/Catatan perubahan\s*\(opsional\)/)).toBeTruthy();
        await clickSave();
        await waitFor(() => expect(changeMock).toHaveBeenCalledTimes(1));
        expect(bodyOf(0)).toMatchObject({ supplier_slug: "heliconia", lines: [{ line_slug: "poi-l", quantity: 2000 }], target: { kind: "NEW" }, note: "" });
    });

    test("an option shows the name, category, currency, the support count, and the preferred item (PU2 BR3)", async () => {
        view();
        await openSuppliers();
        expect((await screen.findByRole("option", { name: /SINAR/ })).textContent).toBe("SINAR · LOCAL · IDR · Mendukung 2 dari 2 item (Preferred untuk Box UK S)");
    });

    test("the options read again for the checked lines, and the chosen supplier stays", async () => {
        view();
        await pickSupplier();
        expect(optionsMock.mock.calls.at(-1)).toEqual(["po-a", {}]);
        fireEvent.click(screen.getByRole("checkbox", { name: "Box UK S" }));
        await waitFor(() => expect(optionsMock.mock.calls.at(-1)).toEqual(["po-a", { line_slugs: "poi-l" }]));
        expect(screen.getByRole("combobox", { name: "Supplier" }).textContent).toBe("SINAR · LOCAL · IDR");
    });

    test("AC14: another supplier without a note shows the field error and sends nothing", async () => {
        view(["poi-s"]);
        await pickSupplier();
        await screen.findByText("Rp1.000 → Rp900");
        await clickSave();
        expect(await screen.findByText("Catatan wajib diisi")).toBeTruthy();
        expect(changeMock).not.toHaveBeenCalled();
    });

    test("a failed read of the options offers Coba Lagi and keeps the current supplier", async () => {
        optionsMock.mockRejectedValueOnce(refusal(500, "INTERNAL"));
        view();
        expect(await screen.findByText("Daftar supplier gagal dimuat.")).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "Coba Lagi" }));
        await waitFor(() => expect(screen.queryByText("Daftar supplier gagal dimuat.")).toBeNull());
        await openSuppliers();
        expect(await screen.findByRole("option", { name: /Supplier saat ini/ })).toBeTruthy();
    });
});

describe("panel Ubah Supplier: the destination (BR6)", () => {
    const targets = [
        { slug: "dpo-009", label: "DPO-009", version: 7, blocked_cause: null },
        { slug: "dpo-011", label: "dpo-011", version: 2, blocked_cause: "SAME_ITEM_OTHER_WO" as const },
    ];
    const openTargets = async () => {
        fireEvent.click(await screen.findByRole("radio", { name: "Draft yang ada" }));
        fireEvent.click(await screen.findByRole("combobox", { name: "Draft tujuan" }));
    };

    test("AC9: a blocked draft shows disabled with its cause", async () => {
        previewMock.mockResolvedValue(preview({ targets }));
        view(["poi-s"]);
        await pickSupplier("HELICONIA");
        await screen.findByText("Rp1.000 → Rp900");
        await openTargets();
        expect((await screen.findByRole("option", { name: "DPO-009" })).getAttribute("aria-disabled")).not.toBe("true");
        const blocked = screen.getByRole("option", { name: /Draft dpo-011/ });
        expect(blocked.getAttribute("aria-disabled")).toBe("true");
        expect(blocked.textContent).toContain("RM sama dari WO berbeda");
    });

    test("AC8: a chosen draft sends EXISTING with the version of the preview, and the toast names it", async () => {
        previewMock.mockResolvedValue(preview({ targets }));
        changeMock.mockResolvedValue(JOINED);
        view(["poi-s"]);
        await pickSupplier();
        await screen.findByText("Rp1.000 → Rp900");
        await openTargets();
        // No draft yet: the action waits with its reason.
        expect(save().disabled).toBe(true);
        expect(screen.getByText("Pilih draft tujuan")).toBeTruthy();
        fireEvent.click(await screen.findByRole("option", { name: "DPO-009" }));
        await waitFor(() => expect(lastPreview()).toMatchObject({ target: { kind: "EXISTING", slug: "dpo-009", expected_version: 7 } }));
        typeNote("Pindah ke draft SINAR");
        await clickSave();
        await waitFor(() => expect(changeMock).toHaveBeenCalledTimes(1));
        expect(bodyOf(0)).toMatchObject({ target: { kind: "EXISTING", slug: "dpo-009", expected_version: 7 } });
        await waitFor(() => expect(store.get(notificationAtom).message).toBe("1 item dipindah ke DPO-009"));
    });

    test("without a draft of the supplier the second choice is disabled with its text", async () => {
        view(["poi-s"]);
        await pickSupplier();
        expect(await screen.findByText("Belum ada draft lain dari supplier ini")).toBeTruthy();
        expect((screen.getByRole("radio", { name: "Draft yang ada" }) as HTMLButtonElement).disabled).toBe(true);
        expect(screen.getByText("Qty yang dipilih pindah ke draft PO lain. Sisanya tetap di PO ini.")).toBeTruthy();
    });

    test("another set of lines or another supplier sets the destination back to Draft baru", async () => {
        previewMock.mockResolvedValue(preview({ targets }));
        view(["poi-s"]);
        await pickSupplier();
        await screen.findByText("Rp1.000 → Rp900");
        await openTargets();
        fireEvent.click(await screen.findByRole("option", { name: "DPO-009" }));
        expect(screen.getByRole("radio", { name: "Draft yang ada" }).getAttribute("data-state")).toBe("checked");
        await pickSupplier("HELICONIA");
        expect(screen.getByRole("radio", { name: "Draft baru" }).getAttribute("data-state")).toBe("checked");
        await waitFor(() => expect(lastPreview()).toMatchObject({ supplier_slug: "heliconia", target: { kind: "NEW" } }));
    });
});

describe("panel Ubah Supplier: blockers and warnings", () => {
    test("AC10: nothing left in the origin disables Simpan with its cause (BR7)", async () => {
        previewMock.mockResolvedValue(preview({ blockers: [blocker("NOTHING_LEFT_IN_ORIGIN", { action: "KEEP_QUANTITY_IN_ORIGIN" })] }));
        view();
        await pickSupplier("HELICONIA");
        expect(await screen.findByText("Tidak ada qty yang tersisa di draft asal")).toBeTruthy();
        expect(lastPreview()).toMatchObject({ supplier_slug: "heliconia", lines: [{ quantity: 7000 }, { quantity: 2000 }], target: { kind: "NEW" } });
        expect(save().disabled).toBe(true);
        expect(screen.getByText("Ada 1 penyebab yang harus diselesaikan")).toBeTruthy();
    });

    test("AC12, AC13: the MOQ warning shows the quantities and never disables Simpan; without a warning no strip shows", async () => {
        const details = { item_name: "Box UK S", quantity: 3000, min_quantity: 5000, unit: "Pcs" };
        previewMock.mockResolvedValue(preview({ warnings: [blocker("BELOW_MIN_ORDER_QUANTITY", { action: "CHECK_MIN_ORDER_QUANTITY", item_slugs: ["poi-s"], details })] }));
        const { unmount } = view(["poi-s"]);
        await pickSupplier();
        expect(await screen.findByText("Qty di bawah MOQ supplier: Box UK S")).toBeTruthy();
        expect(screen.getByText("Qty 3.000 Pcs, MOQ 5.000 Pcs")).toBeTruthy();
        expect(save().disabled).toBe(false);
        unmount();

        previewMock.mockResolvedValue(preview());
        view(["poi-s"]);
        await pickSupplier();
        await screen.findByText("Rp1.000 → Rp900");
        expect(screen.queryByTestId("draft-action-warning-strip")).toBeNull();
    });

    test("PU2 AC2: a supplier without a link shows its cause and disables Simpan", async () => {
        previewMock.mockResolvedValue(preview({ blockers: [blocker("SUPPLIER_NOT_LINKED", { item_slugs: ["poi-s"] })] }));
        view();
        await pickSupplier();
        expect((await screen.findAllByText("Supplier tidak mendukung RM")).length).toBeGreaterThan(0);
        expect(save().disabled).toBe(true);
    });

    test("a row with the details keys (item_name, link_currency, draft_currency) shows them and keeps Simpan disabled", async () => {
        const details = { item_name: "Box UK L", link_currency: "USD", draft_currency: "IDR" };
        previewMock.mockResolvedValue(preview({ blockers: [blocker("CURRENCY_ADJUSTMENT_NEEDED", { item_slugs: ["poi-l"], details })] }));
        view();
        await pickSupplier();
        expect(await screen.findByText("Currency membutuhkan penyesuaian: Box UK L")).toBeTruthy();
        expect(screen.getByText("Currency link USD, currency draft IDR")).toBeTruthy();
        expect(save().disabled).toBe(true);
    });

    test("a 422 PO_ACTION_BLOCKED after the send shows the blocker strip and keeps the inputs", async () => {
        changeMock.mockRejectedValue(refusal(422, "PO_ACTION_BLOCKED", { blockers: [blocker("SUPPLIER_INACTIVE")] }));
        view();
        await pickSupplier();
        await screen.findByText("Rp1.000 → Rp900");
        typeNote("Harga lebih murah");
        await clickSave();
        expect(await screen.findByText("Supplier tidak aktif")).toBeTruthy();
        expect(save().disabled).toBe(true);
        expect((screen.getByLabelText(/Catatan perubahan/) as HTMLTextAreaElement).value).toBe("Harga lebih murah");
        expect(panel()).not.toBeNull();
    });
});

describe("panel Ubah Supplier: refusals and states", () => {
    test("a server 400 on the note shows at the field and keeps the inputs", async () => {
        changeMock.mockRejectedValue(refusal(400, "VALIDATION_ERROR", [{ path: ["note"], message: "Catatan tidak valid" }]));
        view();
        await pickSupplier();
        await screen.findByText("Rp1.000 → Rp900");
        typeNote("Harga lebih murah");
        await clickSave();
        expect(await screen.findByText("Catatan tidak valid")).toBeTruthy();
        expect((screen.getByLabelText(/Catatan perubahan/) as HTMLTextAreaElement).value).toBe("Harga lebih murah");
    });

    test("PU2 BR6: a 403 names the category of the chosen supplier", async () => {
        optionsMock.mockResolvedValue(options([OCEAN]));
        changeMock.mockRejectedValue(refusal(403, "FORBIDDEN"));
        view(["poi-s"]);
        await pickSupplier("OCEAN");
        await screen.findByText("Rp1.000 → Rp900");
        typeNote("Supplier import");
        await clickSave();
        expect(await screen.findByText("Anda tidak memiliki akses ke kategori IMPORT")).toBeTruthy();
    });

    test("a stale version offers Muat Ulang; the new quantity of a full line follows, and the other input stays", async () => {
        changeMock.mockRejectedValue(refusal(409, "STALE_PURCHASE_ORDER_VERSION"));
        view(["poi-s"]);
        await pickSupplier();
        await screen.findByText("Rp1.000 → Rp900");
        typeNote("Harga lebih murah");
        await clickSave();
        const stale = await screen.findByText("Draft sudah diubah orang lain. Muat ulang untuk melihat versi terbaru.");
        // DS-M01, L553: beside "Simpan", also when the form is scrolled.
        expect(stale.closest("[data-slot=dialog-footer]")).not.toBeNull();
        detailMock.mockResolvedValue(draft({ version: 4, items: [{ ...BOX_S, ordered_qty: 6500 }, BOX_L] }));
        fireEvent.click(screen.getByRole("button", { name: "Muat Ulang" }));
        await waitFor(() => expect((screen.getByLabelText("Qty pindah Box UK S") as HTMLInputElement).value).toBe("6500"));
        expect((screen.getByLabelText(/Catatan perubahan/) as HTMLTextAreaElement).value).toBe("Harga lebih murah");
        await waitFor(() => expect(lastPreview()).toMatchObject({ expected_version: 4, lines: [{ line_slug: "poi-s", quantity: 6500 }] }));
    });

    test("PU2 AC8: a PO in approval shows the not-DRAFT alert and no form", async () => {
        detailMock.mockResolvedValue(draft({ status: "PENDING_APPROVAL" }));
        view();
        expect(await screen.findByText("Hanya draft yang dapat diubah")).toBeTruthy();
        expect(screen.queryByRole("button", { name: "Simpan" })).toBeNull();
    });

    test("without the write key the panel shows the access text and reads no supplier", async () => {
        heldPermissions.delete("purchase:po:local:write");
        view();
        expect(await screen.findByText("Anda tidak memiliki akses untuk mengubah draft ini")).toBeTruthy();
        expect(optionsMock).not.toHaveBeenCalled();
    });

    test("a failed read of the draft offers Coba Lagi", async () => {
        detailMock.mockRejectedValueOnce(refusal(500, "INTERNAL"));
        view();
        expect(await screen.findByText("Draft gagal dimuat.")).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "Coba Lagi" }));
        expect(await screen.findByRole("checkbox", { name: "Semua item (2)" })).toBeTruthy();
    });

    test("a confirmed save whose refresh fails keeps its toast and reports the stale screen to the opener", async () => {
        changeMock.mockResolvedValue(MOVED);
        view(["poi-s"]);
        await pickSupplier();
        await screen.findByText("Rp1.000 → Rp900");
        typeNote("Harga lebih murah");
        detailMock.mockRejectedValue(refusal(500, "INTERNAL"));
        await clickSave();
        await waitFor(() => expect(refreshMock).toHaveBeenCalledWith(false));
        expect(panel()).toBeNull();
        expect(store.get(notificationAtom).message).toBe("1 item dipindah ke Draft dpo-new (draft baru)");
    });
});

describe("panel Ubah Supplier: a lost answer (DS-M07, FS12)", () => {
    const loseAnswer = async () => {
        changeMock.mockRejectedValueOnce(lost());
        view(["poi-s"]);
        await pickSupplier();
        await screen.findByText("Rp1.000 → Rp900");
        typeNote("Harga lebih murah");
        await clickSave();
        await screen.findByText("Status Ubah Supplier belum pasti");
    };

    test("the strip shows, and Kirim Ulang sends the same key and body", async () => {
        await loseAnswer();
        changeMock.mockResolvedValueOnce({ ...MOVED, replayed: true });
        expect(save().disabled).toBe(true);
        const again = await screen.findByRole("button", { name: "Kirim Ulang" });
        expect(again.closest("[data-slot=dialog-footer]")).toBe(save().closest("[data-slot=dialog-footer]"));
        fireEvent.click(again);
        await waitFor(() => expect(changeMock).toHaveBeenCalledTimes(2));
        expect(bodyOf(1)).toEqual(bodyOf(0));
        await waitFor(() => expect(panel()).toBeNull());
        expect(store.get(notificationAtom).message).toBe("1 item dipindah ke Draft dpo-new (draft baru)");
    });

    test("Batal and Esc ask before the key is dropped", async () => {
        await loseAnswer();
        fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
        const asked = await screen.findByRole("dialog", { name: "Tutup tanpa memastikan status?" });
        fireEvent.click(within(asked).getByRole("button", { name: "Batal" }));
        await waitFor(() => expect(screen.queryByRole("dialog", { name: "Tutup tanpa memastikan status?" })).toBeNull());
        expect(panel()).not.toBeNull();
        fireEvent.click(screen.getByRole("button", { name: "Batal" }));
        fireEvent.click(within(await screen.findByRole("dialog", { name: "Tutup tanpa memastikan status?" })).getByRole("button", { name: "Tutup" }));
        await waitFor(() => expect(panel()).toBeNull());
    });
});

describe("panel Ubah Supplier: leaving (DS-O05)", () => {
    test("the form opens in a centered dialog, not in a side panel (BR3, user 2027-01-01)", async () => {
        view();
        await screen.findByRole("button", { name: "Batal" });
        expect(panel()?.getAttribute("data-slot")).toBe("dialog-content");
        expect(document.querySelector("[data-slot=sheet-content]")).toBeNull();
    });

    test("an unchanged panel closes at once and the focus goes back to its opener", async () => {
        view();
        const batal = await screen.findByRole("button", { name: "Batal" });
        fireEvent.click(batal);
        await waitFor(() => expect(panel()).toBeNull());
        await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: "Buka panel" })));
    });

    test("AC19: a changed quantity asks Buang perubahan? first, from Batal and from the X", async () => {
        view(["poi-s"]);
        await screen.findByRole("checkbox", { name: "Box UK S" });
        typeQty("Box UK S", "3000");
        fireEvent.click(screen.getByRole("button", { name: "Tutup" }));
        const asked = await screen.findByRole("dialog", { name: "Buang perubahan?" });
        fireEvent.click(within(asked).getByRole("button", { name: "Batal" }));
        await waitFor(() => expect(screen.queryByRole("dialog", { name: "Buang perubahan?" })).toBeNull());
        expect((screen.getByLabelText("Qty pindah Box UK S") as HTMLInputElement).value).toBe("3000");
        fireEvent.click(screen.getByRole("button", { name: "Batal" }));
        fireEvent.click(within(await screen.findByRole("dialog", { name: "Buang perubahan?" })).getByRole("button", { name: "Buang" }));
        await waitFor(() => expect(panel()).toBeNull());
        expect(changeMock).not.toHaveBeenCalled();
    });

    test("while a save runs the panel stays open", async () => {
        changeMock.mockReturnValue(new Promise(() => undefined));
        view(["poi-s"]);
        await pickSupplier();
        await screen.findByText("Rp1.000 → Rp900");
        typeNote("Harga lebih murah");
        await clickSave();
        expect(((await screen.findByRole("button", { name: "Menyimpan..." })) as HTMLButtonElement).disabled).toBe(true);
        fireEvent.click(screen.getByRole("button", { name: "Tutup" }));
        expect(screen.queryByRole("dialog", { name: "Buang perubahan?" })).toBeNull();
        expect(panel()).not.toBeNull();
    });
});
