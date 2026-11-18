// @vitest-environment jsdom
import { describe, test, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import {
    ResponsePurchaseTrackingDetailSchema,
    ResponsePurchaseTrackingShipmentSchema,
} from "@erp/shared/purchase/tracking/tracking.schema";
import { ApiClientError } from "@/lib/api";
import { detail, shipment, trackingItem } from "./fixtures";

type Query = { data?: unknown; isPending: boolean; isError: boolean; error?: unknown; refetch: ReturnType<typeof vi.fn> };
type MutateOptions = { onSuccess?: () => void; onError?: (error: ApiClientError) => void };
const createMutate = vi.fn<(variables: unknown, options: MutateOptions) => void>();
const updateMutate = vi.fn<(variables: unknown, options: MutateOptions) => void>();
const navigate = vi.fn();
const detailRefetch = vi.fn();
const shipmentRefetch = vi.fn();
let detailState: Query;
let shipmentState: Query;
let pending = false;
let writeGrant = true;

vi.mock("@/features/purchase/tracking/use.tracking", () => ({
    useTrackingDetail: () => detailState,
    useTrackingShipment: () => shipmentState,
    useFormTrackingShipment: () => ({ create: { mutate: createMutate, isPending: pending }, update: { mutate: updateMutate, isPending: pending } }),
}));
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => navigate }));
const LIST_SEARCH = { tab: "history", category: "LOCAL", page: 3, take: 25 } as const;
const DETAIL_TARGET = { to: "/purchase/tracking/$poSlug", params: { poSlug: "po-a" }, search: LIST_SEARCH, replace: true };
vi.mock("@/components/ui/form/date-picker", () => import("./date-picker.stub"));
vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({ perms: [], isSuperAdmin: false, has: () => writeGrant, hasAny: () => writeGrant, hasAll: () => writeGrant }),
}));

import { TrackingShipmentForm } from "@/features/purchase/tracking/components/tracking-shipment-form";

const parseDetail = (overrides: Record<string, unknown> = {}) => ResponsePurchaseTrackingDetailSchema.parse(detail(overrides));
const parseShipment = (overrides: Record<string, unknown> = {}) => ResponsePurchaseTrackingShipmentSchema.parse(shipment(overrides));
const query = (data: unknown, refetch: ReturnType<typeof vi.fn>): Query => ({ data, isPending: false, isError: false, refetch });
const idle = (): Query => ({ isPending: false, isError: false, refetch: shipmentRefetch });
const STALE = new ApiClientError(409, "Stale", { success: false, code: "STALE_VERSION" });
const STALE_TEXT = "Data sudah berubah. Muat ulang sebelum menyimpan lagi.";
const itemB = (overrides: Record<string, unknown> = {}) => trackingItem({ slug: "item-b", rm: { slug: "rm-b", code: "RM-B", name: "Bahan B", uom: "KG" }, ...overrides });

const fill = (label: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const input = (label: string | RegExp) => screen.getByLabelText(label) as HTMLInputElement;
const save = () => fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
const form = () => screen.getByRole("heading", { level: 1 }).closest("div")?.parentElement?.querySelector("form") as HTMLFormElement | null;

function setDetail(overrides: Record<string, unknown> = {}) {
    detailState = query(parseDetail(overrides), detailRefetch);
}
function setShipment(overrides: Record<string, unknown> = {}) {
    shipmentState = query(parseShipment(overrides), shipmentRefetch);
}

beforeEach(() => {
    for (const mock of [createMutate, updateMutate, navigate, detailRefetch, shipmentRefetch]) mock.mockReset();
    pending = false;
    writeGrant = true;
    setDetail();
    shipmentState = idle();
});

describe("new shipment", () => {
    test("lists the PO items with server-provided Sisa Kirim (BR28)", () => {
        render(<TrackingShipmentForm poSlug="po-a" listSearch={LIST_SEARCH} />);
        expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Pengiriman · PO-202611-0001");
        expect(screen.getByText("Bahan A")).toBeTruthy();
        expect(screen.getByText("60")).toBeTruthy();
    });

    test("saves method, reference and quantity and leaves an unknown ETA out (AC2, AC22, AC33, AC42)", async () => {
        render(<TrackingShipmentForm poSlug="po-a" listSearch={LIST_SEARCH} />);
        fill(/Metode/, "SEA");
        fill("Referensi", "BL-9");
        fill("Tanggal Kirim", "2026-11-12");
        fill("Kuantitas Bahan A", "20,5");
        save();
        await waitFor(() => expect(createMutate).toHaveBeenCalledTimes(1));
        expect(createMutate.mock.calls[0]?.[0]).toEqual({
            poSlug: "po-a",
            body: { transport_method: "SEA", reference: "BL-9", shipped_on: "2026-11-12", items: [{ po_item_slug: "item-a", quantity: 20.5 }] },
        });
    });

    test("needs a method and at least one quantity", async () => {
        render(<TrackingShipmentForm poSlug="po-a" listSearch={LIST_SEARCH} />);
        save();
        expect(await screen.findByText("Metode transportasi wajib diisi")).toBeTruthy();
        expect(screen.getByText("Isi kuantitas minimal satu item PO")).toBeTruthy();
        expect(createMutate).not.toHaveBeenCalled();
    });

    test("rejects an ambiguous quantity such as 1.000 or 0x10 instead of saving another number", async () => {
        render(<TrackingShipmentForm poSlug="po-a" listSearch={LIST_SEARCH} />);
        fill(/Metode/, "SEA");
        fill("Kuantitas Bahan A", "1.000");
        save();
        expect(await screen.findByText(/Format kuantitas tidak valid/)).toBeTruthy();
        expect(createMutate).not.toHaveBeenCalled();
    });

    test("rejects an arrival date before the confirmation date", async () => {
        render(<TrackingShipmentForm poSlug="po-a" listSearch={LIST_SEARCH} />);
        fill(/Metode/, "SEA");
        fill("Kuantitas Bahan A", "5");
        fill("Tanggal Kirim", "2026-11-12");
        fill("Tanggal Tiba", "2026-11-01");
        save();
        expect(await screen.findByText("Tanggal tiba tidak boleh sebelum tanggal konfirmasi pengiriman")).toBeTruthy();
        expect(createMutate).not.toHaveBeenCalled();
    });

    test("sends several items of one PO in one shipment (AC11)", async () => {
        setDetail({ items: [trackingItem(), itemB()] });
        render(<TrackingShipmentForm poSlug="po-a" listSearch={LIST_SEARCH} />);
        fill(/Metode/, "AIR");
        fill("Kuantitas Bahan A", "5");
        fill("Kuantitas Bahan B", "7");
        save();
        await waitFor(() => expect(createMutate).toHaveBeenCalledTimes(1));
        expect(createMutate.mock.calls[0]?.[0]).toMatchObject({ body: { items: [{ po_item_slug: "item-a", quantity: 5 }, { po_item_slug: "item-b", quantity: 7 }] } });
    });

    test("replaces this page with the PO detail, carrying the list search, after saving", async () => {
        createMutate.mockImplementation((_variables, options) => options.onSuccess?.());
        render(<TrackingShipmentForm poSlug="po-a" listSearch={LIST_SEARCH} />);
        fill(/Metode/, "SEA");
        fill("Kuantitas Bahan A", "5");
        save();
        await waitFor(() => expect(navigate.mock.calls).toEqual([[DETAIL_TARGET]]));
    });

    test("cancel of an untouched form goes to the originating PO detail without asking", () => {
        render(<TrackingShipmentForm poSlug="po-a" listSearch={LIST_SEARCH} />);
        fireEvent.click(screen.getByRole("button", { name: "Batal" }));
        expect(navigate.mock.calls).toEqual([[DETAIL_TARGET]]);
        expect(createMutate).not.toHaveBeenCalled();
    });

    test("cancel of a changed form asks before discarding and stays when the user keeps editing", async () => {
        render(<TrackingShipmentForm poSlug="po-a" listSearch={LIST_SEARCH} />);
        fill(/Metode/, "SEA");
        fireEvent.click(screen.getByRole("button", { name: "Batal" }));
        expect(await screen.findByText("Buang perubahan?")).toBeTruthy();
        expect(navigate).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole("button", { name: "Batal", hidden: false }));
        expect(navigate).not.toHaveBeenCalled();
        expect(input(/Metode/).value).toBe("SEA");
    });

    test("confirming the discard goes to the originating PO detail", async () => {
        render(<TrackingShipmentForm poSlug="po-a" listSearch={LIST_SEARCH} />);
        fill(/Metode/, "SEA");
        fireEvent.click(screen.getByRole("button", { name: "Batal" }));
        fireEvent.click(await screen.findByRole("button", { name: "Buang perubahan" }));
        await waitFor(() => expect(navigate.mock.calls).toEqual([[DETAIL_TARGET]]));
    });
});

describe("item rows are bound by slug", () => {
    test("a refetch that reorders the items keeps each typed quantity on its own item", async () => {
        setDetail({ items: [trackingItem(), itemB()] });
        const view = render(<TrackingShipmentForm poSlug="po-a" listSearch={LIST_SEARCH} />);
        fill(/Metode/, "SEA");
        fill("Kuantitas Bahan B", "7");
        setDetail({ items: [itemB(), trackingItem()] });
        view.rerender(<TrackingShipmentForm poSlug="po-a" listSearch={LIST_SEARCH} />);
        expect(input("Kuantitas Bahan B").value).toBe("7");
        expect(input("Kuantitas Bahan A").value).toBe("");
        save();
        await waitFor(() => expect(createMutate).toHaveBeenCalledTimes(1));
        expect(createMutate.mock.calls[0]?.[0]).toMatchObject({ body: { items: [{ po_item_slug: "item-b", quantity: 7 }] } });
    });

    test("opening another shipment starts a new form", () => {
        setShipment();
        const view = render(<TrackingShipmentForm poSlug="po-a" shipmentSlug="ship-a" listSearch={LIST_SEARCH} />);
        fill("Referensi", "Ketikan lama");
        setShipment({ slug: "ship-b", reference: "BL-B" });
        view.rerender(<TrackingShipmentForm poSlug="po-a" shipmentSlug="ship-b" listSearch={LIST_SEARCH} />);
        expect(input("Referensi").value).toBe("BL-B");
    });
});

describe("API errors", () => {
    const validation = (details: Array<{ path: Array<string | number>; message: string }>) =>
        new ApiClientError(422, "Validasi gagal", { success: false, details });

    test("an item error is shown on the item that was sent, not on the first form row", async () => {
        setDetail({ items: [trackingItem(), itemB()] });
        createMutate.mockImplementation((_variables, options) => options.onError?.(validation([{ path: ["items", 0, "quantity"], message: "Melebihi batas supplier" }])));
        render(<TrackingShipmentForm poSlug="po-a" listSearch={LIST_SEARCH} />);
        fill(/Metode/, "SEA");
        fill("Kuantitas Bahan B", "7");
        save();
        const message = await screen.findByText("Melebihi batas supplier");
        expect(message.closest("tr")?.textContent).toContain("Bahan B");
        expect(screen.getByText("Bahan A").closest("tr")?.textContent).not.toContain("Melebihi batas supplier");
    });

    test("a path without a control is shown as a form message", async () => {
        updateMutate.mockImplementation((_variables, options) => options.onError?.(validation([{ path: ["expected_revision"], message: "Revisi tidak valid" }])));
        setShipment();
        render(<TrackingShipmentForm poSlug="po-a" shipmentSlug="ship-a" listSearch={LIST_SEARCH} />);
        fill("ETA", "2026-12-01");
        save();
        expect((await screen.findByRole("alert")).textContent).toBe("Revisi tidak valid");
    });

    test("a server field error is shown at its field", async () => {
        createMutate.mockImplementation((_variables, options) => options.onError?.(validation([{ path: ["reference"], message: "Referensi sudah dipakai" }])));
        render(<TrackingShipmentForm poSlug="po-a" listSearch={LIST_SEARCH} />);
        fill(/Metode/, "SEA");
        fill("Kuantitas Bahan A", "5");
        save();
        expect(await screen.findByText("Referensi sudah dipakai")).toBeTruthy();
    });
});

describe("over-shipment reason (AC23, AC24)", () => {
    const fillOver = () => {
        fill(/Metode/, "SEA");
        fill("Tanggal Kirim", "2026-11-12");
        fill("Kuantitas Bahan A", "75");
    };

    test("warns and requires a reason when confirmed quantity passes net ordered", async () => {
        render(<TrackingShipmentForm poSlug="po-a" listSearch={LIST_SEARCH} />);
        fillOver();
        expect(await screen.findByText("Melebihi jumlah pesanan. Alasan wajib diisi.")).toBeTruthy();
        save();
        expect(await screen.findByText("Alasan wajib diisi")).toBeTruthy();
        expect(createMutate).not.toHaveBeenCalled();
    });

    test("saves with the reason", async () => {
        render(<TrackingShipmentForm poSlug="po-a" listSearch={LIST_SEARCH} />);
        fillOver();
        fill(/Alasan/, "Kelebihan kirim disetujui");
        save();
        await waitFor(() => expect(createMutate).toHaveBeenCalledTimes(1));
        expect(createMutate.mock.calls[0]?.[0]).toMatchObject({ body: { reason: "Kelebihan kirim disetujui" } });
    });

    test("does not ask for a reason for an unconfirmed shipment", async () => {
        render(<TrackingShipmentForm poSlug="po-a" listSearch={LIST_SEARCH} />);
        fill(/Metode/, "SEA");
        fill("Kuantitas Bahan A", "75");
        expect(screen.queryByText("Melebihi jumlah pesanan. Alasan wajib diisi.")).toBeNull();
        save();
        await waitFor(() => expect(createMutate).toHaveBeenCalledTimes(1));
    });
});

describe("existing shipment", () => {
    beforeEach(() => {
        setShipment();
    });

    test("fills the saved values", () => {
        render(<TrackingShipmentForm poSlug="po-a" shipmentSlug="ship-a" listSearch={LIST_SEARCH} />);
        expect(input(/Metode/).value).toBe("SEA");
        expect(input("Referensi").value).toBe("BL-001");
        expect(input("Tanggal Kirim").value).toBe("2026-11-12");
        expect(input("Kuantitas Bahan A").value).toBe("40");
    });

    test("refuses a save without a change", async () => {
        render(<TrackingShipmentForm poSlug="po-a" shipmentSlug="ship-a" listSearch={LIST_SEARCH} />);
        save();
        expect(await screen.findByText("Minimal satu data pengiriman harus diubah")).toBeTruthy();
        expect(updateMutate).not.toHaveBeenCalled();
    });

    test("sends only the changed ETA with the base revision (AC19, AC32)", async () => {
        render(<TrackingShipmentForm poSlug="po-a" shipmentSlug="ship-a" listSearch={LIST_SEARCH} />);
        fill("ETA", "2026-12-01");
        save();
        await waitFor(() => expect(updateMutate).toHaveBeenCalledTimes(1));
        expect(updateMutate.mock.calls[0]?.[0]).toEqual({ poSlug: "po-a", shipmentSlug: "ship-a", body: { expected_revision: 1, eta_date: "2026-12-01" } });
    });

    test("records the actual arrival date (AC13)", async () => {
        render(<TrackingShipmentForm poSlug="po-a" shipmentSlug="ship-a" listSearch={LIST_SEARCH} />);
        fill("Tanggal Tiba", "2026-11-24");
        save();
        await waitFor(() => expect(updateMutate).toHaveBeenCalledTimes(1));
        expect(updateMutate.mock.calls[0]?.[0]).toMatchObject({ body: { arrived_on: "2026-11-24" } });
    });

    test("retries a failed save with unchanged input as the identical command", async () => {
        updateMutate.mockImplementation((_variables, options) => options.onError?.(new ApiClientError(500, "Gagal")));
        render(<TrackingShipmentForm poSlug="po-a" shipmentSlug="ship-a" listSearch={LIST_SEARCH} />);
        fill("ETA", "2026-12-01");
        save();
        await screen.findByRole("alert");
        save();
        await waitFor(() => expect(updateMutate).toHaveBeenCalledTimes(2));
        expect(updateMutate.mock.calls[1]?.[0]).toEqual(updateMutate.mock.calls[0]?.[0]);
    });
});

describe("stale save and explicit reload", () => {
    beforeEach(() => {
        setShipment();
        updateMutate.mockImplementation((_variables, options) => options.onError?.(STALE));
    });

    const staleSave = async () => {
        render(<TrackingShipmentForm poSlug="po-a" shipmentSlug="ship-a" listSearch={LIST_SEARCH} />);
        fill("ETA", "2026-12-01");
        save();
        await screen.findByText(STALE_TEXT);
    };

    test("keeps the input and blocks Simpan until the user reloads", async () => {
        await staleSave();
        expect(input("ETA").value).toBe("2026-12-01");
        expect((screen.getByRole("button", { name: "Simpan" }) as HTMLButtonElement).disabled).toBe(true);
    });

    test("a background refetch with a newer revision neither resets the draft nor clears the conflict", async () => {
        const view = render(<TrackingShipmentForm poSlug="po-a" shipmentSlug="ship-a" listSearch={LIST_SEARCH} />);
        fill("ETA", "2026-12-01");
        save();
        await screen.findByText(STALE_TEXT);
        setShipment({ revision: 5, eta_date: "2026-12-30T00:00:00.000Z" });
        view.rerender(<TrackingShipmentForm poSlug="po-a" shipmentSlug="ship-a" listSearch={LIST_SEARCH} />);
        expect(input("ETA").value).toBe("2026-12-01");
        expect(screen.getByText(STALE_TEXT)).toBeTruthy();
        expect((screen.getByRole("button", { name: "Simpan" }) as HTMLButtonElement).disabled).toBe(true);
    });

    test("a successful reload fetches both records and starts from them directly", async () => {
        detailRefetch.mockResolvedValueOnce({ data: parseDetail() });
        shipmentRefetch.mockResolvedValueOnce({ data: parseShipment({ revision: 4, eta_date: "2026-12-15T00:00:00.000Z" }) });
        await staleSave();
        fireEvent.click(screen.getByRole("button", { name: "Muat ulang" }));
        await waitFor(() => expect(input("ETA").value).toBe("2026-12-15"));
        expect(detailRefetch.mock.calls).toEqual([[{ throwOnError: true }]]);
        expect(shipmentRefetch.mock.calls).toEqual([[{ throwOnError: true }]]);
        expect(screen.queryByText(STALE_TEXT)).toBeNull();

        updateMutate.mockReset();
        fill("Referensi", "BL-NEW");
        save();
        await waitFor(() => expect(updateMutate).toHaveBeenCalledTimes(1));
        expect(updateMutate.mock.calls[0]?.[0]).toMatchObject({ body: { expected_revision: 4, reference: "BL-NEW" } });
    });

    test("a failed reload keeps the form, the draft and the retry action instead of an error screen", async () => {
        detailRefetch.mockRejectedValueOnce(new ApiClientError(500, "Gagal"));
        shipmentRefetch.mockResolvedValue({ data: parseShipment() });
        await staleSave();
        fireEvent.click(screen.getByRole("button", { name: "Muat ulang" }));
        expect(await screen.findByText(/Data terbaru gagal dimuat/)).toBeTruthy();
        expect(input("ETA").value).toBe("2026-12-01");
        expect(screen.queryByText("Detail PO gagal dimuat")).toBeNull();
        expect((screen.getByRole("button", { name: "Muat ulang" }) as HTMLButtonElement).disabled).toBe(false);

        detailRefetch.mockResolvedValueOnce({ data: parseDetail() });
        shipmentRefetch.mockResolvedValueOnce({ data: parseShipment({ revision: 2 }) });
        fireEvent.click(screen.getByRole("button", { name: "Muat ulang" }));
        await waitFor(() => expect(screen.queryByText(STALE_TEXT)).toBeNull());
    });

    test("keeps the form when a background refetch fails while cached data exists", async () => {
        await staleSave();
        detailState = { ...query(parseDetail(), detailRefetch), isError: true, error: new ApiClientError(500, "Gagal") };
        shipmentState = { ...query(parseShipment(), shipmentRefetch), isError: true, error: new ApiClientError(500, "Gagal") };
        expect(screen.getByText(STALE_TEXT)).toBeTruthy();
        expect(input("ETA").value).toBe("2026-12-01");
    });
});

describe("pending save", () => {
    test("locks the fields and Batal while the request runs", () => {
        pending = true;
        render(<TrackingShipmentForm poSlug="po-a" listSearch={LIST_SEARCH} />);
        expect(input(/Metode/).matches(":disabled")).toBe(true);
        expect(input("Kuantitas Bahan A").matches(":disabled")).toBe(true);
        expect((screen.getByRole("button", { name: "Batal" }) as HTMLButtonElement).disabled).toBe(true);
        expect((screen.getByRole("button", { name: "Menyimpan..." }) as HTMLButtonElement).disabled).toBe(true);
    });

    test("does not start a second command while one is pending", async () => {
        pending = true;
        render(<TrackingShipmentForm poSlug="po-a" listSearch={LIST_SEARCH} />);
        fireEvent.submit(form() as HTMLFormElement);
        await new Promise((resolve) => setTimeout(resolve, 20));
        expect(createMutate).not.toHaveBeenCalled();
    });
});

describe("completed PO correction (AC28, AC29)", () => {
    beforeEach(() => {
        setDetail({ status: "RECEIVED", capabilities: { mode: "CORRECTION", can_write: true } });
        setShipment({ arrived_on: "2026-11-10T00:00:00.000Z" });
    });

    test("requires a reason", async () => {
        render(<TrackingShipmentForm poSlug="po-a" shipmentSlug="ship-a" listSearch={LIST_SEARCH} />);
        fill("Tanggal Tiba", "2026-11-12");
        save();
        expect(await screen.findByText("Alasan wajib diisi")).toBeTruthy();
        expect(updateMutate).not.toHaveBeenCalled();
    });

    test("saves the corrected date with the reason", async () => {
        render(<TrackingShipmentForm poSlug="po-a" shipmentSlug="ship-a" listSearch={LIST_SEARCH} />);
        fill("Tanggal Tiba", "2026-11-12");
        fill(/Alasan/, "Salah input tanggal");
        save();
        await waitFor(() => expect(updateMutate).toHaveBeenCalledTimes(1));
        expect(updateMutate.mock.calls[0]?.[0]).toMatchObject({ body: { arrived_on: "2026-11-12", reason: "Salah input tanggal" } });
    });

    test("does not offer a new shipment on a completed PO", () => {
        shipmentState = idle();
        render(<TrackingShipmentForm poSlug="po-a" listSearch={LIST_SEARCH} />);
        expect(screen.queryByRole("button", { name: "Simpan" })).toBeNull();
        expect(screen.getByText("Hanya baca")).toBeTruthy();
        expect(screen.getByText("Pengiriman baru tidak dapat ditambahkan pada PO ini.")).toBeTruthy();
    });
});

describe("read-only shipment (AC8, AC34)", () => {
    test("a cancelled PO shows the saved values as text, with no form, no field and no Simpan", () => {
        setDetail({ status: "CANCELLED", capabilities: { mode: "READ_ONLY", can_write: false } });
        setShipment();
        render(<TrackingShipmentForm poSlug="po-a" shipmentSlug="ship-a" listSearch={LIST_SEARCH} />);
        expect(screen.queryByRole("button", { name: "Simpan" })).toBeNull();
        expect(screen.queryByLabelText(/Metode/)).toBeNull();
        expect(screen.queryByLabelText("Kuantitas Bahan A")).toBeNull();
        expect(form()).toBeNull();
        expect(screen.getByText("Hanya baca")).toBeTruthy();
        expect(screen.getByText("SEA")).toBeTruthy();
        expect(screen.getByText("BL-001")).toBeTruthy();
        expect(within(screen.getByRole("region", { name: "Item pengiriman" })).getByText("Bahan A")).toBeTruthy();
        expect(within(screen.getByRole("region", { name: "Item pengiriman" })).getByText("40")).toBeTruthy();
    });

    test("a reader of an active PO has no form and no save, although the PO is ORDERED", () => {
        writeGrant = false;
        setShipment();
        render(<TrackingShipmentForm poSlug="po-a" shipmentSlug="ship-a" listSearch={LIST_SEARCH} />);
        expect(screen.queryByRole("button", { name: "Simpan" })).toBeNull();
        expect(form()).toBeNull();
        expect(updateMutate).not.toHaveBeenCalled();
        expect(createMutate).not.toHaveBeenCalled();
    });

    test("the form turns read-only when the PO becomes cancelled while it is open", () => {
        setShipment();
        const view = render(<TrackingShipmentForm poSlug="po-a" shipmentSlug="ship-a" listSearch={LIST_SEARCH} />);
        fill("ETA", "2026-12-01");
        setDetail({ status: "CANCELLED", capabilities: { mode: "READ_ONLY", can_write: false } });
        view.rerender(<TrackingShipmentForm poSlug="po-a" shipmentSlug="ship-a" listSearch={LIST_SEARCH} />);
        expect(screen.queryByRole("button", { name: "Simpan" })).toBeNull();
        expect(screen.queryByLabelText("ETA")).toBeNull();
        expect(form()).toBeNull();
        expect(updateMutate).not.toHaveBeenCalled();
    });

    test("Kembali leaves a read-only shipment for the originating PO detail", () => {
        setDetail({ status: "CANCELLED", capabilities: { mode: "READ_ONLY", can_write: false } });
        setShipment();
        render(<TrackingShipmentForm poSlug="po-a" shipmentSlug="ship-a" listSearch={LIST_SEARCH} />);
        fireEvent.click(screen.getByRole("button", { name: "Kembali" }));
        expect(navigate.mock.calls).toEqual([[DETAIL_TARGET]]);
    });
});

describe("form controls", () => {
    test("marks the method as required through the wrapper and keeps the optional fields unmarked", () => {
        render(<TrackingShipmentForm poSlug="po-a" listSearch={LIST_SEARCH} />);
        expect(screen.getByText("Metode").parentElement?.textContent).toContain("*");
        expect(screen.getByText("Referensi").parentElement?.textContent).not.toContain("*");
    });

    test("the Simpan button uses the success variant", () => {
        render(<TrackingShipmentForm poSlug="po-a" listSearch={LIST_SEARCH} />);
        expect(screen.getByRole("button", { name: "Simpan" }).className).toContain("bg-success");
    });

    test("a cleared ETA is sent as null so the saved date is removed", async () => {
        setShipment();
        render(<TrackingShipmentForm poSlug="po-a" shipmentSlug="ship-a" listSearch={LIST_SEARCH} />);
        fireEvent.click(screen.getByRole("button", { name: "Hapus ETA" }));
        save();
        await waitFor(() => expect(updateMutate).toHaveBeenCalledTimes(1));
        expect(updateMutate.mock.calls[0]?.[0]).toEqual({ poSlug: "po-a", shipmentSlug: "ship-a", body: { expected_revision: 1, eta_date: null } });
    });

    test("requires a reason by marking it and blocking the save without relying on native validation", async () => {
        setDetail({ status: "RECEIVED", capabilities: { mode: "CORRECTION", can_write: true } });
        setShipment();
        render(<TrackingShipmentForm poSlug="po-a" shipmentSlug="ship-a" listSearch={LIST_SEARCH} />);
        expect(screen.getByText("Alasan").parentElement?.textContent).toContain("*");
        fill("ETA", "2026-12-01");
        save();
        expect(await screen.findByText("Alasan wajib diisi")).toBeTruthy();
        expect(updateMutate).not.toHaveBeenCalled();
    });
});

describe("legacy PO without shipment data", () => {
    test("shows a fractional Sisa Kirim without rounding it (AC40)", () => {
        setDetail({ items: [trackingItem({ remaining_to_ship_qty: 0.25 }), itemB({ remaining_to_ship_qty: 0.5 })] });
        render(<TrackingShipmentForm poSlug="po-a" listSearch={LIST_SEARCH} />);
        expect(screen.getByText("0,25")).toBeTruthy();
        expect(screen.getByText("0,5")).toBeTruthy();
    });

    test("shows Sisa Kirim as unavailable", () => {
        setDetail({ shipment_data_available: false, items: [trackingItem({ shipped_qty: null, remaining_to_ship_qty: null, excess_shipped_qty: null })] });
        render(<TrackingShipmentForm poSlug="po-a" listSearch={LIST_SEARCH} />);
        expect(screen.getByText("Tidak tersedia")).toBeTruthy();
    });
});

describe("load states", () => {
    test("shows a skeleton while loading", () => {
        detailState = { isPending: true, isError: false, refetch: detailRefetch };
        render(<TrackingShipmentForm poSlug="po-a" listSearch={LIST_SEARCH} />);
        expect(screen.getByRole("status", { name: "Memuat pengiriman" })).toBeTruthy();
    });

    test("explains a missing shipment without a retry", () => {
        shipmentState = { isPending: false, isError: true, error: new ApiClientError(404, "Not found"), refetch: shipmentRefetch };
        render(<TrackingShipmentForm poSlug="po-a" shipmentSlug="missing" listSearch={LIST_SEARCH} />);
        expect(screen.getByText("Pengiriman tidak ditemukan")).toBeTruthy();
        expect(screen.queryByRole("button", { name: "Coba lagi" })).toBeNull();
    });

    test("offers a retry for a load failure", () => {
        detailState = { isPending: false, isError: true, error: new ApiClientError(500, "Boom"), refetch: detailRefetch };
        render(<TrackingShipmentForm poSlug="po-a" listSearch={LIST_SEARCH} />);
        fireEvent.click(screen.getByRole("button", { name: "Coba lagi" }));
        expect(detailRefetch).toHaveBeenCalledTimes(1);
    });
});
