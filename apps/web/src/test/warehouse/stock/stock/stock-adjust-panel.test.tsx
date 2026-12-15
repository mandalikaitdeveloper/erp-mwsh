/** @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider, onlineManager } from "@tanstack/react-query";
import { getDefaultStore } from "jotai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ResponseItemStockItemDTO } from "@erp/shared/warehouse/stock/stock/stock.schema";
import { ApiClientError, ApiOutcomeUnknownError } from "@/lib/api";
import { PERMISSIONS } from "@/shared/permissions";
import { notificationAtom } from "@/shared/store";
import { useCommandAttemptSlot } from "@/hooks/use-command-attempt-slot";
import { StockAdjustPanel, type StockAdjustPanelProps } from "@/features/warehouse/stock/stock/components/stock-adjust-panel";
import type { ItemStockAdjustCommand } from "@/features/warehouse/stock/stock/stock.schema";
import type { ItemStockAdjustTarget } from "@/features/warehouse/stock/stock/use.stock";
import { ITEM_STOCK_QUERY_ROOT } from "@/features/warehouse/stock/stock/stock.queries";
import { currentUserAtom } from "@/features/auth/auth.store";

// The panel reads its write through the outcome layer; the service is replaced, so each test checks what the panel
// sends and shows. The attempt slot is owned by a host, as the list screen owns it.
const hooks = vi.hoisted(() => ({
    adjust: vi.fn(),
    locations: [] as Array<{ slug: string; name: string }>,
    locationArgs: [] as unknown[][],
    locationsLoading: false,
    locationsError: false,
    refetchLocations: vi.fn(),
    blocked: false,
    granted: new Set<string>(),
}));

// The panel reads the write key of its type (FS01). The test sets the keys the user holds.
vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({ has: (key: string) => hooks.granted.has(key) }),
}));

vi.mock("@/features/warehouse/stock/stock/stock.service", async (importOriginal) => ({
    ...(await importOriginal<object>()),
    adjust: hooks.adjust,
}));

vi.mock("@/features/warehouse/stock/stock/use.stock", async (importOriginal) => ({
    ...(await importOriginal<object>()),
    useItemStockLocations: (...args: unknown[]) => ({
        data: (hooks.locationArgs.push(args), { locations: hooks.locations }),
        isLoading: hooks.locationsLoading,
        isError: hooks.locationsError,
        refetch: hooks.refetchLocations,
    }),
}));

// The panel guards in-app navigation with the router blocker. The test sets whether the blocker holds a navigation.
vi.mock("@tanstack/react-router", async (importOriginal) => ({
    ...(await importOriginal<object>()),
    useBlocker: () => ({ status: hooks.blocked ? "blocked" : "idle", proceed: () => undefined, reset: () => undefined }),
}));

// The command list of SelectForm (cmdk) needs ResizeObserver, which jsdom lacks (same stub as the other UI tests).
class ResizeObserverMock {
    observe() {}
    unobserve() {}
    disconnect() {}
}
globalThis.ResizeObserver = ResizeObserverMock;
// The option list of cmdk calls scrollIntoView when it opens; jsdom has no such method.
Element.prototype.scrollIntoView = vi.fn();

const SBY = { slug: "gfg-sby", name: "Gudang Surabaya" };
const PRD = { slug: "grm-prd", name: "Gudang Produksi RM" };
const UNCERTAIN_TITLE = "Status penyimpanan belum pasti";
const UNCERTAIN_CLOSE_TITLE = "Tutup tanpa memastikan status?";
const DISCARD_TITLE = "Buang perubahan?";

// The item id is a UUID on the wire (the shared request schema), so each fixture item has a fixed UUID.
const ID_GOR_30 = "00000000-0000-4000-8000-000000000001";
const ID_FO_AAA = "00000000-0000-4000-8000-000000000002";
const ID_GB_2 = "00000000-0000-4000-8000-000000000003";

function itemRow(item_id: string, sku: string, name: string): ResponseItemStockItemDTO {
    return { item_id, sku, name, balances: [], good_qty: 0, hold_qty: 0, reject_qty: 0, total_qty: 0 };
}

const FG = itemRow(ID_GOR_30, "GOR-30", "GORGEOUS 30ML");
const RM = itemRow(ID_FO_AAA, "FO-AAA", "Fragrance AAA");
const RM_GB2 = itemRow(ID_GB_2, "GB-2", "Botol Kaca");

type HostProps = Omit<StockAdjustPanelProps, "slot">;

/** The list screen owns the slot in the app. The host owns one for the panel under test. */
function Host(props: HostProps) {
    const slot = useCommandAttemptSlot<ItemStockAdjustCommand, string | null, ItemStockAdjustTarget>();
    return <StockAdjustPanel {...props} slot={slot} />;
}

function newClient(): QueryClient {
    return new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
}

function renderPanel(row: ResponseItemStockItemDTO, type: "fg" | "rm", client: QueryClient = newClient()) {
    const onClose = vi.fn();
    const onRefreshResult = vi.fn();
    render(
        <QueryClientProvider client={client}>
            <Host type={type} row={row} onClose={onClose} onRefreshResult={onRefreshResult} />
        </QueryClientProvider>,
    );
    return { onClose, onRefreshResult };
}

function trigger(id: string): HTMLElement {
    const element = document.getElementById(id);
    if (!element) throw new Error(`No select trigger with id ${id}`);
    return element;
}

/** Opens a SelectForm by its field name and picks the option with this text. */
function choose(fieldName: string, optionText: string) {
    fireEvent.click(trigger(fieldName));
    fireEvent.click(screen.getByRole("option", { name: optionText }));
}

// The field error of InputForm is a role=alert line in the same wrapper as the Qty input.
function expectRefusalAtQty(alert: HTMLElement, message: string) {
    expect(alert.textContent).toBe(message);
    expect(alert.parentElement?.contains(screen.getByLabelText(/^Qty/))).toBe(true);
}

// The required mark adds "*" to the label text, so the field names match by prefix.
function fill(qtyText: string, reason = "Adjust") {
    fireEvent.change(screen.getByLabelText(/^Qty/), { target: { value: qtyText } });
    fireEvent.change(screen.getByLabelText(/^Alasan/), { target: { value: reason } });
}

function save() {
    fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
}

/** The body of one service call: the service takes (type, body, isCurrent). */
function bodyOf(call: number) {
    return hooks.adjust.mock.calls[call]?.[1];
}

/**
 * Lets the pending form handlers finish before a second click or an assertion on a missing call. The wait runs inside
 * act, so the state and the effects that a refused send sets off (the slot is freed in an effect) are flushed first.
 */
async function settle() {
    await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 20));
    });
}

/** A lost answer of the first send: the form turns uncertain. */
function loseFirstAnswer() {
    hooks.adjust.mockRejectedValueOnce(new ApiOutcomeUnknownError("network", new TypeError("fetch failed")));
}

// The cached Daftar read of a type, as the list screen holds it. "Periksa Data" and the refresh after a commit refetch
// it. `hang` keeps that refetch running, `fail` makes it fail.
const readGate = { hang: false, fail: false };

function seedItemStockRead(client: QueryClient, type: "fg" | "rm") {
    const queryKey = [ITEM_STOCK_QUERY_ROOT, "", type, "list", {}];
    // The query needs its fetch function for the refetch, and data: a query without data counts as disabled (not fetched).
    client.getQueryCache().build(client, {
        queryKey,
        queryFn: () => {
            if (readGate.hang) return new Promise<never>(() => undefined);
            if (readGate.fail) return Promise.reject(new Error("Gagal memuat"));
            return Promise.resolve("ok");
        },
    });
    client.setQueryData(queryKey, "ok");
}

beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-15T03:00:00+07:00"));
    readGate.hang = false;
    readGate.fail = false;
    hooks.adjust.mockReset();
    hooks.adjust.mockResolvedValue({ replayed: false });
    hooks.refetchLocations.mockReset();
    hooks.locations = [SBY, PRD];
    hooks.locationArgs = [];
    hooks.locationsLoading = false;
    hooks.locationsError = false;
    hooks.blocked = false;
    hooks.granted = new Set([PERMISSIONS.warehouse.itemStockFgWrite, PERMISSIONS.warehouse.itemStockRmWrite]);
});

afterEach(() => {
    cleanup();
    vi.useRealTimers();
    getDefaultStore().set(currentUserAtom, null);
    onlineManager.setOnline(true);
});

describe("stock adjust panel: Gudang QC stays out of the picker (AC64, BR50)", () => {
    it.each(["fg", "rm"] as const)("reads the %s Warehouse lookup without purpose=disposal", (type) => {
        renderPanel(type === "fg" ? FG : RM, type);
        expect(hooks.locationArgs.length).toBeGreaterThan(0);
        for (const args of hooks.locationArgs) expect(args).toEqual([type]);
    });
});

describe("stock adjust panel: the quantity and the request (AC2, AC3, AC4)", () => {
    it("AC2: offers no HOLD choice and only the modes IN and OUT", () => {
        renderPanel(FG, "fg");
        expect(screen.queryByText(/HOLD/)).toBeNull();
        expect(document.getElementById("condition")).toBeNull();
        fireEvent.click(trigger("mode"));
        expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual(["IN", "OUT"]);
    });

    it("AC2: sends the exact request body without a condition field", async () => {
        renderPanel(FG, "fg");
        choose("location_slug", SBY.name);
        fill("2");
        save();
        await waitFor(() => expect(hooks.adjust).toHaveBeenCalledTimes(1));
        expect(bodyOf(0)).toEqual({
            item_id: ID_GOR_30,
            location_slug: "gfg-sby",
            mode: "IN",
            qty: 2,
            reason: "Adjust",
            idempotency_key: expect.stringMatching(/^[0-9a-f-]{36}$/),
        });
        expect(bodyOf(0)).not.toHaveProperty("stock_condition");
        expect(bodyOf(0)).not.toHaveProperty("period_month");
    });

    it("AC3: saves an RM quantity of 2,50 as 2.5", async () => {
        renderPanel(RM, "rm");
        choose("location_slug", SBY.name);
        fill("2,50");
        save();
        await waitFor(() => expect(hooks.adjust).toHaveBeenCalledTimes(1));
        expect(bodyOf(0).qty).toBe(2.5);
    });

    it("AC3: refuses an FG quantity of 2,5 at the Qty field and sends nothing", async () => {
        renderPanel(FG, "fg");
        choose("location_slug", SBY.name);
        fill("2,5");
        save();
        expect(await screen.findByText("Qty FG harus bilangan bulat")).toBeTruthy();
        await settle();
        expect(hooks.adjust).not.toHaveBeenCalled();
    });

    it("AC4: a saved IN 5 closes the panel once and shows the success toast of the type", async () => {
        const { onClose } = renderPanel(RM, "rm");
        choose("location_slug", PRD.name);
        fill("5");
        save();
        await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
        expect(bodyOf(0)).toMatchObject({ item_id: ID_FO_AAA, location_slug: "grm-prd", mode: "IN", qty: 5, reason: "Adjust" });
        expect(getDefaultStore().get(notificationAtom)).toEqual({ title: "Adjust Stok RM Item", message: "Stok RM item diadjust" });
    });
});

describe("stock adjust panel: the server refusal on the Qty field (AC5, AC6)", () => {
    it("AC5: OUT 6 against 4 shows STOCK_INSUFFICIENT with the numbers of the response at the Qty field", async () => {
        hooks.adjust.mockRejectedValueOnce(new ApiClientError(
            400,
            "Saldo GOOD di gudang ini 4. Jumlah 6 melebihi saldo itu.",
            { code: "STOCK_INSUFFICIENT", details: [{ on_hand_qty: 10, reserved_qty: 6, available_qty: 4 }] },
        ));
        renderPanel(FG, "fg");
        choose("location_slug", SBY.name);
        fireEvent.click(trigger("mode"));
        fireEvent.click(screen.getByRole("option", { name: "OUT" }));
        fill("6");
        save();
        const message = "Melebihi stok tersedia (Tersedia: 4)";
        expectRefusalAtQty(await screen.findByRole("alert"), message);
    });

    it("AC6: OUT 11 against 10 shows the refusal at the same Qty field", async () => {
        const message = "Melebihi stok tersedia (Tersedia: 2)";
        hooks.adjust.mockRejectedValueOnce(new ApiClientError(400, "Stok kurang", { code: "STOCK_INSUFFICIENT" }));
        renderPanel({ ...FG, balances: [{ location_slug: SBY.slug, good_qty: 10, hold_qty: 0, reject_qty: 0, total_qty: 10, good_available_qty: 2 }] }, "fg");
        choose("location_slug", SBY.name);
        fireEvent.click(trigger("mode"));
        fireEvent.click(screen.getByRole("option", { name: "OUT" }));
        fill("11");
        save();
        expectRefusalAtQty(await screen.findByRole("alert"), message);
    });
});

describe("stock adjust panel: the write key (FS01)", () => {
    it("hides Simpan from a user without the write key of the type", () => {
        hooks.granted = new Set([PERMISSIONS.warehouse.itemStockFgRead]);
        renderPanel(FG, "fg");
        expect(screen.queryByRole("button", { name: "Simpan" })).toBeNull();
    });

    it("refuses a submit from a user without the write key, so no request leaves the panel", async () => {
        hooks.granted = new Set([PERMISSIONS.warehouse.itemStockFgRead]);
        renderPanel(FG, "fg");
        choose("location_slug", SBY.name);
        fill("2");
        fireEvent.submit(screen.getByLabelText(/^Qty/).closest("form") as HTMLFormElement);
        await settle();
        expect(hooks.adjust).not.toHaveBeenCalled();
    });

    it("checks the write key of the type: the FG key does not allow an RM save", async () => {
        hooks.granted = new Set([PERMISSIONS.warehouse.itemStockFgWrite]);
        renderPanel(RM, "rm");
        expect(screen.queryByRole("button", { name: "Simpan" })).toBeNull();
    });
});

describe("stock adjust panel: no month, the Warehouses and the close (AC4, AC16, AC27)", () => {
    it("AC4: has the fields Item, Lokasi, Mode, Qty, and Alasan only, with no Bulan field and no past-month warning", () => {
        renderPanel(FG, "fg");
        expect(document.getElementById("period_month")).toBeNull();
        expect(screen.queryByText(/^Bulan/)).toBeNull();
        expect(screen.queryByText(/Bulan ini sudah lewat/)).toBeNull();
        expect(screen.getByText("GOR-30 — GORGEOUS 30ML")).toBeTruthy();
        expect(document.getElementById("location_slug")).not.toBeNull();
        expect(document.getElementById("mode")).not.toBeNull();
        expect(screen.getByLabelText(/^Qty/)).toBeTruthy();
        expect(screen.getByLabelText(/^Alasan/)).toBeTruthy();
    });

    it("AC16: offers only the Warehouses that the read returns (no QC, no Dalam Perjalanan)", () => {
        renderPanel(FG, "fg");
        fireEvent.click(trigger("location_slug"));
        expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual([SBY.name, PRD.name]);
        expect(screen.queryByRole("option", { name: /QC|Dalam Perjalanan/ })).toBeNull();
    });

    it("AC16: RM item GB-2 IN 100 at gfg-sby saves", async () => {
        renderPanel(RM_GB2, "rm");
        choose("location_slug", SBY.name);
        fill("100");
        save();
        await waitFor(() => expect(hooks.adjust).toHaveBeenCalledTimes(1));
        expect(bodyOf(0)).toMatchObject({ item_id: ID_GB_2, location_slug: "gfg-sby", mode: "IN", qty: 100 });
    });

    it("AC16: Enter in the Qty field saves, because Simpan is the submit button of the Qty form", () => {
        renderPanel(RM_GB2, "rm");
        const form = screen.getByLabelText(/^Qty/).closest("form") as HTMLFormElement;
        const save = screen.getByRole("button", { name: "Simpan" });
        expect(form.contains(save)).toBe(true);
        expect(save.getAttribute("type")).toBe("submit");
    });

    it("AC16: the first focus goes to Qty", () => {
        renderPanel(RM_GB2, "rm");
        expect(document.activeElement).toBe(screen.getByLabelText(/^Qty/));
    });

    it("AC16: a close with changes asks Buang perubahan? before it closes", async () => {
        const { onClose } = renderPanel(RM_GB2, "rm");
        fill("3");
        fireEvent.click(screen.getByRole("button", { name: "Batal" }));
        expect(await screen.findByText(DISCARD_TITLE)).toBeTruthy();
        expect(onClose).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole("button", { name: "Buang" }));
        expect(onClose).toHaveBeenCalledTimes(1);
    });

    it("AC16: a close without changes closes at once", () => {
        const { onClose } = renderPanel(RM_GB2, "rm");
        fireEvent.click(screen.getByRole("button", { name: "Batal" }));
        expect(onClose).toHaveBeenCalledTimes(1);
        expect(screen.queryByText(DISCARD_TITLE)).toBeNull();
    });
});

describe("stock adjust panel: the form states of the lookups and the fields (FF06, FD03, DS-O04, FU04)", () => {
    it("FD03: a missing Lokasi shows its message at the field and sends nothing", async () => {
        renderPanel(FG, "fg");
        fill("2");
        save();
        expect(await screen.findByText("Pilih lokasi.")).toBeTruthy();
        await settle();
        expect(hooks.adjust).not.toHaveBeenCalled();
    });

    it("FF06: a server 422 on location_slug shows its message at the Lokasi field", async () => {
        hooks.adjust.mockRejectedValueOnce(new ApiClientError(422, "Data tidak valid", {
            code: "VALIDATION_ERROR",
            details: [{ path: ["location_slug"], message: "Gudang tidak valid untuk stok item" }],
        }));
        renderPanel(FG, "fg");
        choose("location_slug", SBY.name);
        fill("2");
        save();
        const message = await screen.findByText("Gudang tidak valid untuk stok item");
        expect(message.parentElement?.contains(document.getElementById("location_slug"))).toBe(true);
    });

    it("FF06: a server issue on a field the panel does not show goes to the message line", async () => {
        hooks.adjust.mockRejectedValueOnce(new ApiClientError(422, "Data tidak valid", {
            code: "VALIDATION_ERROR",
            details: [{ path: ["item_id"], message: "Item tidak valid" }],
        }));
        renderPanel(FG, "fg");
        choose("location_slug", SBY.name);
        fill("2");
        save();
        expect(await screen.findByText("Item tidak valid")).toBeTruthy();
    });

    it("DS-O04: the form has no native validation, so the Zod messages of the fields show", () => {
        renderPanel(FG, "fg");
        const form = screen.getByLabelText(/^Qty/).closest("form") as HTMLFormElement;
        expect(form.noValidate).toBe(true);
    });

    it("FU04: while the Warehouses load, Simpan is disabled", () => {
        hooks.locationsLoading = true;
        renderPanel(FG, "fg");
        expect((screen.getByRole("button", { name: "Simpan" }) as HTMLButtonElement).disabled).toBe(true);
    });

    it("FU04: a failed Warehouse read shows Coba Lagi, which reads the Warehouses again", () => {
        hooks.locationsError = true;
        renderPanel(FG, "fg");
        fireEvent.click(screen.getByRole("button", { name: "Coba Lagi" }));
        expect(hooks.refetchLocations).toHaveBeenCalledTimes(1);
    });
});

describe("stock adjust panel: double submit and the idempotency key (AC10, AC27, FS10, FS12)", () => {
    it("shows the server rate limit message after a resend", async () => {
        loseFirstAnswer();
        const message = "Terlalu banyak permintaan dari server.";
        hooks.adjust.mockRejectedValueOnce(new ApiClientError(429, message, { code: "RATE_LIMITED" }));
        renderPanel(FG, "fg");
        choose("location_slug", SBY.name);
        fill("2");
        save();
        expect(await screen.findByText(UNCERTAIN_TITLE)).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));
        expect(await screen.findByText(message)).toBeTruthy();
    });
    it("AC10: a double click sends one request", async () => {
        hooks.adjust.mockReturnValue(new Promise(() => undefined));
        renderPanel(FG, "fg");
        choose("location_slug", SBY.name);
        fill("2");
        save();
        save();
        await waitFor(() => expect(hooks.adjust).toHaveBeenCalled());
        await settle();
        expect(hooks.adjust).toHaveBeenCalledTimes(1);
    });

    it("AC10: a retry after a lost answer reuses the key and the payload, and offers Periksa Data first", async () => {
        loseFirstAnswer();
        renderPanel(FG, "fg");
        choose("location_slug", SBY.name);
        fill("2");
        save();
        expect(await screen.findByText(UNCERTAIN_TITLE)).toBeTruthy();
        expect(screen.getByRole("button", { name: "Periksa Data" })).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));
        await waitFor(() => expect(hooks.adjust).toHaveBeenCalledTimes(2));
        expect(hooks.adjust.mock.calls[1]).toEqual(["fg", bodyOf(0), expect.any(Function)]);
        expect(bodyOf(1)).toEqual(bodyOf(0));
        expect(bodyOf(1).idempotency_key).toMatch(/^[0-9a-f-]{36}$/);
    });

    it("AC10: Periksa Data reads the data again and closes the panel, so the row shows its stock", async () => {
        loseFirstAnswer();
        const { onClose } = renderPanel(FG, "fg");
        choose("location_slug", SBY.name);
        fill("2");
        save();
        expect(await screen.findByText(UNCERTAIN_TITLE)).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "Periksa Data" }));
        await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
        expect(hooks.adjust).toHaveBeenCalledTimes(1);
    });

    it("FS10: keeps the key while the payload is unchanged, and makes a new key when a refused payload changes", async () => {
        // Two refusals with different texts: the second text shows that the second refusal reached the sheet.
        hooks.adjust
            .mockRejectedValueOnce(new ApiClientError(400, "Qty tidak valid.", { code: "VALIDATION_FAILED" }))
            .mockRejectedValueOnce(new ApiClientError(400, "Qty tidak valid. Coba lagi.", { code: "VALIDATION_FAILED" }));
        renderPanel(FG, "fg");
        choose("location_slug", SBY.name);
        fill("2");
        save();
        expect(await screen.findByText("Qty tidak valid.")).toBeTruthy();
        // The sheet frees the slot in an effect after it shows the refusal: wait for that effect before the next submit.
        await settle();
        save();
        expect(await screen.findByText("Qty tidak valid. Coba lagi.")).toBeTruthy();
        await settle();
        fill("3");
        save();
        await waitFor(() => expect(hooks.adjust).toHaveBeenCalledTimes(3));
        const keys = hooks.adjust.mock.calls.map((call) => call[1].idempotency_key);
        expect(keys[1]).toBe(keys[0]);
        expect(keys[2]).not.toBe(keys[0]);
    });

    it("FS10: a 409 IDEMPOTENCY_CONFLICT shows the server text and renews the key on the next submit", async () => {
        const message = "Kunci idempotensi sudah dipakai untuk data lain.";
        hooks.adjust.mockRejectedValueOnce(new ApiClientError(409, message, { code: "IDEMPOTENCY_CONFLICT" }));
        renderPanel(FG, "fg");
        choose("location_slug", SBY.name);
        fill("2");
        save();
        expect(await screen.findByText(message)).toBeTruthy();
        save();
        await waitFor(() => expect(hooks.adjust).toHaveBeenCalledTimes(2));
        expect(bodyOf(1).idempotency_key).not.toBe(bodyOf(0).idempotency_key);
    });

    it("AC27: an RM item adjusts at an FG-type Warehouse", async () => {
        renderPanel(RM, "rm");
        choose("location_slug", SBY.name);
        fill("5");
        save();
        await waitFor(() => expect(hooks.adjust).toHaveBeenCalledTimes(1));
        expect(bodyOf(0)).toMatchObject({ item_id: ID_FO_AAA, location_slug: "gfg-sby", qty: 5 });
    });

    it("DS-M07: a navigation away from an uncertain panel asks with the uncertain text, not Buang perubahan?", async () => {
        // The router holds the navigation when the lost answer arrives: the blocker opens with the uncertain state.
        hooks.adjust.mockImplementationOnce(() => {
            hooks.blocked = true;
            return Promise.reject(new ApiOutcomeUnknownError("network", new TypeError("fetch failed")));
        });
        renderPanel(FG, "fg");
        choose("location_slug", SBY.name);
        fill("2");
        save();
        expect(await screen.findByText(UNCERTAIN_TITLE)).toBeTruthy();
        expect(await screen.findByText(UNCERTAIN_CLOSE_TITLE)).toBeTruthy();
        expect(screen.queryByText(DISCARD_TITLE)).toBeNull();
        expect(screen.getByRole("button", { name: "Tutup" })).toBeTruthy();
    });
});

describe("stock adjust panel: the lock while Periksa Data runs (FS12, DS-M07)", () => {
    it("locks Batal, the close, and the fields while the check reads the data", async () => {
        loseFirstAnswer();
        const client = newClient();
        seedItemStockRead(client, "fg");
        const { onClose } = renderPanel(FG, "fg", client);
        choose("location_slug", SBY.name);
        fill("2");
        save();
        expect(await screen.findByText(UNCERTAIN_TITLE)).toBeTruthy();

        readGate.hang = true;
        fireEvent.click(screen.getByRole("button", { name: "Periksa Data" }));
        await settle();

        expect((screen.getByRole("button", { name: "Batal" }) as HTMLButtonElement).disabled).toBe(true);
        expect((screen.getByLabelText(/^Qty/) as HTMLInputElement).disabled).toBe(true);
        fireEvent.keyDown(document, { key: "Escape" });
        await settle();
        expect(screen.queryByText(UNCERTAIN_CLOSE_TITLE)).toBeNull();
        expect(onClose).not.toHaveBeenCalled();
    });
});

/** Signs the user in: the identity of the attempt is this id, and a change of it drops the attempt (FS12). */
function signInAs(id: string) {
    getDefaultStore().set(currentUserAtom, {
        id,
        email: `${id}@example.test`,
        status: "ACTIVE",
        role: "staff",
        permissions: [],
        profile: { first_name: "Staff", last_name: null, photo: null },
    });
}

/** Saves one adjust and waits for the lost answer: the form turns uncertain. */
async function saveUncertain(client: QueryClient = newClient()) {
    loseFirstAnswer();
    const panel = renderPanel(FG, "fg", client);
    choose("location_slug", SBY.name);
    fill("2");
    save();
    expect(await screen.findByText(UNCERTAIN_TITLE)).toBeTruthy();
    return panel;
}

describe("stock adjust panel: a resend and a commit after a lost answer (FQ08, FS12)", () => {
    it.each([
        [429, "RATE_LIMITED", "Terlalu banyak permintaan. Coba lagi nanti."],
        [422, "VALIDATION_ERROR", "Data tidak valid"],
    ])("a resend refused with %i keeps the uncertain state and the key", async (status, code, message) => {
        await saveUncertain();
        hooks.adjust.mockRejectedValueOnce(new ApiClientError(status, message, { code }));

        fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));
        await waitFor(() => expect(hooks.adjust).toHaveBeenCalledTimes(2));
        await settle();
        expect(screen.getByText(UNCERTAIN_TITLE)).toBeTruthy();
        expect(screen.getByRole("button", { name: "Kirim Ulang" })).toBeTruthy();

        fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));
        await waitFor(() => expect(hooks.adjust).toHaveBeenCalledTimes(3));
        expect(bodyOf(1)).toEqual(bodyOf(0));
        expect(bodyOf(2)).toEqual(bodyOf(0));
    });

    it("an identity change before the resend drops the attempt and sends no request", async () => {
        signInAs("u1");
        await saveUncertain();

        signInAs("u2");
        await settle();
        expect(screen.queryByRole("button", { name: "Kirim Ulang" })).toBeNull();
        await settle();
        expect(hooks.adjust).toHaveBeenCalledTimes(1);
    });

    it("a resend queued offline sends the same key once the network returns", async () => {
        await saveUncertain();

        onlineManager.setOnline(false);
        fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));
        await settle();
        expect(hooks.adjust).toHaveBeenCalledTimes(1);

        onlineManager.setOnline(true);
        await waitFor(() => expect(hooks.adjust).toHaveBeenCalledTimes(2));
        expect(bodyOf(1)).toEqual(bodyOf(0));
    });

    it("a resend queued offline sends no request when the identity changed before the network returned", async () => {
        signInAs("u1");
        await saveUncertain();

        onlineManager.setOnline(false);
        fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));
        await settle();
        signInAs("u2");
        await settle();
        onlineManager.setOnline(true);
        await settle();
        expect(hooks.adjust).toHaveBeenCalledTimes(1);
    });

    it("a commit whose refresh fails reports the saved-but-stale result and closes once", async () => {
        const client = newClient();
        seedItemStockRead(client, "fg");
        readGate.fail = true;
        const { onClose, onRefreshResult } = renderPanel(FG, "fg", client);
        choose("location_slug", SBY.name);
        fill("2");
        save();

        await waitFor(() => expect(onRefreshResult).toHaveBeenCalledWith(false));
        expect(onClose).toHaveBeenCalledTimes(1);
    });

    it("a commit whose refresh pauses offline reports the saved-but-stale result and closes once", async () => {
        const client = newClient();
        seedItemStockRead(client, "fg");
        // The commit lands, then the network goes away before the refresh starts: the refresh waits and is not fresh.
        hooks.adjust.mockImplementationOnce(async () => {
            onlineManager.setOnline(false);
            return { replayed: false };
        });
        const { onClose, onRefreshResult } = renderPanel(FG, "fg", client);
        choose("location_slug", SBY.name);
        fill("2");
        save();

        await waitFor(() => expect(onRefreshResult).toHaveBeenCalledWith(false));
        expect(onClose).toHaveBeenCalledTimes(1);
    });
});


it("shows selected GOOD availability only for OUT", () => {
    const row = { ...FG, balances: [{ location_slug: SBY.slug, good_qty: 10, hold_qty: 0, reject_qty: 3, total_qty: 13, good_available_qty: 1.5 }] };
    renderPanel(row, "rm");
    choose("location_slug", SBY.name);
    expect(screen.queryByText("Tersedia: 1,5")).toBeNull();
    choose("mode", "OUT");
    expect(screen.getByText("Tersedia: 1,5")).toBeTruthy();
    choose("mode", "IN");
    expect(screen.queryByText("Tersedia: 1,5")).toBeNull();
});

it("keeps adjustment open and shows the frozen warehouse message", async () => { const message = "Gudang sedang stock opname SO-001."; hooks.adjust.mockRejectedValueOnce(new ApiClientError(409, message, { code: "STOCK_WAREHOUSE_FROZEN" })); renderPanel(FG, "fg"); choose("location_slug", SBY.name); fill("2"); save(); expect(await screen.findByText(message)).toBeTruthy(); expect(screen.getByRole("dialog")).toBeTruthy(); });
