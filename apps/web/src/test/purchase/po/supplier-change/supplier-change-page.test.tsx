/** @vitest-environment jsdom */
// PU2 T42 (ui.md → Ganti Supplier): the page body on the real outcome layer, with the service below it faked (FQ03).
// AC1, AC2, AC3, AC5, AC7, AC8, AC9, AC30, AC38; BR1, BR2, BR3, BR5, BR6, BR20, BR21.
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";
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

const navigateMock = vi.fn();
const heldPermissions = new Set<string>();
const detailMock = vi.fn();
const optionsMock = vi.fn();
const previewMock = vi.fn();
const changeMock = vi.fn();

vi.mock("@/features/purchase/po/po.service", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/features/purchase/po/po.service")>()),
    detail: (...args: unknown[]) => detailMock(...args),
}));
vi.mock("@/features/purchase/po/supplier-change/supplier-change.service", () => ({
    supplierOptions: (...args: unknown[]) => optionsMock(...args),
    previewSupplierChange: (...args: unknown[]) => previewMock(...args),
    changeSupplier: (...args: unknown[]) => changeMock(...args),
}));
vi.mock("@tanstack/react-router", () => ({
    Link: ({ children, to }: { children: ReactNode; to?: string }) => <a href={to} data-to={to}>{children}</a>,
    useNavigate: () => navigateMock,
}));
vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({
        has: (permission: string) => heldPermissions.has(permission),
        hasAny: (permissions: string[]) => permissions.some((permission) => heldPermissions.has(permission)),
        hasAll: (permissions: string[]) => permissions.every((permission) => heldPermissions.has(permission)),
        isSuperAdmin: false,
        perms: [...heldPermissions],
    }),
}));

import { SupplierChangePage } from "@/features/purchase/po/supplier-change/components/supplier-change-page";

const user: AuthUser = { id: "a", email: "a@test.local", status: "ACTIVE", role: "STAFF", permissions: [], profile: { first_name: "Mika", last_name: null, photo: null } };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const lineOf = (slug: string, name: string, sku: string, price: number) => buildItemLine({
    slug, sku, name, type: "RM", unitId: 11, unitName: "pcs", itemUnitId: 11, itemUnitName: "pcs", ratio: { n: "1", d: "1" }, qty: 10000, price,
});
const draft = (over: Partial<ResponsePurchaseOrderDTO> = {}): ResponsePurchaseOrderDTO => ({
    ...buildPurchaseOrder({}),
    slug: "po-a",
    version: 3,
    po_number: null,
    items: [lineOf("poi-botol", "Botol 30 ml", "BTL-30", 1500), lineOf("poi-tutup", "Tutup Botol", "TTP-30", 300), lineOf("poi-label", "Label", "LBL-30", 200)],
    ...over,
});

const SINAR: ResponseSupplierOptionsDTO["suppliers"][number] = {
    slug: "sinar", name: "SINAR", category: "LOCAL", currency: "IDR", covered_line_count: 2, is_preferred_for: ["poi-botol"], links: [],
};
const OCEAN: ResponseSupplierOptionsDTO["suppliers"][number] = {
    slug: "ocean", name: "OCEAN", category: "IMPORT", currency: "USD", covered_line_count: 3, is_preferred_for: [], links: [],
};
const options = (suppliers = [SINAR], lineCount = 2): ResponseSupplierOptionsDTO => ({ line_count: lineCount, suppliers });

const preview = (over: Partial<ResponseSupplierChangePreviewDTO> = {}): ResponseSupplierChangePreviewDTO => ({
    drafts: [{ slug: "po-a", label: "DPO-001", version: 3, total_before: 35000000, total_after: 33500000, category_before: "LOCAL", category_after: "LOCAL", currency_after: "IDR" }],
    lines: [{ line_slug: "poi-botol", item_name: "Botol 30 ml", ordered_qty: 10000, unit_price_before: 1500, unit_price_after: 1400, line_total_after: 14000000, work_order_ids: [412], priority: "PRIORITY" }],
    targets: [],
    blockers: [],
    warnings: [],
    ...over,
});
const blocker = (cause: PoActionBlockerDTO["cause"], over: Partial<PoActionBlockerDTO> = {}): PoActionBlockerDTO =>
    ({ cause, owners: ["PURCHASE_STAFF"], action: "CHANGE_SUPPLIER", item_slugs: [], details: null, ...over });

const WHOLE: ResponseSupplierChangeDTO = { origin: { slug: "po-a", version: 4, line_count: 3 }, target: null, replayed: false };
const MOVED: ResponseSupplierChangeDTO = { origin: { slug: "po-a", version: 4, line_count: 2 }, target: { slug: "dpo-009", version: 8, created: false }, replayed: false };
const lost = () => new ApiOutcomeUnknownError("network", new TypeError("offline"));
const refusal = (status: number, code: string, details?: unknown) => new ApiClientError(status, code, { success: false, code, ...(details === undefined ? {} : { details }) });

let store: ReturnType<typeof createStore>;
const view = (lines?: string[]) => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    return render(
        <Provider store={store}><QueryClientProvider client={client}><SupplierChangePage slug="po-a" lines={lines} /></QueryClientProvider></Provider>,
    );
};
const pickSupplier = async (name = "SINAR") => {
    fireEvent.click(await screen.findByRole("combobox", { name: /Supplier baru/ }));
    fireEvent.click(await screen.findByRole("option", { name: new RegExp(name) }));
};
const typeNote = (text: string) => fireEvent.change(screen.getByLabelText(/Catatan perubahan/), { target: { value: text } });
const primary = () => screen.getByRole("button", { name: "Ganti Supplier" }) as HTMLButtonElement;
const keyOf = (call: number): unknown => (changeMock.mock.calls[call]?.[1] as { idempotency_key?: string } | undefined)?.idempotency_key;

beforeEach(() => {
    store = createStore();
    store.set(currentUserAtom, user);
    heldPermissions.clear();
    for (const key of ["purchase:po:local:read", "purchase:po:local:write"]) heldPermissions.add(key);
    for (const mock of [navigateMock, detailMock, optionsMock, previewMock, changeMock]) mock.mockReset();
    detailMock.mockResolvedValue(draft());
    optionsMock.mockResolvedValue(options());
    previewMock.mockResolvedValue(preview());
});
afterEach(() => vi.clearAllMocks());

describe("Ganti Supplier page: whole draft", () => {
    test("the sections follow ui.md and the whole draft sends line_slugs null (AC1)", async () => {
        view();
        expect(await screen.findByRole("checkbox", { name: "Semua baris (3)" })).toBeTruthy();
        expect((screen.getByRole("checkbox", { name: "Semua baris (3)" }) as HTMLElement).getAttribute("data-state")).toBe("checked");
        await pickSupplier();
        await screen.findByText("Rp1.500 → Rp1.400");
        expect(screen.getByText("Rp14.000.000")).toBeTruthy();
        expect(screen.getByText("Rp35.000.000")).toBeTruthy();
        expect(screen.getByText("Rp33.500.000")).toBeTruthy();
        expect(screen.queryByRole("heading", { name: /Tujuan/ })).toBeNull();
        expect(screen.getAllByRole("heading", { level: 2 }).map((heading) => heading.textContent?.replace("*", ""))).toEqual([
            "Baris yang dipindah", "Supplier baru", "Dampak", "Ringkasan", "Catatan perubahan",
        ]);

        changeMock.mockResolvedValue(WHOLE);
        typeNote("Harga lebih murah");
        fireEvent.click(primary());
        await waitFor(() => expect(changeMock).toHaveBeenCalledTimes(1));
        expect(changeMock.mock.calls[0]?.[0]).toBe("po-a");
        expect(changeMock.mock.calls[0]?.[1]).toEqual({
            expected_version: 3, supplier_slug: "sinar", line_slugs: null, note: "Harga lebih murah", idempotency_key: expect.stringMatching(UUID),
        });
        await waitFor(() => expect(navigateMock).toHaveBeenCalledWith({ to: "/purchase/po/$slug", params: { slug: "po-a" } }));
        expect(store.get(notificationAtom).message).toBe("Supplier diganti");
    });

    test("a whole IDR draft moving to a USD supplier shows the before total in IDR and the change of category and currency (fe-supplier CODE r1, FD08)", async () => {
        optionsMock.mockResolvedValue(options([OCEAN], 3));
        previewMock.mockResolvedValue(preview({
            drafts: [{ slug: "po-a", label: "DPO-001", version: 3, total_before: 35000000, total_after: 2500, category_before: "LOCAL", category_after: "IMPORT", currency_after: "USD" }],
        }));
        view();
        await pickSupplier("OCEAN");
        const summary = (await screen.findByText("DPO-001")).closest("li") as HTMLElement;
        const row = (label: string) => (within(summary).getByText(label).nextElementSibling as HTMLElement).textContent;
        expect(row("Total sebelum")).toBe("Rp35.000.000");
        expect(row("Total sesudah")).toBe("$2.500,00");
        expect(row("Kategori")).toBe("LOCAL → IMPORT");
        expect(row("Currency")).toBe("IDR → USD");
    });

    test("an option shows the name, category, currency, the support count, and the preferred RM (BR3)", async () => {
        view();
        await pickSupplierOpenOnly();
        const option = await screen.findByRole("option", { name: /SINAR/ });
        for (const text of ["SINAR", "LOCAL", "IDR", "Mendukung 2 dari 2 RM", "Preferred untuk Botol 30 ml"]) {
            expect(option.textContent).toContain(text);
        }
    });

    test("only a part of the lines says that they move to another draft (BR2)", async () => {
        const text = "Item yang dipilih akan pindah ke draft PO lain. Item lainnya tetap di PO ini.";
        const { unmount } = view(["poi-botol"]);
        expect(await screen.findByText(text)).toBeTruthy();
        unmount();
        view();
        await screen.findByRole("checkbox", { name: "Semua baris (3)" });
        expect(screen.queryByText(text)).toBeNull();
    });

    test("no linked supplier shows the empty state of ui.md", async () => {
        optionsMock.mockResolvedValue(options([], 3));
        view();
        expect(await screen.findByText("Belum ada supplier lain yang terhubung dengan RM ini. Tambahkan di master item.")).toBeTruthy();
    });

    test("an empty note shows the field error and sends nothing (AC30)", async () => {
        view();
        await pickSupplier();
        await screen.findByText("Rp1.500 → Rp1.400");
        fireEvent.click(primary());
        expect(await screen.findByText("Catatan wajib diisi")).toBeTruthy();
        expect(changeMock).not.toHaveBeenCalled();
    });

    test("a server 400 on the note shows at the field and keeps the inputs", async () => {
        changeMock.mockRejectedValue(refusal(400, "VALIDATION_ERROR", [{ path: ["note"], message: "Catatan tidak valid" }]));
        view();
        await pickSupplier();
        await screen.findByText("Rp1.500 → Rp1.400");
        typeNote("Harga lebih murah");
        fireEvent.click(primary());
        expect(await screen.findByText("Catatan tidak valid")).toBeTruthy();
        expect((screen.getByLabelText(/Catatan perubahan/) as HTMLTextAreaElement).value).toBe("Harga lebih murah");
    });
});

describe("Ganti Supplier page: a part of the lines", () => {
    const targets = [
        { slug: "dpo-009", label: "DPO-009", version: 7, blocked_cause: null },
        { slug: "dpo-011", label: "DPO-011", version: 2, blocked_cause: "SAME_ITEM_OTHER_MONTH_WO" as const },
    ];

    test("Tujuan lists the new draft and the mergeable draft; a blocked draft is disabled with its cause (AC5, AC38)", async () => {
        previewMock.mockResolvedValue(preview({ targets }));
        view(["poi-label"]);
        await pickSupplier();
        expect(await screen.findByRole("radio", { name: "Gabungkan ke DPO-009" })).toBeTruthy();
        expect(screen.getByRole("radio", { name: "Buat Draft PO baru" })).toBeTruthy();
        const blocked = screen.getByRole("radio", { name: /DPO-011/ }) as HTMLButtonElement;
        expect(blocked.disabled).toBe(true);
        expect(screen.getByText("RM sama dari WO bulan berbeda")).toBeTruthy();
        expect(screen.getAllByRole("heading", { level: 2 }).map((heading) => heading.textContent?.replace("*", ""))).toEqual([
            "Baris yang dipindah", "Supplier baru", "Tujuan", "Dampak", "Ringkasan", "Catatan perubahan",
        ]);
    });

    test("merging into a draft sends EXISTING with its version, and success opens that draft (AC5)", async () => {
        previewMock.mockResolvedValue(preview({ targets }));
        changeMock.mockResolvedValue(MOVED);
        view(["poi-label"]);
        await pickSupplier();
        fireEvent.click(await screen.findByRole("radio", { name: "Gabungkan ke DPO-009" }));
        typeNote("Pindah ke draft SINAR");
        await screen.findByText("Rp1.500 → Rp1.400");
        fireEvent.click(primary());
        await waitFor(() => expect(changeMock).toHaveBeenCalledTimes(1));
        expect(changeMock.mock.calls[0]?.[1]).toMatchObject({
            line_slugs: ["poi-label"], target: { kind: "EXISTING", slug: "dpo-009", expected_version: 7 },
        });
        await waitFor(() => expect(navigateMock).toHaveBeenCalledWith({ to: "/purchase/po/$slug", params: { slug: "dpo-009" } }));
        expect(store.get(notificationAtom).message).toBe("1 baris dipindah ke DPO-009");
    });

    test("the default target is a new draft", async () => {
        previewMock.mockResolvedValue(preview({ targets }));
        changeMock.mockResolvedValue({ ...MOVED, target: { slug: "dpo-new", version: 1, created: true } });
        view(["poi-label"]);
        await pickSupplier();
        typeNote("Pisah ke SINAR");
        await screen.findByRole("radio", { name: "Buat Draft PO baru" });
        await screen.findByText("Rp1.500 → Rp1.400");
        fireEvent.click(primary());
        await waitFor(() => expect(changeMock).toHaveBeenCalledTimes(1));
        expect(changeMock.mock.calls[0]?.[1]).toMatchObject({ line_slugs: ["poi-label"], target: { kind: "NEW" } });
    });
});

describe("Ganti Supplier page: blockers and warnings (BR5, BR20)", () => {
    test("a blocker shows its cause and disables the action (AC2)", async () => {
        previewMock.mockResolvedValue(preview({ blockers: [blocker("SUPPLIER_NOT_LINKED", { item_slugs: ["poi-botol"] })] }));
        view();
        await pickSupplier();
        expect((await screen.findAllByText("Supplier tidak mendukung RM")).length).toBeGreaterThan(0);
        expect(primary().disabled).toBe(true);
    });

    test("a row with the ARC details keys (item_name, link_currency, draft_currency) shows its cause and keeps the action disabled", async () => {
        const details = { item_name: "Label", link_currency: "USD", draft_currency: "IDR" };
        previewMock.mockResolvedValue(preview({ blockers: [blocker("CURRENCY_ADJUSTMENT_NEEDED", { item_slugs: ["poi-label"], details })] }));
        view();
        await pickSupplier();
        expect((await screen.findAllByText("Currency membutuhkan penyesuaian: Label")).length).toBeGreaterThan(0);
        expect(screen.getByText("Currency link USD, currency draft IDR")).toBeTruthy();
        expect(primary().disabled).toBe(true);
    });

    test("an inactive supplier blocker disables the action (AC7)", async () => {
        previewMock.mockResolvedValue(preview({ blockers: [blocker("SUPPLIER_INACTIVE")] }));
        view();
        await pickSupplier();
        expect((await screen.findAllByText("Supplier tidak aktif")).length).toBeGreaterThan(0);
        expect(primary().disabled).toBe(true);
    });

    test("a warning shows its strip and keeps the action enabled (AC3)", async () => {
        previewMock.mockResolvedValue(preview({ warnings: [blocker("CURRENCY_ADJUSTMENT_NEEDED", { action: "FILL_PRICE" })] }));
        view();
        await pickSupplier();
        expect(await screen.findByText("Currency membutuhkan penyesuaian")).toBeTruthy();
        await waitFor(() => expect(primary().disabled).toBe(false));
    });

    test("a 422 PO_ACTION_BLOCKED after the send shows the blocker strip and keeps the inputs", async () => {
        changeMock.mockRejectedValue(refusal(422, "PO_ACTION_BLOCKED", { blockers: [blocker("SUPPLIER_INACTIVE")] }));
        view();
        await pickSupplier();
        await screen.findByText("Rp1.500 → Rp1.400");
        typeNote("Harga lebih murah");
        fireEvent.click(primary());
        expect((await screen.findAllByText("Supplier tidak aktif")).length).toBeGreaterThan(0);
        expect(primary().disabled).toBe(true);
        expect((screen.getByLabelText(/Catatan perubahan/) as HTMLTextAreaElement).value).toBe("Harga lebih murah");
    });

    test("a draft in approval shows the not-DRAFT alert and no form (AC8)", async () => {
        detailMock.mockResolvedValue(draft({ status: "PENDING_APPROVAL" }));
        view();
        expect(await screen.findByText("Hanya draft yang dapat diubah")).toBeTruthy();
        expect(screen.queryByRole("checkbox", { name: "Semua baris (3)" })).toBeNull();
    });
});

describe("Ganti Supplier page: category and refusals (BR6)", () => {
    const toImport = () => {
        optionsMock.mockResolvedValue(options([OCEAN], 3));
        previewMock.mockResolvedValue(preview({
            drafts: [{ slug: "po-a", label: "DPO-001", version: 3, total_before: 35000000, total_after: 3000, category_before: "LOCAL", category_after: "IMPORT", currency_after: "USD" }],
        }));
    };

    test("the summary shows the category change (AC9)", async () => {
        toImport();
        view();
        await pickSupplier("OCEAN");
        expect(await screen.findByText("LOCAL → IMPORT")).toBeTruthy();
    });

    test("a 403 shows the category of the new supplier at the page (AC9)", async () => {
        toImport();
        changeMock.mockRejectedValue(refusal(403, "FORBIDDEN"));
        view();
        await pickSupplier("OCEAN");
        await screen.findByText("LOCAL → IMPORT");
        typeNote("Supplier import");
        fireEvent.click(primary());
        expect(await screen.findByText("Anda tidak memiliki akses ke kategori IMPORT")).toBeTruthy();
    });

    test("a stale version shows the alert with Muat Ulang", async () => {
        changeMock.mockRejectedValue(refusal(409, "STALE_PURCHASE_ORDER_VERSION"));
        view();
        await pickSupplier();
        await screen.findByText("Rp1.500 → Rp1.400");
        typeNote("Harga lebih murah");
        fireEvent.click(primary());
        expect(await screen.findByText("Draft sudah diubah orang lain. Muat ulang untuk melihat versi terbaru.")).toBeTruthy();
        const reads = detailMock.mock.calls.length;
        fireEvent.click(screen.getByRole("button", { name: "Muat Ulang" }));
        await waitFor(() => expect(detailMock.mock.calls.length).toBeGreaterThan(reads));
    });
});

describe("Ganti Supplier page: a lost answer (DS-M07)", () => {
    test("the strip shows, and Kirim Ulang sends the same key and body", async () => {
        changeMock.mockRejectedValueOnce(lost()).mockResolvedValueOnce({ ...WHOLE, replayed: true });
        view();
        await pickSupplier();
        await screen.findByText("Rp1.500 → Rp1.400");
        typeNote("Harga lebih murah");
        fireEvent.click(primary());
        expect(await screen.findByText("Status Ganti Supplier belum pasti")).toBeTruthy();
        expect(primary().disabled).toBe(true);
        fireEvent.click(await screen.findByRole("button", { name: "Kirim Ulang" }));
        await waitFor(() => expect(changeMock).toHaveBeenCalledTimes(2));
        expect(keyOf(1)).toBe(keyOf(0));
        expect(changeMock.mock.calls[1]?.[1]).toEqual(changeMock.mock.calls[0]?.[1]);
        await waitFor(() => expect(navigateMock).toHaveBeenCalledWith({ to: "/purchase/po/$slug", params: { slug: "po-a" } }));
        expect(store.get(notificationAtom).message).toBe("Supplier diganti");
    });
});

describe("Ganti Supplier page: leaving", () => {
    test("Batal with no change goes back at once", async () => {
        view();
        fireEvent.click(await screen.findByRole("button", { name: "Batal" }));
        expect(navigateMock).toHaveBeenCalledWith({ to: "/purchase/po/$slug", params: { slug: "po-a" } });
    });

    test("Batal after an input asks Buang perubahan? first", async () => {
        view();
        await screen.findByRole("checkbox", { name: "Semua baris (3)" });
        typeNote("Harga lebih murah");
        fireEvent.click(screen.getByRole("button", { name: "Batal" }));
        const dialog = await screen.findByRole("dialog");
        expect(within(dialog).getByText("Buang perubahan?")).toBeTruthy();
        expect(navigateMock).not.toHaveBeenCalled();
        fireEvent.click(within(dialog).getByRole("button", { name: "Buang" }));
        await waitFor(() => expect(navigateMock).toHaveBeenCalledTimes(1));
    });

    test("Batal while the answer is lost asks before it drops the key (FS12)", async () => {
        changeMock.mockRejectedValueOnce(lost());
        view();
        await pickSupplier();
        await screen.findByText("Rp1.500 → Rp1.400");
        typeNote("Harga lebih murah");
        fireEvent.click(primary());
        await screen.findByText("Status Ganti Supplier belum pasti");
        fireEvent.click(screen.getByRole("button", { name: "Batal" }));
        const dialog = await screen.findByRole("dialog");
        expect(within(dialog).getByText("Tutup tanpa memastikan status?")).toBeTruthy();
        expect(navigateMock).not.toHaveBeenCalled();
        fireEvent.click(within(dialog).getByRole("button", { name: "Tutup" }));
        await waitFor(() => expect(navigateMock).toHaveBeenCalledTimes(1));
    });
});

async function pickSupplierOpenOnly() {
    fireEvent.click(await screen.findByRole("combobox", { name: /Supplier baru/ }));
}
