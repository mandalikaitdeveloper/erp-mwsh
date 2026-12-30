// @vitest-environment jsdom
import { describe, test, expect, vi, beforeEach } from "vitest";
import { act, cleanup, render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { FormProvider, useForm } from "react-hook-form";
import { useMemo, useState, type ReactNode } from "react";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { PurchaseOrderFormSchema, type PurchaseOrderFormValues } from "@/features/purchase/po/components/form/po.form.schema";
import { ApiClientError } from "@/lib/api";
import { buildDefaultValues, defaultLine } from "@/features/purchase/po/components/form/po-editor-defaults";
import { PoLineEditor } from "@/features/purchase/po/components/form/po-line-editor";
import { PoCurrencySelect } from "@/features/purchase/po/components/form/po-currency-select";
import { EnhancedCreatableCombobox } from "@/components/ui/form/createable.combobox";
import { buildPurchaseOrder, ITEM_SHR10, UNIT_KG, UNIT_PCS, UNIT_ROLL, WO_SINGLE_APPROVAL_FIELDS } from "../fixtures";

// The three items of the picker tests (S4-1): real UUID text, as the wire schema requires (L275).
const RM_IDS = {
    "rm-a": "00000000-0000-4000-8000-0000000000b1",
    "rm-b": "00000000-0000-4000-8000-0000000000b2",
    "rm-51": "00000000-0000-4000-8000-0000000000b3",
} as const;
const RM_NAMES = { "rm-a": "RM A", "rm-b": "RM B", "rm-51": "RM 51" } as const;
const KG = { id: UNIT_KG, name: "KG" };
/** `buildPurchaseOrder({ itemLines })` seed: one stored line of RM-A, 1 KG at 1250. */
const RM_A_LINE_SEED = {
    slug: "poi-rm-a", itemId: RM_IDS["rm-a"], sku: "RM-A", name: "RM A", type: "RM" as const,
    unitId: UNIT_KG, unitName: "KG", itemUnitId: UNIT_KG, itemUnitName: "KG", ratio: { n: "1", d: "1" }, qty: 1, price: 1250,
};
/** The item fields of a stored PO line of RM-A in KG (BR18, required since T34); the unit is not locked. */
const RM_A_LINE_FIELDS = {
    item: { id: RM_IDS["rm-a"], sku: "RM-A", name: "RM A", type: "RM" as const },
    unit: KG, item_unit: KG, item_unit_ratio: { n: "1", d: "1" }, item_unit_qty: 10, unit_locked: false,
};
/** One item option as `GET /purchase/po/item-options` sends it: the item unit KG only, a master price when given. */
const rmItem = (slug: keyof typeof RM_IDS, over: { master_price?: number; master_currency?: "IDR" | "USD" } = {}) => ({
    item_id: RM_IDS[slug], sku: slug.toUpperCase(), name: RM_NAMES[slug], item_type: "RM" as const, unit: KG,
    units: [{ unit_id: UNIT_KG, name: "KG", ratio: { n: "1", d: "1" } }],
    master_price: over.master_price ?? null, master_currency: over.master_currency ?? null,
});
/** SHR-10: the item unit PCS, ROLL = 500 PCS, master price 250 per PCS (AC7, AC25). */
const shr10Item = {
    item_id: ITEM_SHR10, sku: "SHR-10", name: "Sachet Shrink 10", item_type: "FG" as const, unit: { id: UNIT_PCS, name: "PCS" },
    units: [{ unit_id: UNIT_PCS, name: "PCS", ratio: { n: "1", d: "1" } }, { unit_id: UNIT_ROLL, name: "ROLL", ratio: { n: "500", d: "1" } }],
    master_price: 250, master_currency: "IDR" as const,
};
const itemOptionsOf = (items: unknown[], params: unknown = {}) => ({ items, total: items.length, page: 1, take: 50, query: params });

class ResizeObserverMock {
    observe() {}
    unobserve() {}
    disconnect() {}
}
globalThis.ResizeObserver = ResizeObserverMock;
// cmdk scrolls the selected option into view when the "Satuan" Select opens.
HTMLElement.prototype.scrollIntoView = vi.fn();

const createDraftMock = vi.fn();
const replaceDraftMock = vi.fn();
const detailMock = vi.fn();
const listSuppliersMock = vi.fn();
const listSupplierOptionsMock = vi.fn();
const listFragranceSuppliersMock = vi.fn();
const itemOptionsMock = vi.fn();
// The editor must never read `/inventory/rm` (user design Q1, N8): this mock stays uncalled.
const itemRmListMock = vi.fn();
const listWarehousesMock = vi.fn();
const getRatesMock = vi.fn();
const setAtomMock = vi.fn();

function deferred<T>() {
    let resolve!: (value: T) => void;
    const promise = new Promise<T>((resolvePromise) => {
        resolve = resolvePromise;
    });
    return { promise, resolve };
}

vi.mock("@/features/purchase/po/po.service", () => ({
    createDraft: (...args: unknown[]) => createDraftMock(...args),
    replaceDraft: (...args: unknown[]) => replaceDraftMock(...args),
    detail: (...args: unknown[]) => detailMock(...args),
    listSupplierOptions: (...args: unknown[]) => listSupplierOptionsMock(...args),
    itemOptions: (...args: unknown[]) => itemOptionsMock(...args),
}));
vi.mock("@/features/suppliers/supplier.service", () => ({
    list: (...args: unknown[]) => listSuppliersMock(...args),
}));
vi.mock("@/features/suppliers/fragrance/fragrance.service", () => ({
    list: (...args: unknown[]) => listFragranceSuppliersMock(...args),
}));
vi.mock("@/features/item/rm/rm.service", () => ({
    list: (...args: unknown[]) => itemRmListMock(...args),
}));
vi.mock("@/features/warehouse/warehouse.service", () => ({
    list: (...args: unknown[]) => listWarehousesMock(...args),
}));
vi.mock("@/features/master/exchange-rate/exchange-rate.service", () => ({
    getRates: (...args: unknown[]) => getRatesMock(...args),
}));
vi.mock("@tanstack/react-router", () => ({
    Link: ({ children }: { children: ReactNode }) => <a>{children}</a>,
    useNavigate: () => vi.fn(),
}));
vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({ has: () => true, hasAll: () => true }) }));
vi.mock("jotai", async () => {
    const actual = await vi.importActual<typeof import("jotai")>("jotai");
    return { ...actual, useSetAtom: () => setAtomMock };
});

import { PurchaseOrderEditor } from "@/features/purchase/po/components/form/po-editor";

function wrapper({ children }: { children: ReactNode }) {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 0, gcTime: 0 } } });
    return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
}

function CheckboxHarness() {
    const form = useForm<PurchaseOrderFormValues>({
        defaultValues: { items: [{ ...defaultLine(), item_id: RM_IDS["rm-a"] }] },
    });
    const syncValue = form.watch("items.0.sync_master_price");
    return (
        <FormProvider {...form}>
            <button type="button" onClick={() => form.setValue("items.0.item_id", "")}>Clear RM</button>
            <output aria-label="sync value">{String(syncValue)}</output>
            <PoLineEditor index={0} lineId="line-1" currency="IDR" supplierSlug="sup-a" />
        </FormProvider>
    );
}

// The `setValue` calls the line editor makes, by field name, while no supplier is chosen.
const noSupplierSetValueCalls: string[] = [];

function NoSupplierHarness() {
    const form = useForm<PurchaseOrderFormValues>({ defaultValues: { items: [defaultLine()] } });
    const [renders, setRenders] = useState(0);
    // One stable spy: a new `setValue` per harness render would itself re-run the effect under test.
    const spied = useMemo(() => ({
        ...form,
        setValue: ((name: string, ...rest: unknown[]) => {
            noSupplierSetValueCalls.push(name);
            return (form.setValue as (...args: unknown[]) => unknown)(name, ...rest);
        }) as typeof form.setValue,
    }), [form]);
    return (
        <FormProvider {...spied}>
            <button type="button" onClick={() => setRenders((count) => count + 1)}>Render again ({renders})</button>
            <PoLineEditor index={0} lineId="line-1" currency="IDR" supplierSlug={undefined} />
        </FormProvider>
    );
}

function SupplierClearHarness() {
    const form = useForm<PurchaseOrderFormValues>({
        defaultValues: { supplier_slug: "sup-a", items: [{ ...defaultLine(), item_id: RM_IDS["rm-a"] }] },
    });
    const syncValue = form.watch("items.0.sync_master_price");
    return (
        <FormProvider {...form}>
            <EnhancedCreatableCombobox
                name="supplier_slug"
                label="Supplier"
                options={[{ value: "sup-a", label: "SUP-A - Supplier A" }]}
                allowCreate={false}
            />
            <button type="button" onClick={() => form.setValue("supplier_slug", "")}>Clear supplier</button>
            <output aria-label="sync value">{String(syncValue)}</output>
            <PoLineEditor index={0} lineId="line-1" currency="IDR" supplierSlug={form.watch("supplier_slug") || undefined} />
        </FormProvider>
    );
}

function RmRetryHarness() {
    const form = useForm<PurchaseOrderFormValues>({
        defaultValues: { supplier_slug: "sup-b", items: [defaultLine()] },
    });
    return (
        <FormProvider {...form}>
            <PoLineEditor index={0} lineId="line-1" currency="IDR" supplierSlug="sup-b" />
        </FormProvider>
    );
}

function CurrencyHarness({ currency }: { currency: "IDR" | "USD" }) {
    const form = useForm<PurchaseOrderFormValues>({
        defaultValues: { items: [defaultLine()] },
    });
    return (
        <FormProvider {...form}>
            <PoLineEditor index={0} lineId="line-1" currency={currency} />
        </FormProvider>
    );
}

function LinkCurrencyHarness({ currency }: { currency: "IDR" | "USD" }) {
    const form = useForm<PurchaseOrderFormValues>({
        defaultValues: { supplier_slug: "sup-a", items: [{ ...defaultLine(), item_id: RM_IDS["rm-a"] }] },
    });
    return (
        <FormProvider {...form}>
            <output aria-label="sync value">{String(form.watch("items.0.sync_master_price"))}</output>
            <PoLineEditor index={0} lineId="line-1" currency={currency} supplierSlug="sup-a" />
        </FormProvider>
    );
}

function CurrencyNoticeHarness() {
    const form = useForm<PurchaseOrderFormValues>({ defaultValues: { currency: "USD", items: [defaultLine()] } });
    return <PoCurrencySelect control={form.control} supplierCurrency="IDR" currency="USD" onUserChange={() => {}} />;
}

function EditingLineHarness() {
    const form = useForm<PurchaseOrderFormValues>({
        defaultValues: {
            supplier_slug: "sup-a",
            items: [{ ...defaultLine(), item_id: RM_IDS["rm-a"], unit_price: "777" }],
        },
    });
    return (
        <FormProvider {...form}>
            <button type="button" onClick={() => form.setValue("items.0.item_id", RM_IDS["rm-b"], { shouldDirty: true })}>Change RM</button>
            <PoLineEditor
                index={0}
                lineId="line-edit"
                               currency="IDR"
                supplierSlug="sup-a"
                isEditing
            />
        </FormProvider>
    );
}

describe("PurchaseOrderEditor", () => {
    test("defaults each line's master-price sync flag to unchecked", () => {
        expect(defaultLine().sync_master_price).toBe(false);
        expect(buildDefaultValues().items[0]?.sync_master_price).toBe(false);

        const existingPoWithoutSyncFlag: ResponsePurchaseOrderDTO = {
            ...WO_SINGLE_APPROVAL_FIELDS,
            slug: "po-edit-defaults",
            po_number: null,
            supplier: { slug: "sup-a", code: "SUP-A", name: "Supplier A" },
            category: "LOCAL",
            source: "MANUAL",
            status: "DRAFT",
            currency: "IDR",
            exchange_rate: 1,
            exchange_rate_date: null, exchange_rate_history_id: null, rate_locked: false,
            version: 1,
            po_date: new Date("2026-08-11T00:00:00.000Z"),
            expected_delivery_date: null,
            notes: null,
            total_amount: 1000,
            total_amount_idr: 1000, supplier_payable_amount: 1000, supplier_payable_amount_idr: 1000,
            subtotal_amount: 1000,
            subtotal_amount_idr: 1000,
            payment_status: "UNPAID",
            ordered_by: null,
            ordered_at: null,
            cancelled_by: null,
            cancelled_at: null,
            created_by: "a@test.local",
            updated_by: "a@test.local",
            created_at: new Date("2026-08-11T00:00:00.000Z"),
            updated_at: new Date("2026-08-11T00:00:00.000Z"),
            item_count: 1,
            ordered_qty: 0,
            net_received_qty: 0,
            missing_qty: 0,
            cancelled_qty: 0,
            open_qty: 0,
            items: [{
                slug: "item-1",
                ...RM_A_LINE_FIELDS,
                ordered_qty: 10,
                net_received_qty: 0,
                missing_qty: 0,
                cancelled_qty: 0,
                open_qty: 10,
                manual_qty: 10,
                unit_price: 1000, unit_price_idr: 1000,
                line_total: 10000,
                line_total_idr: 10000,
                expected_delivery_date: null,
                estimated_arrival_date: null,
                notes: null,
                override_reason: null,
                allocations: [],
            }],
            receipts: [],
            timeline: [],
        };
        expect(buildDefaultValues(existingPoWithoutSyncFlag).items[0]?.sync_master_price).toBe(false);
    });
    test("BR7: rejects the same item in the same unit at the second form line", () => {
        const result = PurchaseOrderFormSchema.safeParse({
            po_date: "2026-08-11",
            items: [
                {
                    item_id: RM_IDS["rm-a"], unit_id: UNIT_KG,
                    ordered_qty: "10",
                    manual_qty: "10",
                    unit_price: "1000",
                    allocations: [],
                },
                {
                    item_id: RM_IDS["rm-a"], unit_id: UNIT_KG,
                    ordered_qty: "10",
                    manual_qty: "10",
                    unit_price: "1000",
                    allocations: [],
                },
            ],
        });

        expect(result.success).toBe(false);
        if (!result.success) {
            expect(result.error.issues).toContainEqual(expect.objectContaining({
                path: ["items", 1, "unit_id"],
                message: "Item dengan satuan yang sama tidak boleh duplikat dalam satu PO",
            }));
        }
    });

    // wo-single-approval BR6 (UIT 2026-11-02): a quantity above the allocation needs `manual_reason` only;
    // `override_reason` is for a price override, as on the server.
    test("does not ask an override reason when Work Order allocations do not equal the order quantity", () => {
        const result = PurchaseOrderFormSchema.safeParse({
            po_date: "2026-08-11",
            items: [{
                item_id: RM_IDS["rm-a"], unit_id: UNIT_KG,
                ordered_qty: "12",
                manual_qty: "0",
                unit_price: "1000",
                allocations: [{ work_order_id: 501, allocated_qty: "10" }],
            }],
        });

        // The whole form parses: no other rule rejects the quantity difference in its place.
        expect(result.error?.issues ?? []).toEqual([]);
        expect(result.success).toBe(true);
    });

    test("accepts equal Work Order allocations without an override reason", () => {
        const result = PurchaseOrderFormSchema.safeParse({
            po_date: "2026-08-11",
            items: [{
                item_id: RM_IDS["rm-a"], unit_id: UNIT_KG,
                ordered_qty: "10",
                manual_qty: "0",
                unit_price: "1000",
                allocations: [{ work_order_id: 501, allocated_qty: "10" }],
            }],
        });

        expect(result.success).toBe(true);
    });

    // Hotfix 2026-11-04 (user decision): override_reason and the destination warehouse are temporarily optional.
    test("accepts a price that differs from the loaded master price without a reason", () => {
        const result = PurchaseOrderFormSchema.safeParse({
            po_date: "2026-08-11",
            items: [{
                item_id: RM_IDS["rm-a"], unit_id: UNIT_KG,
                ordered_qty: "10",
                manual_qty: "10",
                unit_price: "1500",
                master_unit_price: "1250",
                allocations: [],
            }],
        });

        expect(result.success).toBe(true);
    });

    test("accepts a price override when its reason is present", () => {
        const result = PurchaseOrderFormSchema.safeParse({
            po_date: "2026-08-11",
            items: [{
                item_id: RM_IDS["rm-a"], unit_id: UNIT_KG,
                ordered_qty: "10",
                manual_qty: "10",
                unit_price: "1500",
                master_unit_price: "1250",
                override_reason: "Harga penawaran terbaru",
                allocations: [],
            }],
        });

        expect(result.success).toBe(true);
    });

    test("accepts a percentage charge with an empty inactive fixed amount", () => {
        const result = PurchaseOrderFormSchema.safeParse({
            po_date: "2026-08-11",
            items: [{ item_id: RM_IDS["rm-a"], unit_id: UNIT_KG, ordered_qty: "1", manual_qty: "1", unit_price: "100", allocations: [] }],
            charges: [{ label: "PPN", charge_type: "PERCENT", percent_value: "2.5", fixed_amount: "", category_slug: "legacy-other" }],
        });

        expect(result.success).toBe(true);
    });

    beforeEach(() => {
        createDraftMock.mockReset();
        replaceDraftMock.mockReset();
        detailMock.mockReset();
        listSuppliersMock.mockReset();
        listSupplierOptionsMock.mockReset();
        listFragranceSuppliersMock.mockReset();
        itemOptionsMock.mockReset();
        listWarehousesMock.mockReset();
        getRatesMock.mockReset();
        setAtomMock.mockReset();
        listSuppliersMock.mockImplementation((params: { source?: "LOCAL" | "IMPORT" }) => Promise.resolve({
            item_count: 1,
            ordered_qty: 0,
            net_received_qty: 0,
            missing_qty: 0,
            cancelled_qty: 0,
            open_qty: 0,
            items: [
                ...(params.source === "IMPORT" ? [] : [{ slug: "sup-a", code: "SUP-A", name: "Supplier A", source: "LOCAL", currency: "IDR" }]),
                ...(params.source === "LOCAL" ? [] : [{ slug: "sup-import", code: "SUP-I", name: "Supplier Import", source: "IMPORT", currency: "USD" }]),
            ],
            total: 1,
            page: 1,
            take: 50,
            query: {},
        }));
        listFragranceSuppliersMock.mockResolvedValue({
            items: [{ slug: "sup-fragrance", code: "SUP-F", name: "Supplier Fragrance", source: "IMPORT", currency: "USD" }],
            total: 1, page: 1, take: 50,
        });
        listSupplierOptionsMock.mockImplementation(({ category }: { category: "FRAGRANCE" | "IMPORT" | "LOCAL" }) => Promise.resolve({
            FRAGRANCE: [{ slug: "sup-fragrance", code: "SUP-F", name: "Supplier Fragrance", source: "IMPORT", is_fragrance: true, currency: "USD" }],
            IMPORT: [{ slug: "sup-import", code: "SUP-I", name: "Supplier Import", source: "IMPORT", is_fragrance: false, currency: "USD" }],
            LOCAL: [{ slug: "sup-a", code: "SUP-A", name: "Supplier A", source: "LOCAL", is_fragrance: false, currency: "IDR" }],
        }[category]));
        itemOptionsMock.mockReset();
        itemOptionsMock.mockResolvedValue(itemOptionsOf([
            rmItem("rm-a", { master_price: 1250, master_currency: "IDR" }),
            rmItem("rm-b", { master_price: 2400, master_currency: "IDR" }),
        ]));
        listWarehousesMock.mockResolvedValue({
            items: [{
                slug: "warehouse-rm",
                name: "Gudang RM",
                type: ["RAW_MATERIAL"],
                address: null,
                latitude: null,
                longitude: null,
                updated_by: "test@test.local",
                created_at: new Date("2026-08-01T00:00:00.000Z"),
                updated_at: new Date("2026-08-01T00:00:00.000Z"),
                deleted_at: null,
            }],
            total: 1,
            page: 1,
            take: 100,
        });
        getRatesMock.mockResolvedValue({
            id: "a4d25d16-9fd5-497f-8cd2-560291cdfb55",
            base: "IDR",
            rates: { USD: 16000, CNY: 2200, EUR: 18000, JPY: 110 },
            fetched_at: new Date("2026-08-15T00:00:00.000Z"),
            stale: false,
        });
    });

    // A new line has no quantity (user decision 2026-11-23): the user types it before a save.
    const typeOrderedQty = (value = "10") => fireEvent.change(screen.getAllByLabelText(/^qty pesan$/i)[0]!, { target: { value } });

    // An RM without a master price leaves the price empty: open the price editor of the line and type it.
    const typeUnitPrice = (line: number, value = "100") => {
        fireEvent.click(screen.getByRole("button", { name: new RegExp(`Edit harga baris ${line}`, "i") }));
        fireEvent.change(screen.getByLabelText(/^harga(?: satuan| \/ kg)$/i), { target: { value } });
    };

    async function chooseCombobox(name: RegExp, option: RegExp) {
        await waitFor(() => expect(listSuppliersMock).toHaveBeenCalled());
        if (name.source.toLowerCase().includes("item baris")) {
            const supplier = screen.getByRole("combobox", { name: /^supplier$/i });
            await waitFor(() => expect(supplier).toHaveProperty("disabled", false));
            if (supplier.textContent?.match(/Pilih supplier/i)) {
                fireEvent.click(supplier);
                fireEvent.click(await screen.findByRole("option", { name: /Supplier A/i }));
            }
            await waitFor(() => expect(supplier.textContent).toMatch(/SUP-/));
        }
        if (name.source.toLowerCase().includes("item baris")) {
            await waitFor(() => expect(itemOptionsMock).toHaveBeenCalled());
            await waitFor(() => expect(screen.getByRole("combobox", { name })).toHaveProperty("disabled", false));
        }
        fireEvent.click(await screen.findByRole("combobox", { name }));
        fireEvent.click(await screen.findByRole("option", { name: option }));
    }

    test("does not render the master-price checkbox before an RM is selected", () => {
        render(<PurchaseOrderEditor />, { wrapper });

        expect(screen.queryByRole("checkbox", { name: /Supplier diganti baris 1/i })).toBeNull();
        expect(screen.queryByRole("checkbox", { name: /Harga diganti baris 1/i })).toBeNull();
        expect(screen.queryByRole("checkbox", { name: /Sinkron harga master baris 1/i })).toBeNull();
    });

    test.each([
        ["FRAGRANCE", /Supplier Fragrance/i, /Supplier A|Supplier Import/i],
        ["IMPORT", /Supplier Import/i, /Supplier A|Supplier Fragrance/i],
        ["LOCAL", /Supplier A/i, /Supplier Import|Supplier Fragrance/i],
    ] as const)("restricts %s draft supplier options by dynamic Supplier classification", async (category, allowed, denied) => {
        render(<PurchaseOrderEditor category={category} />, { wrapper });
        if (category === "FRAGRANCE") {
            await waitFor(() => expect(listFragranceSuppliersMock).toHaveBeenCalled());
        } else {
            await waitFor(() => expect(listSuppliersMock).toHaveBeenCalledWith(expect.objectContaining({ source: category })));
        }
        const supplier = screen.getByRole("combobox", { name: /^supplier$/i });
        await waitFor(() => expect(supplier).toHaveProperty("disabled", false));
        fireEvent.click(supplier);
        expect(await screen.findByRole("option", { name: allowed })).toBeDefined();
        expect(screen.queryByRole("option", { name: denied })).toBeNull();
    });

    test("with no supplier, a rerender does not call setValue again (the RM list is a stable empty list)", () => {
        noSupplierSetValueCalls.length = 0;
        render(<NoSupplierHarness />, { wrapper });
        const afterMount = noSupplierSetValueCalls.length;
        for (let again = 0; again < 3; again += 1) fireEvent.click(screen.getByRole("button", { name: /Render again/ }));
        expect(noSupplierSetValueCalls.length).toBe(afterMount);
        expect(noSupplierSetValueCalls.filter((name) => name === "items.0.item_id").length).toBeLessThanOrEqual(1);
    });

    test("a new line shows — for an empty price, never a fake 0.01 (user decision 2026-11-23)", () => {
        render(<CheckboxHarness />, { wrapper });

        expect(screen.getByText("—")).toBeDefined();
        expect(screen.queryByText(/0,01/)).toBeNull();
    });

    test("shows the selected currency beside Harga Satuan", () => {
        const view = render(
            <CurrencyHarness currency="IDR" />,
            { wrapper },
        );

        expect(screen.getByText("Rp")).toBeDefined();

        view.rerender(
            <CurrencyHarness currency="USD" />,
        );

        expect(screen.getByText("$")).toBeDefined();
        expect((screen.getByLabelText(/^harga(?: satuan| \/ kg)$/i) as HTMLInputElement).value).toBe("");
    });

    test("AC7: an IDR link in a USD PO gives no master default, allows the sync, and tells the link becomes USD (BR7)", async () => {
        render(<LinkCurrencyHarness currency="USD" />, { wrapper });

        const checkbox = await screen.findByRole("checkbox", { name: /Sinkron harga master baris 1/i });
        expect(await screen.findByText(/Harga master memakai IDR, berbeda dari PO\. Simpan ke harga master \(mata uang menjadi USD\)\./)).toBeDefined();
        expect((screen.getByLabelText(/^harga(?: satuan| \/ kg)$/i) as HTMLInputElement).value).toBe("");
        fireEvent.click(checkbox);
        await waitFor(() => expect(screen.getByLabelText("sync value").textContent).toBe("true"));
    });

    test("AC7a: a USD link of an IDR supplier fills its master price in a USD PO without a mismatch hint", async () => {
        itemOptionsMock.mockResolvedValue({
            ...itemOptionsOf([rmItem("rm-a", { master_price: 12.5, master_currency: "USD" })]),
        });
        render(<LinkCurrencyHarness currency="USD" />, { wrapper });

        await waitFor(() => expect((screen.getByLabelText(/^harga(?: satuan| \/ kg)$/i) as HTMLInputElement).value).toBe("12.5"));
        expect(screen.queryByText(/berbeda dari PO/)).toBeNull();
        expect(screen.getByRole("checkbox", { name: /Sinkron harga master baris 1/i })).toBeDefined();
    });

    test("the same USD link has no master default in an IDR PO", async () => {
        itemOptionsMock.mockResolvedValue({
            ...itemOptionsOf([rmItem("rm-a", { master_price: 12.5, master_currency: "USD" })]),
        });
        render(<LinkCurrencyHarness currency="IDR" />, { wrapper });

        expect(await screen.findByText(/Harga master memakai USD, berbeda dari PO\. Simpan ke harga master \(mata uang menjadi IDR\)\./)).toBeDefined();
        expect((screen.getByLabelText(/^harga(?: satuan| \/ kg)$/i) as HTMLInputElement).value).toBe("");
    });

    test("the currency notice no longer says the master sync is disabled", () => {
        render(<CurrencyNoticeHarness />, { wrapper });

        const notice = screen.getByText(/Berbeda dari mata uang supplier \(IDR\)/);
        expect(notice.textContent).not.toMatch(/nonaktif/i);
        expect(notice.textContent).toMatch(/Simpan ke harga master mengubah mata uang master menjadi mata uang PO/);
    });

    test("does not request RMs before a supplier is selected", async () => {
        render(<PurchaseOrderEditor />, { wrapper });

        await waitFor(() => expect(listSuppliersMock).toHaveBeenCalled());
        expect(itemOptionsMock).not.toHaveBeenCalled();
    });

    test("shows price editing controls only after the user chooses Edit Harga", async () => {
        render(<PurchaseOrderEditor />, { wrapper });
        await chooseCombobox(/^item baris 1$/i, /RM A/i);

        const hiddenPrice = screen.getByLabelText(/^harga(?: satuan| \/ kg)$/i);
        const hiddenCheckbox = screen.getByRole("checkbox", { name: /Sinkron harga master baris 1/i });
        expect(screen.queryByLabelText(/Catatan override harga/i)).toBeNull();
        expect(hiddenPrice.closest(".hidden")).not.toBeNull();
        expect(hiddenCheckbox.closest(".hidden")).not.toBeNull();
        fireEvent.click(screen.getByRole("button", { name: /Edit harga baris 1/i }));

        expect(screen.getByLabelText(/^harga(?: satuan| \/ kg)$/i).closest(".hidden")).toBeNull();
        expect(screen.getByRole("checkbox", { name: /Sinkron harga master baris 1/i }).closest(".hidden")).toBeNull();
        expect(screen.getByLabelText(/Catatan override harga/i)).toBeDefined();
        expect(screen.getByRole("button", { name: /Batalkan edit harga baris 1/i })).toBeDefined();
    });

    test("cancels price editing and restores its previous values", async () => {
        render(<PurchaseOrderEditor />, { wrapper });
        await chooseCombobox(/^item baris 1$/i, /RM A/i);
        await waitFor(() => expect((screen.getByLabelText(/^harga(?: satuan| \/ kg)$/i) as HTMLInputElement).value).toBe("1250"));
        fireEvent.click(screen.getByRole("button", { name: /Edit harga baris 1/i }));
        fireEvent.change(screen.getByLabelText(/^harga(?: satuan| \/ kg)$/i), { target: { value: "1500" } });
        fireEvent.change(screen.getByLabelText(/Catatan override harga/i), { target: { value: "Harga urgent" } });
        fireEvent.click(screen.getByRole("checkbox", { name: /Sinkron harga master baris 1/i }));

        fireEvent.click(screen.getByRole("button", { name: /Batalkan edit harga baris 1/i }));

        expect(screen.queryByLabelText(/Catatan override harga/i)).toBeNull();
        expect(screen.getByText("Rp1.250")).toBeDefined();
        fireEvent.click(screen.getByRole("button", { name: /Edit harga baris 1/i }));
        expect((screen.getByLabelText(/^harga(?: satuan| \/ kg)$/i) as HTMLInputElement).value).toBe("1250");
        expect((screen.getByLabelText(/Catatan override harga/i) as HTMLTextAreaElement).value).toBe("");
        await waitFor(() => expect(screen.getByRole("checkbox", { name: /Sinkron harga master baris 1/i }).getAttribute("aria-checked")).toBe("false"));
    });

    test("uses the selected supplier's RM master price for a pristine manual line", async () => {
        render(<PurchaseOrderEditor />, { wrapper });

        // The new line has an empty price (no fake 0.01); the master price of the chosen RM fills it.
        expect((screen.getByLabelText(/^harga(?: satuan| \/ kg)$/i) as HTMLInputElement).value).toBe("");
        await chooseCombobox(/^item baris 1$/i, /RM A/i);

        await waitFor(() => expect((screen.getByLabelText(/^harga(?: satuan| \/ kg)$/i) as HTMLInputElement).value).toBe("1250"));
    });

    // The price field of the line being edited is the last one rendered (one line edits its price at a time).
    const secondLinePrice = () => screen.getAllByLabelText(/^harga(?: satuan| \/ kg)$/i).at(-1) as HTMLInputElement;

    test("F4, AC15: a line appended with + Tambah Baris gets the master price when its RM is chosen", async () => {
        render(<PurchaseOrderEditor />, { wrapper });

        await chooseCombobox(/^item baris 1$/i, /RM A/i);
        fireEvent.click(screen.getByRole("button", { name: "Tambah Baris" }));
        await chooseCombobox(/^item baris 2$/i, /RM B/i);
        fireEvent.click(await screen.findByRole("button", { name: /Edit harga baris 2/i }));

        await waitFor(() => expect(secondLinePrice().value).toBe("2400"));
    });

    test("F4: a price typed on an appended line before its RM is chosen is kept", async () => {
        render(<PurchaseOrderEditor />, { wrapper });

        await chooseCombobox(/^item baris 1$/i, /RM A/i);
        fireEvent.click(screen.getByRole("button", { name: "Tambah Baris" }));
        fireEvent.click(await screen.findByRole("button", { name: /Edit harga baris 2/i }));
        await waitFor(() => expect(screen.getAllByLabelText(/^harga(?: satuan| \/ kg)$/i).length).toBeGreaterThan(0));
        fireEvent.change(secondLinePrice(), { target: { value: "777" } });
        await chooseCombobox(/^item baris 2$/i, /RM B/i);

        expect(secondLinePrice().value).toBe("777");
    });

    test("CF1-F2: a typed 0.01 on an appended line before its RM is chosen is kept, not read as the placeholder", async () => {
        render(<PurchaseOrderEditor />, { wrapper });

        await chooseCombobox(/^item baris 1$/i, /RM A/i);
        fireEvent.click(screen.getByRole("button", { name: "Tambah Baris" }));
        fireEvent.click(await screen.findByRole("button", { name: /Edit harga baris 2/i }));
        await waitFor(() => expect(screen.getAllByLabelText(/^harga(?: satuan| \/ kg)$/i).length).toBeGreaterThan(0));
        // A change to the same string fires no input event, so the user types through another value, as in a real edit.
        fireEvent.change(secondLinePrice(), { target: { value: "5" } });
        fireEvent.change(secondLinePrice(), { target: { value: "0.01" } });
        await chooseCombobox(/^item baris 2$/i, /RM B/i);

        expect(secondLinePrice().value).toBe("0.01");
    });

    test("uses the new RM master price after changing RM in edit mode", async () => {
        render(<EditingLineHarness />, { wrapper });
        await waitFor(() => expect(itemOptionsMock).toHaveBeenCalled());

        fireEvent.click(screen.getByRole("button", { name: "Change RM" }));
        await waitFor(() => expect(screen.getByRole("combobox", { name: /^item baris 1$/i }).textContent).toMatch(/RM-B/));
        fireEvent.click(screen.getByRole("button", { name: /Edit harga baris 1/i }));

        await waitFor(() => expect((screen.getByLabelText(/^harga(?: satuan| \/ kg)$/i) as HTMLInputElement).value).toBe("2400"));
    });

    test("preserves a manually edited price when the RM changes", async () => {
        render(<PurchaseOrderEditor />, { wrapper });

        await chooseCombobox(/^item baris 1$/i, /RM A/i);
        fireEvent.click(screen.getByRole("button", { name: /Edit harga baris 1/i }));
        const price = await screen.findByLabelText(/^harga(?: satuan| \/ kg)$/i);
        fireEvent.change(price, { target: { value: "777" } });
        await chooseCombobox(/^item baris 1$/i, /RM B/i);

        expect((price as HTMLInputElement).value).toBe("777");
    });

    test("preserves the existing PO price in edit mode", async () => {
        const initial: ResponsePurchaseOrderDTO = {
            ...WO_SINGLE_APPROVAL_FIELDS,
            slug: "po-edit-price",
            po_number: null,
            supplier: { slug: "sup-a", code: "SUP-A", name: "Supplier A" },
            category: "LOCAL",
            source: "MANUAL",
            status: "DRAFT",
            currency: "IDR",
            exchange_rate: 1,
            exchange_rate_date: null, exchange_rate_history_id: null, rate_locked: false,
            version: 1,
            po_date: new Date("2026-08-11T00:00:00.000Z"),
            expected_delivery_date: null,
            notes: null,
            total_amount: 777,
            total_amount_idr: 777, supplier_payable_amount: 777, supplier_payable_amount_idr: 777,
            subtotal_amount: 777,
            subtotal_amount_idr: 777,
            payment_status: "UNPAID",
            ordered_by: null,
            ordered_at: null,
            cancelled_by: null,
            cancelled_at: null,
            created_by: "a@test.local",
            updated_by: "a@test.local",
            created_at: new Date("2026-08-11T00:00:00.000Z"),
            updated_at: new Date("2026-08-11T00:00:00.000Z"),
            item_count: 1,
            ordered_qty: 1,
            net_received_qty: 0,
            missing_qty: 0,
            cancelled_qty: 0,
            open_qty: 1,
            items: [{
                slug: "item-1",
                ...RM_A_LINE_FIELDS,
                ordered_qty: 1,
                net_received_qty: 0,
                missing_qty: 0,
                cancelled_qty: 0,
                open_qty: 1,
                manual_qty: 1,
                unit_price: 777, unit_price_idr: 777,
                line_total: 777,
                line_total_idr: 777,
                expected_delivery_date: null,
                estimated_arrival_date: null,
                notes: null,
                override_reason: null,
                allocations: [],
            }],
            receipts: [],
            timeline: [],
        };

        render(<PurchaseOrderEditor initial={initial} />, { wrapper });

        expect((await screen.findByLabelText(/^harga(?: satuan| \/ kg)$/i) as HTMLInputElement).value).toBe("777");
    });

    test("AC11, BR7: the wizard has no Gudang Tujuan field and a draft saves without any destination", async () => {
        createDraftMock.mockResolvedValue({ slug: "po-1" });
        render(<PurchaseOrderEditor />, { wrapper });
        await chooseCombobox(/^supplier$/i, /Supplier A/i);
        await chooseCombobox(/^item baris 1$/i, /RM A/i);

        expect(screen.queryByRole("combobox", { name: /^gudang tujuan$/i })).toBeNull();
        expect(screen.queryByText(/Gudang Tujuan/i)).toBeNull();
        expect(listWarehousesMock).not.toHaveBeenCalled();
        typeOrderedQty();
        fireEvent.click(screen.getByRole("button", { name: "Buat Draf" }));
        await waitFor(() => expect(createDraftMock).toHaveBeenCalled());
        expect(createDraftMock.mock.calls[0]?.[0]).not.toHaveProperty("destination_warehouse_slug");
    });

    test("submits checked and unchecked master-price flags", async () => {
        createDraftMock.mockResolvedValue({ slug: "po-1" });
        render(<PurchaseOrderEditor />, { wrapper });
        await chooseCombobox(/^supplier$/i, /Supplier A/i);
        await chooseCombobox(/^item baris 1$/i, /RM A/i);
        fireEvent.click(screen.getByRole("button", { name: /Edit harga baris 1/i }));
        const checkbox = await screen.findByRole("checkbox", { name: /Sinkron harga master baris 1/i });
        fireEvent.click(checkbox);
        typeOrderedQty();
        fireEvent.click(screen.getByRole("button", { name: "Buat Draf" }));
        await waitFor(() => expect(createDraftMock).toHaveBeenCalledTimes(1));
        const checkedItem = (createDraftMock.mock.calls[0]![0] as {
            items: Array<{ sync_master_price: boolean }>;
        }).items[0]!;
        expect(checkedItem.sync_master_price).toBe(true);
        expect(checkedItem).not.toHaveProperty("master_unit_price");

        cleanup();
        createDraftMock.mockReset();
        render(<PurchaseOrderEditor />, { wrapper });
        await chooseCombobox(/^supplier$/i, /Supplier A/i);
        await chooseCombobox(/^item baris 1$/i, /RM A/i);
        typeOrderedQty();
        fireEvent.click(screen.getByRole("button", { name: "Buat Draf" }));
        await waitFor(() => expect(createDraftMock).toHaveBeenCalledTimes(1));
        expect((createDraftMock.mock.calls[0]![0] as { items: Array<{ sync_master_price: boolean }> }).items[0]!.sync_master_price).toBe(false);
    });

    test("resets the master-price flag to unchecked in a new editor", async () => {
        const { unmount } = render(<PurchaseOrderEditor />, { wrapper });
        await chooseCombobox(/^item baris 1$/i, /RM A/i);
        fireEvent.click(screen.getByRole("button", { name: /Edit harga baris 1/i }));
        const checkbox = await screen.findByRole("checkbox", { name: /Sinkron harga master baris 1/i });
        fireEvent.click(checkbox);
        expect(checkbox.getAttribute("data-state")).toBe("checked");
        unmount();
        render(<PurchaseOrderEditor />, { wrapper });
        await chooseCombobox(/^item baris 1$/i, /RM A/i);
        fireEvent.click(screen.getByRole("button", { name: /Edit harga baris 1/i }));
        expect((await screen.findByRole("checkbox", { name: /Sinkron harga master baris 1/i })).getAttribute("data-state")).toBe("unchecked");
    });

    test("removes a checked master-price checkbox when its RM is cleared", async () => {
        render(<CheckboxHarness />, { wrapper });
        const checkbox = await screen.findByRole("checkbox", { name: /Sinkron harga master baris 1/i });
        fireEvent.click(checkbox);
        expect(checkbox.getAttribute("data-state")).toBe("checked");

        fireEvent.click(screen.getByRole("button", { name: "Clear RM" }));

        await waitFor(() => expect(screen.queryByRole("checkbox", { name: /Sinkron harga master baris 1/i })).toBeNull());
        expect(screen.getByRole("status")).toBeDefined();
        expect(screen.getByLabelText("sync value").textContent).toBe("false");
    });

    test("creates a manual draft from Qty Pesan without a separate Manual Qty input", async () => {
        createDraftMock.mockResolvedValue({ slug: "po-1" });
        render(<PurchaseOrderEditor />, { wrapper });

        expect(screen.queryByPlaceholderText("supplier-slug")).toBeNull();
        expect(screen.queryByPlaceholderText("rm-slug")).toBeNull();
        await chooseCombobox(/^supplier$/i, /Supplier A/i);
        await chooseCombobox(/^item baris 1$/i, /RM A/i);
        fireEvent.change(screen.getAllByLabelText(/^qty pesan$/i)[0]!, { target: { value: "10" } });
        fireEvent.change(screen.getAllByLabelText(/^harga(?: satuan| \/ kg)$/i)[0]!, { target: { value: "1250" } });

        fireEvent.click(screen.getByRole("button", { name: "Buat Draf" }));
        await waitFor(() => expect(createDraftMock).toHaveBeenCalledTimes(1));
        expect(screen.queryByLabelText(/^manual qty$/i)).toBeNull();

        const [body] = createDraftMock.mock.calls[0] as [{
            items: Array<{ ordered_qty: number; manual_qty: number; allocations: [] }>;
        }];
        expect(body.items).toEqual([expect.objectContaining({
            ordered_qty: 10,
            manual_qty: 10,
            allocations: [],
        })]);
    });

    test("disables save and shows progress while a draft create is pending", async () => {
        let resolveCreate: ((value: { slug: string }) => void) | undefined;
        createDraftMock.mockImplementation(() => new Promise((resolve) => { resolveCreate = resolve; }));
        render(<PurchaseOrderEditor />, { wrapper });

        await chooseCombobox(/^supplier$/i, /Supplier A/i);
        await chooseCombobox(/^item baris 1$/i, /RM A/i);
        fireEvent.change(screen.getByLabelText(/^qty pesan$/i), { target: { value: "10" } });
        fireEvent.change(screen.getByLabelText(/^harga(?: satuan| \/ kg)$/i), { target: { value: "1250" } });
        fireEvent.click(screen.getByRole("button", { name: "Buat Draf" }));

        const button = await screen.findByRole("button", { name: "Menyimpan..." });
        expect((button as HTMLButtonElement).disabled).toBe(true);
        resolveCreate?.({ slug: "po-1" });
    });

    test("notifies and invokes onSaved after a successful draft create", async () => {
        createDraftMock.mockResolvedValue({ slug: "po-1", category: "IMPORT" });
        const onSaved = vi.fn();
        render(<PurchaseOrderEditor onSaved={onSaved} />, { wrapper });

        await chooseCombobox(/^supplier$/i, /Supplier A/i);
        await chooseCombobox(/^item baris 1$/i, /RM A/i);
        fireEvent.change(screen.getByLabelText(/^qty pesan$/i), { target: { value: "10" } });
        fireEvent.change(screen.getByLabelText(/^harga(?: satuan| \/ kg)$/i), { target: { value: "1250" } });
        fireEvent.click(screen.getByRole("button", { name: "Buat Draf" }));

        await waitFor(() => expect(onSaved).toHaveBeenCalledWith(expect.objectContaining({ slug: "po-1", category: "IMPORT" }), true));
        expect(setAtomMock).toHaveBeenCalledWith({ title: "Pesanan Pembelian (PO)", message: "Draf PO berhasil disimpan" });
        expect(setAtomMock.mock.invocationCallOrder[0]).toBeLessThan(onSaved.mock.invocationCallOrder[0]!);
    });

    test("does not require an override reason for a normal manual quantity", async () => {
        createDraftMock.mockResolvedValue({ slug: "po-1" });
        render(<PurchaseOrderEditor />, { wrapper });

        await chooseCombobox(/^supplier$/i, /Supplier A/i);
        await chooseCombobox(/^item baris 1$/i, /RM A/i);
        fireEvent.change(screen.getAllByLabelText(/^qty pesan$/i)[0]!, { target: { value: "12" } });
        fireEvent.change(screen.getAllByLabelText(/^harga(?: satuan| \/ kg)$/i)[0]!, { target: { value: "1250" } });

        fireEvent.click(screen.getByRole("button", { name: "Buat Draf" }));
        await waitFor(() => expect(createDraftMock).toHaveBeenCalledTimes(1));
    });

    test("shows selected RM UoM and IDR line and grand totals", async () => {
        render(<PurchaseOrderEditor />, { wrapper });

        await chooseCombobox(/^item baris 1$/i, /RM A/i);
        fireEvent.change(screen.getByLabelText(/^qty pesan$/i), { target: { value: "10" } });
        fireEvent.change(screen.getByLabelText(/^harga(?: satuan| \/ kg)$/i), { target: { value: "1500" } });

        // The unit shows twice: in the "Satuan" Select and beside the quantity.
        expect((await screen.findAllByText("KG")).length).toBeGreaterThanOrEqual(2);
        expect(screen.getByText(/subtotal: rp\s?15\.000/i)).toBeDefined();
        expect(screen.getByText(/total po: rp\s?15\.000/i)).toBeDefined();
    });

    test("formats an overflowing line subtotal and grand total as zero", async () => {
        render(<PurchaseOrderEditor />, { wrapper });

        await chooseCombobox(/^item baris 1$/i, /RM A/i);
        fireEvent.change(screen.getByLabelText(/^qty pesan$/i), { target: { value: String(Number.MAX_VALUE) } });
        fireEvent.change(screen.getByLabelText(/^harga(?: satuan| \/ kg)$/i), { target: { value: "2" } });

        expect(screen.queryByText(/infinity/i)).toBeNull();
        expect(screen.getByText(/subtotal: rp\s?0/i)).toBeDefined();
        expect(screen.getByText(/total po: rp\s?0/i)).toBeDefined();
    });

    test("formats an overflowing accumulated grand total as zero", async () => {
        render(<PurchaseOrderEditor />, { wrapper });

        await chooseCombobox(/^item baris 1$/i, /RM A/i);
        fireEvent.change(screen.getByLabelText(/^qty pesan$/i), { target: { value: String(Number.MAX_VALUE) } });
        fireEvent.change(screen.getByLabelText(/^harga(?: satuan| \/ kg)$/i), { target: { value: "1" } });
        fireEvent.click(screen.getByRole("button", { name: /tambah baris/i }));
        await chooseCombobox(/^item baris 2$/i, /RM B/i);
        fireEvent.change(screen.getAllByLabelText(/^qty pesan$/i)[1]!, { target: { value: String(Number.MAX_VALUE) } });
        fireEvent.change(screen.getAllByLabelText(/^harga(?: satuan| \/ kg)$/i)[1]!, { target: { value: "1" } });

        expect(screen.queryByText(/infinity/i)).toBeNull();
        expect(screen.getByText(/total po: rp\s?0/i)).toBeDefined();
    });

    test("uses line-specific accessible names and omits the selected RM debug text", async () => {
        render(<PurchaseOrderEditor />, { wrapper });
        fireEvent.click(screen.getByRole("button", { name: /tambah baris/i }));

        expect(screen.getByRole("combobox", { name: "Item baris 1" })).toBeDefined();
        expect(screen.getByRole("combobox", { name: "Item baris 2" })).toBeDefined();
        // PU1 T45 (ui.md → Item Bahan Baku): the row action of an unsaved line is "Keluarkan".
        expect(screen.getByRole("button", { name: "Keluarkan baris 2" })).toBeDefined();
        expect(screen.queryByText(/selected rm:/i)).toBeNull();
    });

    // BR8 (T41) supersedes the old required error: a cleared quantity saves as an empty quantity (null); the submit gate reports it.
    test("clearing a valid manual Qty Pesan saves the draft with an empty quantity, with no required error", async () => {
        createDraftMock.mockResolvedValue({ slug: "po-created" });
        render(<PurchaseOrderEditor />, { wrapper });

        await chooseCombobox(/^supplier$/i, /Supplier A/i);
        await chooseCombobox(/^item baris 1$/i, /RM A/i);
        const quantity = screen.getByLabelText(/^qty pesan$/i);
        fireEvent.change(quantity, { target: { value: "10" } });
        fireEvent.change(quantity, { target: { value: "" } });
        fireEvent.click(screen.getByRole("button", { name: "Buat Draf" }));

        await waitFor(() => expect(createDraftMock).toHaveBeenCalledTimes(1));
        expect(createDraftMock.mock.calls[0]![0].items[0]).toMatchObject({ ordered_qty: null });
        expect(screen.queryByText("Qty Pesan wajib diisi")).toBeNull();
    });

    // BR8 (T41) supersedes the old required error: a cleared price saves as an empty price (null).
    test("a cleared unit price saves the draft with an empty price, with no required error", async () => {
        createDraftMock.mockResolvedValue({ slug: "po-created" });
        render(<PurchaseOrderEditor />, { wrapper });

        await chooseCombobox(/^supplier$/i, /Supplier A/i);
        await chooseCombobox(/^item baris 1$/i, /RM A/i);
        fireEvent.change(screen.getByLabelText(/^qty pesan$/i), { target: { value: "10" } });
        const unitPrice = screen.getByLabelText(/^harga(?: satuan| \/ kg)$/i);
        fireEvent.change(unitPrice, { target: { value: "1500" } });
        fireEvent.change(unitPrice, { target: { value: "" } });
        fireEvent.click(screen.getByRole("button", { name: "Buat Draf" }));

        await waitFor(() => expect(createDraftMock).toHaveBeenCalledTimes(1));
        expect(createDraftMock.mock.calls[0]![0].items[0]).toMatchObject({ unit_price: null });
        expect(screen.queryByText("Harga Satuan wajib diisi")).toBeNull();
    });

    test("rejects programmatic non-finite PO numeric values", () => {
        for (const value of [Infinity, Number.NaN]) {
            const result = PurchaseOrderFormSchema.safeParse({
                items: [{
                    item_id: RM_IDS["rm-a"], unit_id: UNIT_KG,
                    ordered_qty: value,
                    manual_qty: 10,
                    unit_price: 1000,
                    allocations: [],
                }],
            });

            expect(result.success).toBe(false);
        }
    });

    test("normalizes a cleared override reason to null before create", async () => {
        createDraftMock.mockResolvedValue({ slug: "po-1" });
        render(<PurchaseOrderEditor />, { wrapper });

        await chooseCombobox(/^supplier$/i, /Supplier A/i);
        await chooseCombobox(/^item baris 1$/i, /RM A/i);
        fireEvent.change(screen.getByLabelText(/^qty pesan$/i), { target: { value: "10" } });
        fireEvent.change(screen.getByLabelText(/^harga(?: satuan| \/ kg)$/i), { target: { value: "1250" } });
        fireEvent.click(screen.getByRole("button", { name: /Edit harga baris 1/i }));
        const overrideReason = screen.getByLabelText(/catatan override/i);
        fireEvent.change(overrideReason, { target: { value: "Keterangan sementara" } });
        fireEvent.change(overrideReason, { target: { value: "" } });
        fireEvent.click(screen.getByRole("button", { name: "Buat Draf" }));

        await waitFor(() => expect(createDraftMock).toHaveBeenCalledTimes(1));
        const [body] = createDraftMock.mock.calls[0] as [{ items: Array<{ override_reason: string | null }> }];
        expect(body.items[0]!.override_reason).toBeNull();
    });

    test("maps a manual quantity reason when creating a draft", async () => {
        createDraftMock.mockResolvedValue({ slug: "po-1" });
        render(<PurchaseOrderEditor />, { wrapper });

        await chooseCombobox(/^supplier$/i, /Supplier A/i);
        await chooseCombobox(/^item baris 1$/i, /RM A/i);
        fireEvent.change(screen.getByLabelText(/^qty pesan$/i), { target: { value: "10" } });
        fireEvent.change(screen.getByLabelText(/^harga(?: satuan| \/ kg)$/i), { target: { value: "1250" } });
        fireEvent.change(screen.getByLabelText(/catatan kuantitas manual/i), {
            target: { value: "Tambahan stok untuk kebutuhan produksi" },
        });
        fireEvent.click(screen.getByRole("button", { name: "Buat Draf" }));

        await waitFor(() => expect(createDraftMock).toHaveBeenCalledTimes(1));
        const [body] = createDraftMock.mock.calls[0] as [{ items: Array<{ manual_reason: string | null }> }];
        expect(body.items[0]!.manual_reason).toBe("Tambahan stok untuk kebutuhan produksi");
    });

    test("submits a free-sample line with zero unit price and its override reason", async () => {
        createDraftMock.mockResolvedValue({ slug: "po-1" });
        render(<PurchaseOrderEditor />, { wrapper });

        await chooseCombobox(/^supplier$/i, /Supplier A/i);
        await chooseCombobox(/^item baris 1$/i, /RM A/i);
        fireEvent.change(screen.getByLabelText(/^qty pesan$/i), { target: { value: "10" } });
        fireEvent.click(screen.getByRole("button", { name: /Edit harga baris 1/i }));
        fireEvent.change(screen.getByLabelText(/^harga(?: satuan| \/ kg)$/i), { target: { value: "0" } });
        fireEvent.change(screen.getByLabelText(/catatan override/i), { target: { value: "Sampel gratis" } });
        fireEvent.click(screen.getByRole("button", { name: "Buat Draf" }));

        await waitFor(() => expect(createDraftMock).toHaveBeenCalledTimes(1));
        const [body] = createDraftMock.mock.calls[0] as [{ items: Array<{ unit_price: number; override_reason: string | null }> }];
        expect(body.items[0]).toEqual(expect.objectContaining({ unit_price: 0, override_reason: "Sampel gratis" }));
    });

    test("rejects numeric PO values with more than two decimal places before create", async () => {
        render(<PurchaseOrderEditor />, { wrapper });

        await chooseCombobox(/^supplier$/i, /Supplier A/i);
        await chooseCombobox(/^item baris 1$/i, /RM A/i);
        fireEvent.change(screen.getByLabelText(/^qty pesan$/i), { target: { value: "1.001" } });
        fireEvent.change(screen.getByLabelText(/^harga(?: satuan| \/ kg)$/i), { target: { value: "1000" } });
        fireEvent.click(screen.getByRole("button", { name: "Buat Draf" }));

        expect(await screen.findByText("Maksimal 2 angka desimal")).toBeDefined();
        expect(createDraftMock).not.toHaveBeenCalled();
    });

    test("rejects numeric PO values above the shared maximum before create", async () => {
        render(<PurchaseOrderEditor />, { wrapper });

        await chooseCombobox(/^supplier$/i, /Supplier A/i);
        await chooseCombobox(/^item baris 1$/i, /RM A/i);
        fireEvent.change(screen.getByLabelText(/^qty pesan$/i), { target: { value: "1000000001" } });
        fireEvent.change(screen.getByLabelText(/^harga(?: satuan| \/ kg)$/i), { target: { value: "1000" } });
        fireEvent.click(screen.getByRole("button", { name: "Buat Draf" }));

        await waitFor(() => expect(createDraftMock).not.toHaveBeenCalled());
        expect(screen.getByLabelText(/^qty pesan$/i)).toHaveProperty("value", "1000000001");
    });

    test("adds and removes line editors", () => {
        render(<PurchaseOrderEditor />, { wrapper });
        fireEvent.click(screen.getByRole("button", { name: /tambah baris/i }));
        expect(screen.getAllByText(/baris \d/i).length).toBeGreaterThan(1);
    });

    // BR7: one item in two units is two lines, so a chosen item stays in the picker of another line.
    test("BR7: a chosen item stays in another PO line picker", async () => {
        render(<PurchaseOrderEditor />, { wrapper });

        await chooseCombobox(/^item baris 1$/i, /RM A/i);
        fireEvent.click(screen.getByRole("button", { name: /tambah baris/i }));
        fireEvent.click(screen.getAllByRole("combobox", { name: /^item baris \d+$/i })[1]!);

        await screen.findByRole("option", { name: /RM B/i });
        expect(screen.getByRole("option", { name: /RM A/i })).toBeDefined();
    });

    test("passes the selected supplier to the RM query and only displays its RMs", async () => {
        listSuppliersMock.mockResolvedValue({
            items: [
                { slug: "sup-a", code: "SUP-A", name: "Supplier A" },
                { slug: "sup-b", code: "SUP-B", name: "Supplier B" },
            ],
            total: 2,
            page: 1,
            take: 50,
            query: {},
        });
        itemOptionsMock.mockImplementation((params: { supplier_slug?: string }) => Promise.resolve({
            items: params.supplier_slug === "sup-b"
                ? [rmItem("rm-b")]
                : [rmItem("rm-a")],
            total: 1,
            page: 1,
            take: 50,
            query: params,
        }));
        render(<PurchaseOrderEditor />, { wrapper });

        await chooseCombobox(/^supplier$/i, /Supplier A/i);
        await waitFor(() => expect(itemOptionsMock.mock.calls.some(([params]) =>
            (params as { supplier_slug?: string }).supplier_slug === "sup-a",
        )).toBe(true));
        fireEvent.click(screen.getByRole("combobox", { name: /^item baris 1$/i }));

        expect(await screen.findByRole("option", { name: /RM A/i })).toBeDefined();
        expect(screen.queryByRole("option", { name: /RM B/i })).toBeNull();
    });

    test("clears an RM that is no longer compatible after changing supplier", async () => {
        listSuppliersMock.mockResolvedValue({
            items: [
                { slug: "sup-a", code: "SUP-A", name: "Supplier A" },
                { slug: "sup-b", code: "SUP-B", name: "Supplier B" },
            ],
            total: 2,
            page: 1,
            take: 50,
            query: {},
        });
        itemOptionsMock.mockImplementation((params: { supplier_slug?: string }) => Promise.resolve({
            items: params.supplier_slug === "sup-b"
                ? [rmItem("rm-b")]
                : [rmItem("rm-a")],
            total: 1,
            page: 1,
            take: 50,
            query: params,
        }));
        render(<PurchaseOrderEditor />, { wrapper });

        await chooseCombobox(/^supplier$/i, /Supplier A/i);
        await chooseCombobox(/^item baris 1$/i, /RM A/i);
        await chooseCombobox(/^supplier$/i, /Supplier B/i);

        await waitFor(() => expect(screen.queryByRole("checkbox", { name: /Sinkron harga master baris 1/i })).toBeNull());
        expect(screen.getByRole("combobox", { name: /^item baris 1$/i }).textContent).not.toMatch(/RM-A/i);
        expect(screen.queryByRole("checkbox", { name: /Sinkron harga master baris 1/i })).toBeNull();
    });

    test("keeps a compatible RM visible after changing supplier", async () => {
        listSuppliersMock.mockResolvedValue({
            items: [
                { slug: "sup-a", code: "SUP-A", name: "Supplier A" },
                { slug: "sup-b", code: "SUP-B", name: "Supplier B" },
            ],
            total: 2,
            page: 1,
            take: 50,
            query: {},
        });
        itemOptionsMock.mockImplementation((params: { supplier_slug?: string }) => Promise.resolve({
            items: [rmItem("rm-a")],
            total: 1,
            page: 1,
            take: 50,
            query: params,
        }));
        render(<PurchaseOrderEditor />, { wrapper });

        await chooseCombobox(/^supplier$/i, /Supplier A/i);
        await chooseCombobox(/^item baris 1$/i, /RM A/i);
        await chooseCombobox(/^supplier$/i, /Supplier B/i);

        await waitFor(() => expect(screen.getByRole("combobox", { name: /^item baris 1$/i }).textContent)
            .toMatch(/RM-A/));
    });

    test("retries only the supplier-filtered RM list after an error", async () => {
        let attempts = 0;
        itemOptionsMock.mockImplementation((params: { supplier_slug?: string }) => {
            if (params.supplier_slug === "sup-b") {
                attempts += 1;
                return Promise.reject(new Error("RM request failed"));
            }
            return Promise.resolve({
                items: [rmItem("rm-a")],
                total: 1,
                page: 1,
                take: 50,
                query: params,
            });
        });
        render(<RmRetryHarness />, { wrapper });
        await waitFor(() => expect(itemOptionsMock).toHaveBeenCalledWith(expect.objectContaining({ supplier_slug: "sup-b" })));
        await waitFor(() => expect(attempts).toBe(1));
        await waitFor(() => expect(screen.getByRole("combobox", { name: /^item baris 1$/i })).toHaveProperty("disabled", false));
        fireEvent.click(screen.getByRole("combobox", { name: /^item baris 1$/i }));
        const retry = await screen.findByText(/Gagal memuat data/i);
        expect(retry.tagName).toBe("BUTTON");
        itemOptionsMock.mockImplementation(() => Promise.resolve({
            items: [rmItem("rm-b")],
            total: 1,
            page: 1,
            take: 50,
            query: { supplier_slug: "sup-b" },
        }));
        fireEvent.click(retry);

        await waitFor(() => expect(itemOptionsMock.mock.calls.filter(([params]) =>
            (params as { supplier_slug?: string }).supplier_slug === "sup-b",
        )).toHaveLength(2));
        expect(screen.queryByText(/Missing queryFn/i)).toBeNull();
    });

    test("hides and blocks the existing RM until the new supplier query succeeds", async () => {
        let supplierBAttempts = 0;
        let supplierBShouldFail = true;
        listSuppliersMock.mockResolvedValue({
            items: [
                { slug: "sup-a", code: "SUP-A", name: "Supplier A" },
                { slug: "sup-b", code: "SUP-B", name: "Supplier B" },
            ],
            total: 2,
            page: 1,
            take: 50,
            query: {},
        });
        itemOptionsMock.mockImplementation((params: { supplier_slug?: string }) => {
            if (params.supplier_slug === "sup-b") {
                supplierBAttempts += 1;
                if (supplierBShouldFail) return Promise.reject(new Error("RM request failed"));
                return Promise.resolve({
                    items: [rmItem("rm-b", { master_price: 900, master_currency: "IDR" })],
                    total: 1,
                    page: 1,
                    take: 50,
                    query: params,
                });
            }
            return Promise.resolve({
                items: [rmItem("rm-a")],
                total: 1,
                page: 1,
                take: 50,
                query: params,
            });
        });
        render(<PurchaseOrderEditor />, { wrapper });

        await chooseCombobox(/^supplier$/i, /Supplier A/i);
        await chooseCombobox(/^item baris 1$/i, /RM A/i);
        const syncCheckbox = await screen.findByRole("checkbox", { name: /Sinkron harga master baris 1/i });
        fireEvent.click(syncCheckbox);
        // The save attempt below must fail only on the supplier query, so the line is otherwise complete.
        typeOrderedQty();
        typeUnitPrice(1);
        await chooseCombobox(/^supplier$/i, /Supplier B/i);

        await waitFor(() => expect(screen.getByRole("combobox", { name: /^item baris 1$/i }).textContent).not.toMatch(/RM-A/));
        await waitFor(() => expect(supplierBAttempts).toBe(1));
        expect(screen.queryByRole("checkbox", { name: /Sinkron harga master baris 1/i })).toBeNull();
        fireEvent.click(screen.getByRole("combobox", { name: /^item baris 1$/i }));
        const retry = await screen.findByText(/Gagal memuat data/i);
        expect(retry.tagName).toBe("BUTTON");
        fireEvent.click(screen.getByRole("button", { name: "Buat Draf" }));
        expect(createDraftMock).not.toHaveBeenCalled();
        supplierBShouldFail = false;
        fireEvent.click(retry);
        await waitFor(() => expect(supplierBAttempts).toBe(2));
        await waitFor(() => expect(screen.getByRole("combobox", { name: /^item baris 1$/i }).textContent).toMatch(/Pilih item/i));
        fireEvent.click(await screen.findByRole("option", { name: /RM B/i }));
        await waitFor(() => expect(screen.getByRole("combobox", { name: /^item baris 1$/i }).textContent).toMatch(/RM-B/));
        createDraftMock.mockResolvedValue({ slug: "po-1" });
        fireEvent.click(screen.getByRole("button", { name: "Buat Draf" }));
        await waitFor(() => expect(createDraftMock).toHaveBeenCalledTimes(1));
        expect((createDraftMock.mock.calls[0]![0] as { items: Array<{ item_id: string }> }).items[0]!.item_id).toBe(RM_IDS["rm-b"]);
    });

    test("removing a blocked line does not prevent submitting the remaining valid line", async () => {
        let resolveSupplierB: ((value: {
            items: Array<ReturnType<typeof rmItem>>;
            total: number;
            page: number;
            take: number;
            query: object;
        }) => void) | undefined;
        listSuppliersMock.mockResolvedValue({
            items: [
                { slug: "sup-a", code: "SUP-A", name: "Supplier A" },
                { slug: "sup-b", code: "SUP-B", name: "Supplier B" },
            ],
            total: 2,
            page: 1,
            take: 50,
            query: {},
        });
        itemOptionsMock.mockImplementation((params: { supplier_slug?: string }) => {
            if (params.supplier_slug === "sup-b") {
                return new Promise((resolve) => { resolveSupplierB = resolve; });
            }
            return Promise.resolve({
                items: [
                    rmItem("rm-a"),
                    rmItem("rm-b"),
                ],
                total: 2,
                page: 1,
                take: 50,
                query: params,
            });
        });
        render(<PurchaseOrderEditor />, { wrapper });

        await chooseCombobox(/^supplier$/i, /Supplier A/i);
        await chooseCombobox(/^item baris 1$/i, /RM A/i);
        typeOrderedQty();
        typeUnitPrice(1);
        fireEvent.click(screen.getByRole("button", { name: /tambah baris/i }));
        await chooseCombobox(/^item baris 2$/i, /RM B/i);
        await chooseCombobox(/^supplier$/i, /Supplier B/i);

        await waitFor(() => expect(resolveSupplierB).toBeDefined());
        fireEvent.click(screen.getByRole("button", { name: "Keluarkan baris 2" }));
        resolveSupplierB?.({
            items: [rmItem("rm-a")],
            total: 1,
            page: 1,
            take: 50,
            query: { supplier_slug: "sup-b" },
        });
        createDraftMock.mockResolvedValue({ slug: "po-1" });
        // The save is held while the new supplier's RM query settles; it goes through once the removed blocked line no longer holds it.
        // The hold is gone once the supplier B query has settled: the item combobox is disabled while that query loads.
        // Click once after that. A click loop is wrong here: the first accepted save turns the label "Buat Draf" into "Simpan Draf" (savedPo),
        // so a retry that looks the button up by its old name fails before it reaches the assertion.
        await waitFor(() => expect((screen.getByRole("combobox", { name: /^item baris 1$/i }) as HTMLButtonElement).disabled).toBe(false));
        fireEvent.click(screen.getByRole("button", { name: "Buat Draf" }));
        await waitFor(() => expect(createDraftMock).toHaveBeenCalledTimes(1));
        expect((createDraftMock.mock.calls[0]![0] as { items: Array<{ item_id: string }> }).items).toEqual([
            expect.objectContaining({ item_id: RM_IDS["rm-a"], unit_id: UNIT_KG }),
        ]);
    });

    test("the supplier-item-query error survives another field change while the supplier item list is pending", async () => {
        listSuppliersMock.mockResolvedValue({
            items: [{ slug: "sup-a", code: "SUP-A", name: "Supplier A" }, { slug: "sup-b", code: "SUP-B", name: "Supplier B" }],
            total: 2, page: 1, take: 50, query: {},
        });
        itemOptionsMock.mockImplementation((params: { supplier_slug?: string }) => {
            if (params.supplier_slug === "sup-b") return new Promise(() => {});
            return Promise.resolve({ items: [rmItem("rm-a")], total: 1, page: 1, take: 50, query: params });
        });
        render(<PurchaseOrderEditor />, { wrapper });

        await chooseCombobox(/^supplier$/i, /Supplier A/i);
        await chooseCombobox(/^item baris 1$/i, /RM A/i);
        await chooseCombobox(/^supplier$/i, /Supplier B/i);
        const message = "Tunggu daftar item supplier selesai dimuat sebelum menyimpan.";
        expect(await screen.findByText(message)).toBeDefined();

        // A change on another field must not re-validate this manual error away, not even for a moment: check after every tick.
        // The records list every removed node, also when the error comes back in the next commit of the same flush.
        let wasRemoved = false;
        const observer = new MutationObserver((records) => {
            for (const record of records) record.removedNodes.forEach((node) => { if (node.textContent?.includes(message)) wasRemoved = true; });
        });
        observer.observe(document.body, { childList: true, subtree: true, characterData: true });
        fireEvent.change(screen.getByLabelText("Catatan"), { target: { value: "Kirim pagi" } });
        expect(screen.queryByText(message)).not.toBeNull();
        for (let tick = 0; tick < 40; tick += 1) {
            await act(async () => { await Promise.resolve(); });
            expect(screen.queryByText(message)).not.toBeNull();
        }
        observer.disconnect();
        expect(wasRemoved).toBe(false);
    });

    test("a server error on one field survives a change on another field, and clears when its own field changes", async () => {
        createDraftMock.mockRejectedValueOnce(new ApiClientError(422, "Supplier belum terdaftar", {
            details: [{ path: ["items", 0, "sync_master_price"], message: "Supplier belum terdaftar untuk RM ini" }],
        }));
        render(<PurchaseOrderEditor />, { wrapper });
        await chooseCombobox(/^supplier$/i, /Supplier A/i);
        await chooseCombobox(/^item baris 1$/i, /RM A/i);
        fireEvent.click(await screen.findByRole("checkbox", { name: /Sinkron harga master baris 1/i }));
        typeOrderedQty();
        fireEvent.click(screen.getByRole("button", { name: "Buat Draf" }));
        const message = "Supplier belum terdaftar untuk RM ini";
        expect(await screen.findByText(message)).toBeDefined();

        // The schema cannot reproduce a server error: an unrelated change leaves it.
        fireEvent.change(screen.getAllByLabelText(/^qty pesan$/i)[0]!, { target: { value: "8" } });
        for (let tick = 0; tick < 40; tick += 1) {
            await act(async () => { await Promise.resolve(); });
            expect(screen.queryByText(message)).not.toBeNull();
        }

        // The user acts on the field itself: the error clears.
        fireEvent.click(screen.getByRole("checkbox", { name: /Sinkron harga master baris 1/i }));
        await waitFor(() => expect(screen.queryByText(message)).toBeNull());
    });

    test("does not show the previous supplier RM while the new supplier query is pending", async () => {
        let resolveSupplierB: ((value: {
            items: Array<ReturnType<typeof rmItem>>;
            total: number;
            page: number;
            take: number;
            query: object;
        }) => void) | undefined;
        listSuppliersMock.mockResolvedValue({
            items: [
                { slug: "sup-a", code: "SUP-A", name: "Supplier A" },
                { slug: "sup-b", code: "SUP-B", name: "Supplier B" },
            ],
            total: 2,
            page: 1,
            take: 50,
            query: {},
        });
        itemOptionsMock.mockImplementation((params: { supplier_slug?: string }) => {
            if (params.supplier_slug === "sup-b") {
                return new Promise((resolve) => { resolveSupplierB = resolve; });
            }
            return Promise.resolve({
                items: [rmItem("rm-a")],
                total: 1,
                page: 1,
                take: 50,
                query: params,
            });
        });
        render(<PurchaseOrderEditor />, { wrapper });

        await chooseCombobox(/^supplier$/i, /Supplier A/i);
        await chooseCombobox(/^item baris 1$/i, /RM A/i);
        await chooseCombobox(/^supplier$/i, /Supplier B/i);

        await waitFor(() => expect(itemOptionsMock.mock.calls.some(([params]) =>
            (params as { supplier_slug?: string }).supplier_slug === "sup-b",
        )).toBe(true));
        expect(screen.getByRole("combobox", { name: /^item baris 1$/i }).textContent).not.toMatch(/RM-A/i);
        expect(screen.queryByRole("checkbox", { name: /Sinkron harga master baris 1/i })).toBeNull();

        resolveSupplierB?.({
            items: [rmItem("rm-b")],
            total: 1,
            page: 1,
            take: 50,
            query: { supplier_slug: "sup-b" },
        });
    });

    test("clears the RM and sync flag when the supplier is cleared", async () => {
        render(<SupplierClearHarness />, { wrapper });

        const checkbox = await screen.findByRole("checkbox", { name: /Sinkron harga master baris 1/i });
        fireEvent.click(checkbox);
        fireEvent.click(screen.getByRole("button", { name: "Clear supplier" }));

        await waitFor(() => expect(screen.getByRole("combobox", { name: /^item baris 1$/i }).textContent)
            .toMatch(/Pilih item dari master data/i));
        expect(screen.queryByRole("checkbox", { name: /Sinkron harga master baris 1/i })).toBeNull();
        expect(screen.getByLabelText("sync value").textContent).toBe("false");
    });

    test("shows the saved supplier as text and allows selection in create mode", async () => {
        const initial: ResponsePurchaseOrderDTO = {
            ...WO_SINGLE_APPROVAL_FIELDS,
            slug: "po-edit-disabled",
            po_number: null,
            supplier: { slug: "sup-a", code: "SUP-A", name: "Supplier A" },
            category: "LOCAL",
            source: "MANUAL",
            status: "DRAFT",
            currency: "IDR",
            exchange_rate: 1,
            exchange_rate_date: null, exchange_rate_history_id: null, rate_locked: false,
            version: 1,
            po_date: new Date("2026-08-11T00:00:00.000Z"),
            expected_delivery_date: null,
            notes: null,
            total_amount: 0,
            total_amount_idr: 0, supplier_payable_amount: 0, supplier_payable_amount_idr: 0,
            subtotal_amount: 0,
            subtotal_amount_idr: 0,
            payment_status: "UNPAID",
            ordered_by: null,
            ordered_at: null,
            cancelled_by: null,
            cancelled_at: null,
            created_by: "a@test.local",
            updated_by: "a@test.local",
            created_at: new Date("2026-08-11T00:00:00.000Z"),
            updated_at: new Date("2026-08-11T00:00:00.000Z"),
            item_count: 1,
            ordered_qty: 0,
            net_received_qty: 0,
            missing_qty: 0,
            cancelled_qty: 0,
            open_qty: 0,
            items: [{
                slug: "item-1",
                ...RM_A_LINE_FIELDS,
                ordered_qty: 1,
                net_received_qty: 0,
                missing_qty: 0,
                cancelled_qty: 0,
                open_qty: 1,
                manual_qty: 1,
                unit_price: 1, unit_price_idr: 1,
                line_total: 1,
                line_total_idr: 1,
                expected_delivery_date: null,
                estimated_arrival_date: null,
                notes: null,
                override_reason: null,
                allocations: [],
            }],
            receipts: [],
            timeline: [],
        };

        const { unmount } = render(<PurchaseOrderEditor initial={initial} />, { wrapper });
        await waitFor(() => expect(listSuppliersMock).toHaveBeenCalled());
        expect(screen.queryByRole("combobox", { name: /^supplier$/i })).toBeNull();
        expect(screen.getByText("Supplier A")).toBeDefined();
        expect(screen.getByText("SUP-A")).toBeDefined();
        unmount();
        render(<PurchaseOrderEditor />, { wrapper });
        await waitFor(() => expect(listSuppliersMock).toHaveBeenCalledTimes(2));
        await waitFor(() => expect(screen.getByRole("combobox", { name: /^supplier$/i })).toHaveProperty("disabled", false));
    });

    test("keeps its selected RM available when reopening the same line picker", async () => {
        render(<PurchaseOrderEditor />, { wrapper });

        await chooseCombobox(/^item baris 1$/i, /RM A/i);
        fireEvent.click(screen.getByRole("button", { name: /tambah baris/i }));
        fireEvent.click(screen.getAllByRole("combobox", { name: /^item baris \d+$/i })[0]!);

        const rmAOption = await screen.findByRole("option", { name: /RM A/i });
        await screen.findByRole("option", { name: /RM B/i });
        fireEvent.click(rmAOption);

        expect(screen.getAllByRole("combobox", { name: /^item baris \d+$/i })[0]!.textContent).toMatch(/RM A/i);
    });

    test("searches supplier and RM masters beyond the initial 50 while retaining the selected options", async () => {
        listSuppliersMock.mockImplementation((params: { search?: string }) => Promise.resolve({
            items: params.search === "Supplier 51"
                ? [{ slug: "sup-51", code: "SUP-51", name: "Supplier 51", currency: "IDR" }]
                : [{ slug: "sup-a", code: "SUP-A", name: "Supplier A", currency: "IDR" }],
            total: 51, page: 1, take: 50, query: params,
        }));
        itemOptionsMock.mockImplementation((params: { search?: string }) => Promise.resolve({
            items: params.search === "RM 51"
                ? [rmItem("rm-51")]
                : [rmItem("rm-a")],
            total: 51, page: 1, take: 50, query: params,
        }));
        render(<PurchaseOrderEditor />, { wrapper });

        await chooseCombobox(/^supplier$/i, /Supplier A/i);
        fireEvent.click(screen.getByRole("combobox", { name: /^supplier$/i }));
        fireEvent.change(screen.getByPlaceholderText("Cari atau buat baru..."), { target: { value: "Supplier 51" } });
        await waitFor(() => expect(listSuppliersMock).toHaveBeenCalledWith(expect.objectContaining({ search: "Supplier 51", take: 50 })));
        expect(await screen.findByRole("option", { name: /Supplier A/i })).toBeDefined();
        expect(screen.getByRole("option", { name: /Supplier 51/i })).toBeDefined();

        await chooseCombobox(/^item baris 1$/i, /RM A/i);
        fireEvent.click(screen.getByRole("combobox", { name: /^item baris 1$/i }));
        fireEvent.change(screen.getByPlaceholderText("Cari atau buat baru..."), { target: { value: "RM 51" } });
        await waitFor(() => expect(itemOptionsMock).toHaveBeenCalledWith(expect.objectContaining({ search: "RM 51", take: 50 })));
        expect(await screen.findByRole("option", { name: /RM A/i })).toBeDefined();
        expect(screen.getByRole("option", { name: /RM 51/i })).toBeDefined();
    });

    test("removing the middle line preserves the remaining line values", async () => {
        render(<PurchaseOrderEditor />, { wrapper });

        await chooseCombobox(/^supplier$/i, /Supplier A/i);
        fireEvent.click(screen.getByRole("button", { name: /tambah baris/i }));
        fireEvent.click(screen.getByRole("button", { name: /tambah baris/i }));
        for (const [index, qty] of ["10", "20", "30"].entries()) {
            if (index < 2) {
                await chooseCombobox(
                    new RegExp(`^item baris ${index + 1}$`, "i"),
                    index === 0 ? /RM A/i : /RM B/i,
                );
            }
            fireEvent.change(screen.getAllByLabelText(/^qty pesan$/i)[index]!, { target: { value: qty } });
            fireEvent.change(screen.getAllByLabelText(/^harga(?: satuan| \/ kg)$/i)[index]!, { target: { value: "1000" } });
        }
        fireEvent.click(screen.getAllByRole("button", { name: /^keluarkan baris \d+$/i })[1]!);

        expect(screen.getAllByLabelText(/^qty pesan$/i).map((input) => (input as HTMLInputElement).value)).toEqual(["10", "30"]);
        expect(screen.queryByLabelText(/^manual qty$/i)).toBeNull();
    });

    test("a 409 on save blocks overwrite and lets the buyer reload before reapplying changes", async () => {
        const initial: ResponsePurchaseOrderDTO = {
            ...WO_SINGLE_APPROVAL_FIELDS,
            slug: "po-edit",
            po_number: null,
            supplier: { slug: "sup-a", code: "SUP-A", name: "Supplier A" },
            destination_warehouse: { slug: "warehouse-rm", name: "Gudang RM" },
            category: "LOCAL",
            source: "MANUAL",
            status: "DRAFT",
            currency: "IDR",
            exchange_rate: 1,
            exchange_rate_date: null, exchange_rate_history_id: null, rate_locked: false,
            version: 3,
            po_date: new Date("2026-08-11T00:00:00.000Z"),
            expected_delivery_date: null,
            notes: null,
            total_amount: 12500,
            total_amount_idr: 12500, supplier_payable_amount: 12500, supplier_payable_amount_idr: 12500,
            subtotal_amount: 12500,
            subtotal_amount_idr: 12500,
            payment_status: "UNPAID",
            ordered_by: null,
            ordered_at: null,
            cancelled_by: null,
            cancelled_at: null,
            created_by: "a@test.local",
            updated_by: "a@test.local",
            created_at: new Date("2026-08-11T00:00:00.000Z"),
            updated_at: new Date("2026-08-11T00:00:00.000Z"),
            item_count: 1,
            ordered_qty: 0,
            net_received_qty: 0,
            missing_qty: 0,
            cancelled_qty: 0,
            open_qty: 0,
            items: [{
                slug: "item-1",
                ...RM_A_LINE_FIELDS,
                ordered_qty: 10,
                net_received_qty: 0,
                missing_qty: 0,
                cancelled_qty: 0,
                open_qty: 10,
                manual_qty: 10,
                unit_price: 1250, unit_price_idr: 1250,
                line_total: 12500,
                line_total_idr: 12500,
                expected_delivery_date: null,
                estimated_arrival_date: null,
                notes: null,
                override_reason: null,
                allocations: [],
            }],
            receipts: [],
            timeline: [],
        };
        const fresh: ResponsePurchaseOrderDTO = { ...initial, version: 4, notes: "Diperbarui pengguna lain" };

        replaceDraftMock.mockRejectedValueOnce(new ApiClientError(409, "Versi PO sudah berubah", { code: "STALE_PURCHASE_ORDER_VERSION" }));
        detailMock.mockResolvedValue(fresh);

        render(<PurchaseOrderEditor initial={initial} />, { wrapper });

        fireEvent.click(screen.getByRole("button", { name: "Simpan Draf" }));
        await waitFor(() => expect(replaceDraftMock).toHaveBeenCalledTimes(1));
        expect(await screen.findByRole("alert")).toBeDefined();
        expect((screen.getByRole("button", { name: "Simpan Draf" }) as HTMLButtonElement).disabled).toBe(true);
        // PU1 T45 (ui.md → Manual PO page, Messages): the words of the stale-version Alert.
        expect(screen.getByText("Draft sudah diubah orang lain. Muat ulang untuk melihat versi terbaru.")).toBeDefined();

        fireEvent.click(screen.getByRole("button", { name: "Muat Ulang" }));
        await waitFor(() => expect(detailMock).toHaveBeenCalledWith("po-edit"));
        await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
        expect((screen.getByRole("button", { name: "Simpan Draf" }) as HTMLButtonElement).disabled).toBe(false);

        replaceDraftMock.mockResolvedValueOnce({ slug: "po-edit" });
        fireEvent.click(screen.getByRole("button", { name: "Simpan Draf" }));
        await waitFor(() => expect(replaceDraftMock).toHaveBeenCalledTimes(2));

        const [, secondBody] = replaceDraftMock.mock.calls[1] as [string, { expected_version: number }];
        expect(secondBody.expected_version).toBe(4);
    });

    test("ignores a conflict reload completion after the editor unmounts", async () => {
        const initial: ResponsePurchaseOrderDTO = {
            ...WO_SINGLE_APPROVAL_FIELDS,
            slug: "po-edit-unmount",
            po_number: null,
            supplier: { slug: "sup-a", code: "SUP-A", name: "Supplier A" },
            destination_warehouse: { slug: "warehouse-rm", name: "Gudang RM" },
            category: "LOCAL",
            source: "MANUAL",
            status: "DRAFT",
            currency: "IDR",
            exchange_rate: 1,
            exchange_rate_date: null, exchange_rate_history_id: null, rate_locked: false,
            version: 3,
            po_date: new Date("2026-08-11T00:00:00.000Z"),
            expected_delivery_date: null,
            notes: null,
            total_amount: 1000,
            total_amount_idr: 1000, supplier_payable_amount: 1000, supplier_payable_amount_idr: 1000,
            subtotal_amount: 1000,
            subtotal_amount_idr: 1000,
            payment_status: "UNPAID",
            ordered_by: null,
            ordered_at: null,
            cancelled_by: null,
            cancelled_at: null,
            created_by: "a@test.local",
            updated_by: "a@test.local",
            created_at: new Date("2026-08-11T00:00:00.000Z"),
            updated_at: new Date("2026-08-11T00:00:00.000Z"),
            item_count: 1,
            ordered_qty: 0,
            net_received_qty: 0,
            missing_qty: 0,
            cancelled_qty: 0,
            open_qty: 0,
            items: [{
                slug: "item-1",
                ...RM_A_LINE_FIELDS,
                ordered_qty: 10,
                net_received_qty: 0,
                missing_qty: 0,
                cancelled_qty: 0,
                open_qty: 10,
                manual_qty: 10,
                unit_price: 1000, unit_price_idr: 1000,
                line_total: 10000,
                line_total_idr: 10000,
                expected_delivery_date: null,
                estimated_arrival_date: null,
                notes: null,
                override_reason: null,
                allocations: [],
            }],
            receipts: [],
            timeline: [],
        };
        const latest = deferred<ResponsePurchaseOrderDTO>();
        const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
        replaceDraftMock.mockRejectedValueOnce(new ApiClientError(409, "Versi PO sudah berubah", { code: "STALE_PURCHASE_ORDER_VERSION" }));
        detailMock.mockReturnValue(latest.promise);
        const { unmount } = render(<PurchaseOrderEditor initial={initial} />, { wrapper });

        fireEvent.click(screen.getByRole("button", { name: "Simpan Draf" }));
        fireEvent.click(await screen.findByRole("button", { name: "Muat Ulang" }));
        unmount();
        latest.resolve({ ...initial, version: 4 });
        await latest.promise;

        expect(consoleError).not.toHaveBeenCalled();
        consoleError.mockRestore();
    });

    test("create 400 with a mixed mappable/unmappable issue surfaces both the field error and the global message", async () => {
        createDraftMock.mockRejectedValueOnce(new ApiClientError(400, "Validasi gagal", {
            details: [
                { path: ["items", 0, "override_reason"], message: "Catatan override harga wajib diisi" },
                { path: [], message: "Minimal satu item diperlukan" },
            ],
        }));
        render(<PurchaseOrderEditor />, { wrapper });

        await chooseCombobox(/^supplier$/i, /Supplier A/i);
        await chooseCombobox(/^item baris 1$/i, /RM A/i);
        fireEvent.change(screen.getByLabelText(/^qty pesan$/i), { target: { value: "10" } });
        fireEvent.change(screen.getByLabelText(/^harga(?: satuan| \/ kg)$/i), { target: { value: "1250" } });
        fireEvent.click(screen.getByRole("button", { name: "Buat Draf" }));

        expect(await screen.findByText("Catatan override harga wajib diisi")).toBeDefined();
        await waitFor(() => expect(setAtomMock).toHaveBeenCalledWith({ message: "Minimal satu item diperlukan" }));
    });

    // po-draft-idempotency BR11, AC10: a create has no version, so a 409 on create is a toast, never PoConflictNotice.
    test.each([
        {
            code: "IDEMPOTENCY_CONFLICT",
            serverMessage: "Idempotency key sudah dipakai untuk request lain",
            toast: "Draf PO belum disimpan karena penyimpanan sebelumnya memakai data yang berbeda. Periksa daftar Draf PO agar tidak ganda, lalu simpan lagi.",
        },
        {
            code: "WORK_ORDER_ALLOCATION_OVERFLOW",
            serverMessage: "Allocation exceeds the open Work Order quantity",
            toast: "Alokasi melebihi sisa Work Order yang disetujui. Kurangi alokasi, lalu simpan lagi.",
        },
        { code: "SOME_OTHER_CONFLICT", serverMessage: "Draf PO bentrok dengan data lain", toast: "Draf PO bentrok dengan data lain" },
    ])("create 409 $code shows an error toast and not the version-conflict notice", async ({ code, serverMessage, toast }) => {
        createDraftMock.mockRejectedValueOnce(new ApiClientError(409, serverMessage, { code }));
        render(<PurchaseOrderEditor />, { wrapper });

        await chooseCombobox(/^supplier$/i, /Supplier A/i);
        await chooseCombobox(/^item baris 1$/i, /RM A/i);
        fireEvent.change(screen.getByLabelText(/^qty pesan$/i), { target: { value: "10" } });
        fireEvent.change(screen.getByLabelText(/^harga(?: satuan| \/ kg)$/i), { target: { value: "1250" } });
        fireEvent.click(screen.getByRole("button", { name: "Buat Draf" }));

        await waitFor(() => expect(setAtomMock).toHaveBeenCalledWith({ message: toast }));
        expect(screen.queryByRole("button", { name: "Muat Ulang" })).toBeNull();
        expect(screen.queryByText(/Draft sudah diubah orang lain/)).toBeNull();
        expect((screen.getByRole("button", { name: "Buat Draf" }) as HTMLButtonElement).disabled).toBe(false);
    });

    test("create 422 with a missing supplier relation shows the checkbox error", async () => {
        createDraftMock.mockRejectedValueOnce(new ApiClientError(422, "Supplier belum terdaftar", {
            details: [{
                path: ["items", 0, "sync_master_price"],
                message: "Supplier belum terdaftar untuk RM ini",
            }],
        }));
        render(<PurchaseOrderEditor />, { wrapper });

        await chooseCombobox(/^supplier$/i, /Supplier A/i);
        await chooseCombobox(/^item baris 1$/i, /RM A/i);
        fireEvent.click(await screen.findByRole("checkbox", { name: /Sinkron harga master baris 1/i }));
        typeOrderedQty();
        fireEvent.click(screen.getByRole("button", { name: "Buat Draf" }));

        const errorMessage = await screen.findByText("Supplier belum terdaftar untuk RM ini");
        const checkbox = screen.getByRole("checkbox", { name: /Sinkron harga master baris 1/i });
        expect(checkbox.getAttribute("aria-invalid")).toBe("true");
        expect(checkbox.getAttribute("aria-describedby")).toEqual(expect.any(String));
        expect(document.getElementById(checkbox.getAttribute("aria-describedby")!)).toBe(errorMessage);
    });

    test("edit submit round-trips the header expected_delivery_date instead of dropping it", async () => {
        // Regression: an untouched header expected_delivery_date must survive
        // the edit round-trip — buildDefaultValues carries it into the form and
        // onSubmit spreads it back into the replace payload verbatim.
        replaceDraftMock.mockResolvedValue({ slug: "po-edit" });
        const initial: ResponsePurchaseOrderDTO = {
            ...WO_SINGLE_APPROVAL_FIELDS,
            slug: "po-edit-date",
            po_number: null,
            supplier: { slug: "sup-a", code: "SUP-A", name: "Supplier A" },
            destination_warehouse: { slug: "warehouse-rm", name: "Gudang RM" },
            category: "LOCAL",
            source: "MANUAL",
            status: "DRAFT",
            currency: "IDR",
            exchange_rate: 1,
            exchange_rate_date: null, exchange_rate_history_id: null, rate_locked: false,
            version: 2,
            po_date: new Date("2026-08-11T00:00:00.000Z"),
            expected_delivery_date: new Date("2026-09-01T00:00:00.000Z"),
            notes: null,
            total_amount: 1000,
            total_amount_idr: 1000, supplier_payable_amount: 1000, supplier_payable_amount_idr: 1000,
            subtotal_amount: 1000,
            subtotal_amount_idr: 1000,
            payment_status: "UNPAID",
            ordered_by: null,
            ordered_at: null,
            cancelled_by: null,
            cancelled_at: null,
            created_by: "a@test.local",
            updated_by: "a@test.local",
            created_at: new Date("2026-08-11T00:00:00.000Z"),
            updated_at: new Date("2026-08-11T00:00:00.000Z"),
            item_count: 1,
            ordered_qty: 0,
            net_received_qty: 0,
            missing_qty: 0,
            cancelled_qty: 0,
            open_qty: 0,
            items: [{
                slug: "item-1",
                ...RM_A_LINE_FIELDS,
                ordered_qty: 10,
                net_received_qty: 0,
                missing_qty: 0,
                cancelled_qty: 0,
                open_qty: 10,
                manual_qty: 10,
                unit_price: 1000, unit_price_idr: 1000,
                line_total: 10000,
                line_total_idr: 10000,
                expected_delivery_date: null,
                estimated_arrival_date: null,
                notes: null,
                override_reason: null,
                allocations: [],
            }],
            receipts: [],
            timeline: [],
        };

        render(<PurchaseOrderEditor initial={initial} />, { wrapper });

        fireEvent.click(screen.getByRole("button", { name: "Simpan Draf" }));
        await waitFor(() => expect(replaceDraftMock).toHaveBeenCalledTimes(1));

        const [, body] = replaceDraftMock.mock.calls[0] as [string, { expected_delivery_date?: Date | string | null; expected_version: number }];
        expect(body.expected_version).toBe(2);
        // zodResolver returns zDate as a native Date; apiFetch serializes it to
        // an ISO string before the request, so the wire payload is a string.
        const receivedDate = body.expected_delivery_date instanceof Date
            ? body.expected_delivery_date.toISOString()
            : body.expected_delivery_date;
        expect(receivedDate).toBe("2026-09-01T00:00:00.000Z");
    });

    test("create submit includes the header perkiraan pengiriman picked in the editor", async () => {
        // Regression: "Perkiraan Pengiriman" existed in the contract and detail
        // page but had no input in the create/edit form — the only way to set it
        // was a post-publication Amend. The draft form must accept it directly.
        createDraftMock.mockResolvedValue({ slug: "po-1" });
        render(<PurchaseOrderEditor />, { wrapper });

        await chooseCombobox(/^supplier$/i, /Supplier A/i);
        await chooseCombobox(/^item baris 1$/i, /RM A/i);
        fireEvent.change(screen.getAllByLabelText(/^qty pesan$/i)[0]!, { target: { value: "10" } });
        fireEvent.change(screen.getAllByLabelText(/^harga(?: satuan| \/ kg)$/i)[0]!, { target: { value: "1250" } });

        fireEvent.click(screen.getByRole("button", { name: "Perkiraan Pengiriman" }));
        // Pick day 15 of the picker's default (current) month — the picker has
        // no min-date, but the target must stay in the month it opens to
        // without navigation, so it can't be a hardcoded calendar date.
        const now = new Date();
        const targetDay = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-15`;
        // Check + click must happen in the same synchronous block: the popover
        // content can be re-flushed between a resolved waitFor and the next
        // statement, which would orphan the day-button reference.
        await waitFor(() => {
            const day = document.querySelector(`button[data-day="${targetDay}"]`);
            expect(day).not.toBeNull();
            fireEvent.click(day!);
        });

        fireEvent.click(screen.getByRole("button", { name: "Buat Draf" }));
        await waitFor(() => expect(createDraftMock).toHaveBeenCalledTimes(1));

        const [body] = createDraftMock.mock.calls[0] as [{ expected_delivery_date?: Date | string | null }];
        // zodResolver emits the parsed zDate as a native Date; apiFetch serializes
        // it to an ISO string on the wire. Compare calendar-day equality.
        const received = body.expected_delivery_date instanceof Date
            ? body.expected_delivery_date.toISOString().slice(0, 10)
            : body.expected_delivery_date;
        expect(received).toBe(targetDay);
    });

    test("clearing perkiraan pengiriman in edit sends an explicit null and does not preserve the old date", async () => {
        // BE semantics (po.service.ts replaceDraft): undefined = keep, null = clear.
        // The editor picker is clearable and onSubmit normalises an emptied value
        // to null, so the buyer can remove a previously-set date from a draft.
        replaceDraftMock.mockResolvedValue({ slug: "po-edit" });
        const initial: ResponsePurchaseOrderDTO = {
            ...WO_SINGLE_APPROVAL_FIELDS,
            slug: "po-edit-clear",
            po_number: null,
            supplier: { slug: "sup-a", code: "SUP-A", name: "Supplier A" },
            destination_warehouse: { slug: "warehouse-rm", name: "Gudang RM" },
            category: "LOCAL",
            source: "MANUAL",
            status: "DRAFT",
            currency: "IDR",
            exchange_rate: 1,
            exchange_rate_date: null, exchange_rate_history_id: null, rate_locked: false,
            version: 2,
            po_date: new Date("2026-08-11T00:00:00.000Z"),
            expected_delivery_date: new Date("2026-09-01T00:00:00.000Z"),
            notes: null,
            total_amount: 1000,
            total_amount_idr: 1000, supplier_payable_amount: 1000, supplier_payable_amount_idr: 1000,
            subtotal_amount: 1000,
            subtotal_amount_idr: 1000,
            payment_status: "UNPAID",
            ordered_by: null,
            ordered_at: null,
            cancelled_by: null,
            cancelled_at: null,
            created_by: "a@test.local",
            updated_by: "a@test.local",
            created_at: new Date("2026-08-11T00:00:00.000Z"),
            updated_at: new Date("2026-08-11T00:00:00.000Z"),
            item_count: 1,
            ordered_qty: 0,
            net_received_qty: 0,
            missing_qty: 0,
            cancelled_qty: 0,
            open_qty: 0,
            items: [{
                slug: "item-1",
                ...RM_A_LINE_FIELDS,
                ordered_qty: 10,
                net_received_qty: 0,
                missing_qty: 0,
                cancelled_qty: 0,
                open_qty: 10,
                manual_qty: 10,
                unit_price: 1000, unit_price_idr: 1000,
                line_total: 10000,
                line_total_idr: 10000,
                expected_delivery_date: null,
                estimated_arrival_date: null,
                notes: null,
                override_reason: null,
                allocations: [],
            }],
            receipts: [],
            timeline: [],
        };

        render(<PurchaseOrderEditor initial={initial} />, { wrapper });

        const clearButton = screen.getByRole("button", { name: "Hapus tanggal" });
        fireEvent.click(clearButton);

        fireEvent.click(screen.getByRole("button", { name: "Simpan Draf" }));
        await waitFor(() => expect(replaceDraftMock).toHaveBeenCalledTimes(1));

        const [, body] = replaceDraftMock.mock.calls[0] as [string, { expected_delivery_date?: Date | string | null }];
        // Explicit null tells the BE to overwrite the column — distinct from
        // dropping the key, which would let the old date silently survive.
        expect(body.expected_delivery_date).toBeNull();
    });

    test("prefills the USD rate from master, lets the buyer negotiate it, and sends the typed rate", async () => {
        listSuppliersMock.mockResolvedValue({
            items: [{ slug: "sup-usd", code: "SUP-USD", name: "Supplier USD", currency: "USD" }],
            total: 1,
            page: 1,
            take: 50,
            query: {},
        });
        render(<PurchaseOrderEditor />, { wrapper });

        await chooseCombobox(/^supplier$/i, /Supplier USD/i);
        const rateInput = await screen.findByRole("spinbutton", { name: /kurs kesepakatan/i });
        await waitFor(() => expect((rateInput as HTMLInputElement).value).toBe("16000"));
        expect(screen.getByText((_, element) => element?.textContent?.replace(/\u00a0/g, " ") === "Kurs master: 1 USD = Rp16.000 · 15/8/2026")).toBeDefined();

        await chooseCombobox(/^item baris 1$/i, /RM A/i);
        fireEvent.change(screen.getAllByLabelText(/^qty pesan$/i)[0]!, { target: { value: "10" } });
        fireEvent.change(screen.getAllByLabelText(/^harga(?: satuan| \/ kg)$/i)[0]!, { target: { value: "1000" } });
        fireEvent.change(rateInput, { target: { value: "15800" } });
        expect(await screen.findAllByText(/≈ rp\s?158\.000\.000/i)).toHaveLength(2);
        expect(screen.getByText(/berbeda dari kurs master/i)).toBeDefined();

        createDraftMock.mockResolvedValue({ slug: "po-usd" });
        fireEvent.click(screen.getByRole("button", { name: "Buat Draf" }));
        await waitFor(() => expect(createDraftMock).toHaveBeenCalledTimes(1));
        const [body] = createDraftMock.mock.calls[0] as [{ currency: string; exchange_rate: number; exchange_rate_date: Date }];
        expect(body.currency).toBe("USD");
        expect(body.exchange_rate).toBe(15800);
    });

    test("Pakai kurs master resets a negotiated rate", async () => {
        listSuppliersMock.mockResolvedValue({
            items: [{ slug: "sup-usd", code: "SUP-USD", name: "Supplier USD", currency: "USD" }],
            total: 1, page: 1, take: 50, query: {},
        });
        render(<PurchaseOrderEditor />, { wrapper });

        await chooseCombobox(/^supplier$/i, /Supplier USD/i);
        const rateInput = await screen.findByRole("spinbutton", { name: /kurs kesepakatan/i });
        await waitFor(() => expect((rateInput as HTMLInputElement).value).toBe("16000"));
        fireEvent.change(rateInput, { target: { value: "15800" } });
        fireEvent.click(screen.getByRole("button", { name: "Pakai kurs master" }));
        expect((rateInput as HTMLInputElement).value).toBe("16000");
    });

    test("editing a USD draft keeps its saved negotiated rate after master rates load", async () => {
        const base = buildPurchaseOrder({ currency: "USD" });
        const initial: ResponsePurchaseOrderDTO = {
            ...WO_SINGLE_APPROVAL_FIELDS,
            ...base, exchange_rate: 15800, exchange_rate_date: new Date("2026-08-10T00:00:00.000Z"),
            supplier: { ...base.supplier, slug: "sup-import", code: "SUP-I", name: "Supplier Import", currency: "USD" },
        };
        render(<PurchaseOrderEditor initial={initial} />, { wrapper });

        await waitFor(() => expect(getRatesMock).toHaveBeenCalled());
        const rateInput = await screen.findByRole("spinbutton", { name: /kurs kesepakatan/i });
        await screen.findByText((_, element) => element?.tagName === "P" && /^Kurs master: 1 USD/.test(element.textContent ?? ""));
        expect((rateInput as HTMLInputElement).value).toBe("15800");
        expect(screen.getByText(/berbeda dari kurs master/i)).toBeDefined();
    });

    test("a 409 reload that switches the draft to USD keeps its saved rate (Codex r1 B-F1)", async () => {
        const idr = buildPurchaseOrder({ currency: "IDR", itemLines: [RM_A_LINE_SEED] });
        const initial: ResponsePurchaseOrderDTO = { ...idr, slug: "po-reload", version: 2, destination_warehouse: { slug: "warehouse-rm", name: "Gudang RM" } };
        const fresh: ResponsePurchaseOrderDTO = { ...initial, version: 3, currency: "USD", exchange_rate: 15800, exchange_rate_date: new Date("2026-08-10T00:00:00.000Z") };
        replaceDraftMock.mockRejectedValueOnce(new ApiClientError(409, "Versi PO sudah berubah", { code: "STALE_PURCHASE_ORDER_VERSION" }));
        detailMock.mockResolvedValue(fresh);
        render(<PurchaseOrderEditor initial={initial} />, { wrapper });
        await waitFor(() => expect(getRatesMock).toHaveBeenCalled());
        fireEvent.click(screen.getByRole("button", { name: "Simpan Draf" }));
        fireEvent.click(await screen.findByRole("button", { name: "Muat Ulang" }));
        const rateInput = await screen.findByRole("spinbutton", { name: /kurs kesepakatan/i });
        await screen.findByText((_, element) => element?.tagName === "P" && /^Kurs master: 1 USD/.test(element.textContent ?? ""));
        expect((rateInput as HTMLInputElement).value).toBe("15800");
    });

    test("Pakai kurs master restores an emptied rate (Codex r1 B-F6)", async () => {
        listSuppliersMock.mockResolvedValue({
            items: [{ slug: "sup-usd", code: "SUP-USD", name: "Supplier USD", currency: "USD" }],
            total: 1, page: 1, take: 50, query: {},
        });
        render(<PurchaseOrderEditor />, { wrapper });
        await chooseCombobox(/^supplier$/i, /Supplier USD/i);
        const rateInput = await screen.findByRole("spinbutton", { name: /kurs kesepakatan/i });
        await waitFor(() => expect((rateInput as HTMLInputElement).value).toBe("16000"));
        fireEvent.change(rateInput, { target: { value: "" } });
        const reset = screen.getByRole("button", { name: "Pakai kurs master" });
        expect(reset).toHaveProperty("disabled", false);
        fireEvent.click(reset);
        expect((rateInput as HTMLInputElement).value).toBe("16000");
    });

    test("saves a foreign PO with a typed rate when the master rate is unavailable", async () => {
        listSuppliersMock.mockResolvedValue({
            items: [{ slug: "sup-usd", code: "SUP-USD", name: "Supplier USD", currency: "USD" }],
            total: 1, page: 1, take: 50, query: {},
        });
        getRatesMock.mockResolvedValue({
            id: "a4d25d16-9fd5-497f-8cd2-560291cdfb55",
            base: "IDR",
            rates: { USD: 0, CNY: 2200, EUR: 18000, JPY: 110 },
            fetched_at: new Date("2026-08-15T00:00:00.000Z"),
            stale: false,
        });
        render(<PurchaseOrderEditor />, { wrapper });

        await chooseCombobox(/^supplier$/i, /Supplier USD/i);
        expect(await screen.findByText("Kurs master untuk USD tidak tersedia. Isi kurs kesepakatan.")).toBeDefined();
        await chooseCombobox(/^item baris 1$/i, /RM A/i);
        fireEvent.change(screen.getByLabelText(/^qty pesan$/i), { target: { value: "10" } });
        fireEvent.change(screen.getByLabelText(/^harga(?: satuan| \/ kg)$/i), { target: { value: "1000" } });
        fireEvent.click(screen.getByRole("button", { name: "Buat Draf" }));
        expect(await screen.findByText("Kurs wajib diisi untuk supplier non-IDR")).toBeDefined();
        expect(createDraftMock).not.toHaveBeenCalled();

        createDraftMock.mockResolvedValue({ slug: "po-usd" });
        fireEvent.change(screen.getByRole("spinbutton", { name: /kurs kesepakatan/i }), { target: { value: "15900" } });
        fireEvent.click(screen.getByRole("button", { name: "Buat Draf" }));
        await waitFor(() => expect(createDraftMock).toHaveBeenCalledTimes(1));
        expect((createDraftMock.mock.calls[0] as [{ exchange_rate: number }])[0].exchange_rate).toBe(15900);
    });

    // S4-1 (BR6, BR10, BR12, BR15): the line names an item and a unit; the screen shows the rendered values (L217).
    describe("line on items and units (AC7, AC8, AC10, AC25, AC26)", () => {
        const unitSelect = () => screen.getByRole("combobox", { name: /^satuan/i });
        const chooseUnit = async (option: RegExp) => {
            fireEvent.click(unitSelect());
            fireEvent.click(await screen.findByRole("option", { name: option }));
        };
        const startShr10Line = async () => {
            itemOptionsMock.mockResolvedValue(itemOptionsOf([shr10Item]));
            render(<PurchaseOrderEditor />, { wrapper });
            await chooseCombobox(/^supplier$/i, /Supplier A/i);
            await chooseCombobox(/^item baris 1$/i, /SHR-10/i);
            await waitFor(() => expect(unitSelect().textContent).toContain("PCS"));
        };

        test("AC10: the picker reads the item options of the supplier, never the RM item list, and the line starts in the item unit", async () => {
            await startShr10Line();

            expect(itemOptionsMock).toHaveBeenCalledWith(expect.objectContaining({ supplier_slug: "sup-a", take: 50 }));
            expect(itemRmListMock).not.toHaveBeenCalled();
            expect(screen.getByRole("combobox", { name: /^item baris 1$/i }).textContent).toContain("SHR-10 - Sachet Shrink 10 (FG)");
            fireEvent.click(unitSelect());
            // BR6: the item unit first, then the conversion units with their factor.
            expect((await screen.findAllByRole("option")).map((option) => option.textContent)).toEqual(["PCS", "ROLL (= 500 PCS)"]);
        });

        test("AC10: the master price of the item unit fills the line, with its hint and the sync checkbox", async () => {
            await startShr10Line();

            await waitFor(() => expect((screen.getByLabelText(/^harga \/ pcs$/i) as HTMLInputElement).value).toBe("250"));
            expect(screen.getByText("Harga master: Rp250 / PCS")).toBeDefined();
            expect(screen.getByRole("checkbox", { name: /Sinkron harga master baris 1/i })).toBeDefined();
            expect(screen.queryByText(/= .* PCS$/)).toBeNull();
        });

        test("AC7: 3 ROLL at 100,000 shows the total 300,000 and '= 1.500 PCS', and the save sends the ROLL unit", async () => {
            createDraftMock.mockResolvedValue({ slug: "po-1" });
            await startShr10Line();

            await chooseUnit(/^ROLL/);
            await waitFor(() => expect(unitSelect().textContent).toContain("ROLL"));
            fireEvent.change(screen.getByLabelText(/^qty pesan$/i), { target: { value: "3" } });
            fireEvent.change(screen.getByLabelText(/^harga \/ roll$/i), { target: { value: "100000" } });

            expect(screen.getByText("= 1.500 PCS")).toBeDefined();
            expect(screen.getByText(/subtotal: rp\s?300\.000/i)).toBeDefined();
            expect(screen.getByText(/total po: rp\s?300\.000/i)).toBeDefined();
            fireEvent.click(screen.getByRole("button", { name: "Buat Draf" }));
            await waitFor(() => expect(createDraftMock).toHaveBeenCalledTimes(1));
            const [body] = createDraftMock.mock.calls[0] as [{ items: Array<Record<string, unknown>> }];
            expect(body.items[0]).toMatchObject({ item_id: ITEM_SHR10, unit_id: UNIT_ROLL, ordered_qty: 3, unit_price: 100000, sync_master_price: false });
            expect(body.items[0]).not.toHaveProperty("rm_slug");
        });

        test("AC25: in ROLL the master price per PCS is not filled, its hint and 'Sinkron harga master' are gone", async () => {
            await startShr10Line();
            await waitFor(() => expect((screen.getByLabelText(/^harga \/ pcs$/i) as HTMLInputElement).value).toBe("250"));

            await chooseUnit(/^ROLL/);

            await waitFor(() => expect((screen.getByLabelText(/^harga \/ roll$/i) as HTMLInputElement).value).toBe(""));
            expect(screen.queryByText(/^Harga master: /)).toBeNull();
            expect(screen.queryByRole("checkbox", { name: /Sinkron harga master/i })).toBeNull();
            expect(screen.getByText("Harga master hanya untuk satuan item (PCS).")).toBeDefined();
            // Back in the item unit the master price returns.
            await chooseUnit(/^PCS$/);
            await waitFor(() => expect((screen.getByLabelText(/^harga \/ pcs$/i) as HTMLInputElement).value).toBe("250"));
            expect(screen.getByRole("checkbox", { name: /Sinkron harga master baris 1/i })).toBeDefined();
        });

        test("AC25: a checked sync is reset when the line moves to ROLL", async () => {
            createDraftMock.mockResolvedValue({ slug: "po-1" });
            await startShr10Line();
            fireEvent.click(await screen.findByRole("checkbox", { name: /Sinkron harga master baris 1/i }));

            await chooseUnit(/^ROLL/);
            await waitFor(() => expect(screen.queryByRole("checkbox", { name: /Sinkron harga master/i })).toBeNull());
            fireEvent.change(screen.getByLabelText(/^qty pesan$/i), { target: { value: "3" } });
            fireEvent.change(screen.getByLabelText(/^harga \/ roll$/i), { target: { value: "100000" } });
            fireEvent.click(screen.getByRole("button", { name: "Buat Draf" }));

            await waitFor(() => expect(createDraftMock).toHaveBeenCalledTimes(1));
            expect((createDraftMock.mock.calls[0] as [{ items: Array<{ sync_master_price: boolean }> }])[0].items[0]!.sync_master_price).toBe(false);
        });

        test("AC8, AC26: a 422 on the unit (BR6) and on the quantity (BR15) shows on those fields, and the form keeps its values", async () => {
            createDraftMock.mockRejectedValueOnce(new ApiClientError(422, "Validasi gagal", {
                details: [
                    { path: ["items", 0, "unit_id"], message: "Satuan tidak ada di konversi item" },
                    { path: ["items", 0, "ordered_qty"], message: "1 PACK = 100/3 KG: qty harus utuh dalam satuan item" },
                ],
            }));
            await startShr10Line();
            fireEvent.change(screen.getByLabelText(/^qty pesan$/i), { target: { value: "1" } });
            fireEvent.click(screen.getByRole("button", { name: "Buat Draf" }));

            expect(await screen.findByText("Satuan tidak ada di konversi item")).toBeDefined();
            expect(screen.getByText("1 PACK = 100/3 KG: qty harus utuh dalam satuan item")).toBeDefined();
            expect((screen.getByLabelText(/^qty pesan$/i) as HTMLInputElement).value).toBe("1");
            expect(unitSelect().textContent).toContain("PCS");
        });

        test("BR7: the same item in a second unit is a second line; the same unit twice is a field error on the unit", async () => {
            await startShr10Line();
            fireEvent.change(screen.getByLabelText(/^qty pesan$/i), { target: { value: "1" } });
            fireEvent.click(screen.getByRole("button", { name: /tambah baris/i }));
            await chooseCombobox(/^item baris 2$/i, /SHR-10/i);
            await waitFor(() => expect(screen.getAllByRole("combobox", { name: /^satuan/i })[1]!.textContent).toContain("PCS"));
            fireEvent.change(screen.getAllByLabelText(/^qty pesan$/i)[1]!, { target: { value: "1" } });
            fireEvent.click(screen.getByRole("button", { name: "Buat Draf" }));

            expect(await screen.findByText("Item dengan satuan yang sama tidak boleh duplikat dalam satu PO")).toBeDefined();
            expect(createDraftMock).not.toHaveBeenCalled();
        });

        test("a stored line shows its item and unit and keeps them while the options load", async () => {
            itemOptionsMock.mockResolvedValue(itemOptionsOf([shr10Item]));
            const initial = buildPurchaseOrder({ itemLines: [{ slug: "poi-1", qty: 3, price: 100000 }] });
            render(<PurchaseOrderEditor initial={initial} />, { wrapper });

            await waitFor(() => expect(unitSelect().textContent).toContain("ROLL"));
            expect((screen.getByLabelText(/^qty pesan$/i) as HTMLInputElement).value).toBe("3");
            expect((screen.getByLabelText(/^harga \/ roll$/i) as HTMLInputElement).value).toBe("100000");
            expect(screen.getByText("= 1.500 PCS")).toBeDefined();
            expect(screen.getByRole("combobox", { name: /^item baris 1$/i }).textContent).toContain("SHR-10");
        });
    });

    test("approver correction state updates live after Terapkan in the main editor", async () => {
        const initial = buildPurchaseOrder({
            itemLines: [{ ...RM_A_LINE_SEED, price: 777 }],
            approvals: [{
                submission_no: 1, decision: "CORRECTION_REQUESTED", reason: "Qty kurang",
                corrections: [{
                    id: "c1", scope: "PO_ITEM", field: "ordered_qty", anchor_po_item_slug: "poi-rm-a", anchor_sort_order: null, anchor_label: "RM-A · RM A",
                    previous_value: 1, suggested_value: 3, reason: null, status: "OPEN", outcome: null, outcome_value: null, is_legacy: false,
                    addressed_at: null, created_at: new Date("2026-10-02T00:00:00.000Z"),
                }],
            }],
        });
        render(<PurchaseOrderEditor initial={initial} />, { wrapper });

        expect(await screen.findByText("1 belum sesuai")).toBeDefined();
        const [apply] = screen.getAllByRole("button", { name: "Terapkan" });
        if (!apply) throw new Error("Terapkan button missing");
        fireEvent.click(apply);

        expect(await screen.findByText("Semua sesuai")).toBeDefined();
        expect(screen.getByText("Sesuai usulan approver")).toBeDefined();

        // Editing back to the old value must bring the pending state back, repeatedly.
        const qty = screen.getByLabelText(/^qty pesan$/i);
        fireEvent.change(qty, { target: { value: "1" } });
        expect(await screen.findByText("1 belum sesuai")).toBeDefined();
        fireEvent.change(qty, { target: { value: "3" } });
        expect(await screen.findByText("Semua sesuai")).toBeDefined();
        fireEvent.change(qty, { target: { value: "2" } });
        expect(await screen.findByText("1 belum sesuai")).toBeDefined();
    });
});
