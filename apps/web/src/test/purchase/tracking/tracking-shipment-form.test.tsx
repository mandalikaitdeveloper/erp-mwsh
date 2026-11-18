// @vitest-environment jsdom
import { describe, test, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import {
    ResponsePurchaseTrackingDetailSchema,
    ResponsePurchaseTrackingShipmentSchema,
} from "@erp/shared/purchase/tracking/tracking.schema";
import { ApiClientError } from "@/lib/api";
import { detail, shipment, trackingItem } from "./fixtures";

type Query = { data?: unknown; isPending: boolean; isError: boolean; error?: unknown; refetch: () => void };
type MutateOptions = { onSuccess?: () => void; onError?: (error: ApiClientError) => void };
const createMutate = vi.fn<(variables: unknown, options: MutateOptions) => void>();
const updateMutate = vi.fn<(variables: unknown, options: MutateOptions) => void>();
const refresh = vi.fn(() => Promise.resolve());
const navigate = vi.fn();
const goBack = vi.fn();
let detailState: Query;
let shipmentState: Query;

vi.mock("@/features/purchase/tracking/use.tracking", () => ({
    useTrackingDetail: () => detailState,
    useTrackingShipment: () => shipmentState,
    useFormTrackingShipment: () => ({ create: { mutate: createMutate, isPending: false }, update: { mutate: updateMutate, isPending: false } }),
    useRefreshTracking: () => refresh,
}));
vi.mock("@tanstack/react-router", () => ({
    useNavigate: () => navigate,
    useCanGoBack: () => true,
    useRouter: () => ({ history: { back: goBack } }),
}));
// The detail module pulls in sections that need the router `Link`; the form only needs the back helper.
vi.mock("@/features/purchase/tracking/components/tracking-detail", () => ({ useTrackingBack: () => goBack }));

import { TrackingShipmentForm } from "@/features/purchase/tracking/components/tracking-shipment-form";

const refetch = vi.fn();
const ok = (data: unknown): Query => ({ data, isPending: false, isError: false, refetch });
const parseDetail = (overrides: Record<string, unknown> = {}) => ResponsePurchaseTrackingDetailSchema.parse(detail(overrides));
const parseShipment = (overrides: Record<string, unknown> = {}) => ResponsePurchaseTrackingShipmentSchema.parse(shipment(overrides));
const idle: Query = { isPending: false, isError: false, refetch };
const STALE = new ApiClientError(409, "Stale", { success: false, code: "STALE_VERSION" });

const fill = (label: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const save = () => fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

beforeEach(() => {
    for (const mock of [createMutate, updateMutate, refresh, navigate, goBack, refetch]) mock.mockReset();
    refresh.mockImplementation(() => Promise.resolve());
    detailState = ok(parseDetail());
    shipmentState = idle;
});

describe("new shipment", () => {
    test("lists the PO items with server-provided Sisa Kirim (BR28)", () => {
        render(<TrackingShipmentForm poSlug="po-a" />);
        expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Pengiriman · PO-202611-0001");
        expect(screen.getByText("Bahan A")).toBeTruthy();
        expect(screen.getByText("60")).toBeTruthy();
    });

    test("saves method, reference and quantity and leaves an unknown ETA out (AC2, AC22, AC33, AC42)", async () => {
        render(<TrackingShipmentForm poSlug="po-a" />);
        fill(/Metode/, "SEA");
        fill("Referensi", "BL-9");
        fill("Tanggal Kirim", "2026-11-12");
        fill("Kuantitas Bahan A", "20,5");
        save();
        await waitFor(() => expect(createMutate).toHaveBeenCalledTimes(1));
        const [variables] = createMutate.mock.calls[0] ?? [];
        expect(variables).toEqual({
            poSlug: "po-a",
            body: { transport_method: "SEA", reference: "BL-9", shipped_on: "2026-11-12", items: [{ po_item_slug: "item-a", quantity: 20.5 }] },
        });
        expect(variables).not.toHaveProperty("body.eta_date");
    });

    test("needs a method and at least one quantity", async () => {
        render(<TrackingShipmentForm poSlug="po-a" />);
        save();
        expect(await screen.findByText("Metode transportasi wajib diisi")).toBeTruthy();
        expect(screen.getByText("Isi kuantitas minimal satu item PO")).toBeTruthy();
        expect(createMutate).not.toHaveBeenCalled();
    });

    test("rejects an arrival date before the confirmation date", async () => {
        render(<TrackingShipmentForm poSlug="po-a" />);
        fill(/Metode/, "SEA");
        fill("Kuantitas Bahan A", "5");
        fill("Tanggal Kirim", "2026-11-12");
        fill("Tanggal Tiba", "2026-11-01");
        save();
        expect(await screen.findByText("Tanggal tiba tidak boleh sebelum tanggal konfirmasi pengiriman")).toBeTruthy();
        expect(createMutate).not.toHaveBeenCalled();
    });

    test("shows the shipments of other items that are not filled as empty fields (AC11)", async () => {
        detailState = ok(parseDetail({ items: [trackingItem(), trackingItem({ slug: "item-b", rm: { slug: "rm-b", code: "RM-B", name: "Bahan B", uom: "KG" } })] }));
        render(<TrackingShipmentForm poSlug="po-a" />);
        fill(/Metode/, "AIR");
        fill("Kuantitas Bahan A", "5");
        fill("Kuantitas Bahan B", "7");
        save();
        await waitFor(() => expect(createMutate).toHaveBeenCalledTimes(1));
        expect(createMutate.mock.calls[0]?.[0]).toMatchObject({ body: { items: [{ po_item_slug: "item-a", quantity: 5 }, { po_item_slug: "item-b", quantity: 7 }] } });
    });

    test("goes to the PO detail with a toast after saving", async () => {
        createMutate.mockImplementation((_variables, options) => options.onSuccess?.());
        render(<TrackingShipmentForm poSlug="po-a" />);
        fill(/Metode/, "SEA");
        fill("Kuantitas Bahan A", "5");
        save();
        await waitFor(() => expect(navigate).toHaveBeenCalledWith({ to: "/purchase/tracking/$poSlug", params: { poSlug: "po-a" } }));
    });

    test("cancel goes back without saving", () => {
        render(<TrackingShipmentForm poSlug="po-a" />);
        fireEvent.click(screen.getByRole("button", { name: "Batal" }));
        expect(goBack).toHaveBeenCalledTimes(1);
        expect(createMutate).not.toHaveBeenCalled();
    });
});

describe("over-shipment reason (AC23, AC24)", () => {
    const fillOver = () => {
        fill(/Metode/, "SEA");
        fill("Tanggal Kirim", "2026-11-12");
        fill("Kuantitas Bahan A", "75");
    };

    test("warns and requires a reason when confirmed quantity passes net ordered", async () => {
        render(<TrackingShipmentForm poSlug="po-a" />);
        fillOver();
        expect(await screen.findByText("Melebihi jumlah pesanan. Alasan wajib diisi.")).toBeTruthy();
        save();
        expect(await screen.findByText("Alasan wajib diisi")).toBeTruthy();
        expect(createMutate).not.toHaveBeenCalled();
    });

    test("saves with the reason", async () => {
        render(<TrackingShipmentForm poSlug="po-a" />);
        fillOver();
        fill(/Alasan/, "Kelebihan kirim disetujui");
        save();
        await waitFor(() => expect(createMutate).toHaveBeenCalledTimes(1));
        expect(createMutate.mock.calls[0]?.[0]).toMatchObject({ body: { reason: "Kelebihan kirim disetujui" } });
    });

    test("does not ask for a reason for an unconfirmed shipment", async () => {
        render(<TrackingShipmentForm poSlug="po-a" />);
        fill(/Metode/, "SEA");
        fill("Kuantitas Bahan A", "75");
        expect(screen.queryByText("Melebihi jumlah pesanan. Alasan wajib diisi.")).toBeNull();
        save();
        await waitFor(() => expect(createMutate).toHaveBeenCalledTimes(1));
    });
});

describe("existing shipment", () => {
    beforeEach(() => {
        shipmentState = ok(parseShipment());
    });

    test("fills the saved values", () => {
        render(<TrackingShipmentForm poSlug="po-a" shipmentSlug="ship-a" />);
        expect((screen.getByLabelText(/Metode/) as HTMLInputElement).value).toBe("SEA");
        expect((screen.getByLabelText("Referensi") as HTMLInputElement).value).toBe("BL-001");
        expect((screen.getByLabelText("Tanggal Kirim") as HTMLInputElement).value).toBe("2026-11-12");
        expect((screen.getByLabelText("Kuantitas Bahan A") as HTMLInputElement).value).toBe("40");
    });

    test("refuses a save without a change", async () => {
        render(<TrackingShipmentForm poSlug="po-a" shipmentSlug="ship-a" />);
        save();
        expect(await screen.findByText("Minimal satu data pengiriman harus diubah")).toBeTruthy();
        expect(updateMutate).not.toHaveBeenCalled();
    });

    test("sends only the changed ETA with the expected revision (AC19, AC32)", async () => {
        render(<TrackingShipmentForm poSlug="po-a" shipmentSlug="ship-a" />);
        fill("ETA", "2026-12-01");
        save();
        await waitFor(() => expect(updateMutate).toHaveBeenCalledTimes(1));
        expect(updateMutate.mock.calls[0]?.[0]).toEqual({ poSlug: "po-a", shipmentSlug: "ship-a", body: { expected_revision: 1, eta_date: "2026-12-01" } });
    });

    test("records the actual arrival date (AC13)", async () => {
        render(<TrackingShipmentForm poSlug="po-a" shipmentSlug="ship-a" />);
        fill("Tanggal Tiba", "2026-11-24");
        save();
        await waitFor(() => expect(updateMutate).toHaveBeenCalledTimes(1));
        expect(updateMutate.mock.calls[0]?.[0]).toMatchObject({ body: { arrived_on: "2026-11-24" } });
    });

    test("keeps the input after a stale save and blocks Simpan until the user reloads", async () => {
        updateMutate.mockImplementation((_variables, options) => options.onError?.(STALE));
        render(<TrackingShipmentForm poSlug="po-a" shipmentSlug="ship-a" />);
        fill("ETA", "2026-12-01");
        save();
        expect(await screen.findByText("Data sudah berubah. Muat ulang sebelum menyimpan lagi.")).toBeTruthy();
        expect((screen.getByLabelText("ETA") as HTMLInputElement).value).toBe("2026-12-01");
        expect((screen.getByRole("button", { name: "Simpan" }) as HTMLButtonElement).disabled).toBe(true);
        fireEvent.click(screen.getByRole("button", { name: "Muat ulang" }));
        await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
    });

    test("starts from the newer revision after a reload", async () => {
        updateMutate.mockImplementation((_variables, options) => options.onError?.(STALE));
        const view = render(<TrackingShipmentForm poSlug="po-a" shipmentSlug="ship-a" />);
        fill("ETA", "2026-12-01");
        save();
        await screen.findByText("Data sudah berubah. Muat ulang sebelum menyimpan lagi.");
        shipmentState = ok(parseShipment({ revision: 2, eta_date: "2026-12-15T00:00:00.000Z" }));
        view.rerender(<TrackingShipmentForm poSlug="po-a" shipmentSlug="ship-a" />);
        await waitFor(() => expect((screen.getByLabelText("ETA") as HTMLInputElement).value).toBe("2026-12-15"));
        expect(screen.queryByText("Data sudah berubah. Muat ulang sebelum menyimpan lagi.")).toBeNull();
    });
});

describe("completed PO correction (AC28, AC29)", () => {
    beforeEach(() => {
        detailState = ok(parseDetail({ status: "RECEIVED", capabilities: { mode: "CORRECTION", can_write: true } }));
        shipmentState = ok(parseShipment({ arrived_on: "2026-11-10T00:00:00.000Z" }));
    });

    test("requires a reason", async () => {
        render(<TrackingShipmentForm poSlug="po-a" shipmentSlug="ship-a" />);
        fill("Tanggal Tiba", "2026-11-12");
        save();
        expect(await screen.findByText("Alasan wajib diisi")).toBeTruthy();
        expect(updateMutate).not.toHaveBeenCalled();
    });

    test("saves the corrected date with the reason", async () => {
        render(<TrackingShipmentForm poSlug="po-a" shipmentSlug="ship-a" />);
        fill("Tanggal Tiba", "2026-11-12");
        fill(/Alasan/, "Salah input tanggal");
        save();
        await waitFor(() => expect(updateMutate).toHaveBeenCalledTimes(1));
        expect(updateMutate.mock.calls[0]?.[0]).toMatchObject({ body: { arrived_on: "2026-11-12", reason: "Salah input tanggal" } });
    });

    test("does not offer a new shipment on a completed PO", () => {
        shipmentState = idle;
        render(<TrackingShipmentForm poSlug="po-a" />);
        expect(screen.queryByRole("button", { name: "Simpan" })).toBeNull();
        expect(screen.getByText("Hanya baca")).toBeTruthy();
    });
});

describe("read-only shipment (AC8, AC34)", () => {
    test("disables every field and hides Simpan for a reader or a cancelled PO", () => {
        detailState = ok(parseDetail({ status: "CANCELLED", capabilities: { mode: "READ_ONLY", can_write: false } }));
        shipmentState = ok(parseShipment());
        render(<TrackingShipmentForm poSlug="po-a" shipmentSlug="ship-a" />);
        expect(screen.queryByRole("button", { name: "Simpan" })).toBeNull();
        expect((screen.getByLabelText(/Metode/) as HTMLInputElement).disabled).toBe(true);
        expect((screen.getByLabelText("Kuantitas Bahan A") as HTMLInputElement).disabled).toBe(true);
        expect(screen.getByText("Hanya baca")).toBeTruthy();
    });
});

describe("legacy PO without shipment data", () => {
    test("shows Sisa Kirim as unavailable", () => {
        detailState = ok(parseDetail({ shipment_data_available: false, items: [trackingItem({ shipped_qty: null, remaining_to_ship_qty: null, excess_shipped_qty: null })] }));
        render(<TrackingShipmentForm poSlug="po-a" />);
        expect(screen.getByText("Tidak tersedia")).toBeTruthy();
    });
});

describe("load states", () => {
    test("shows a skeleton while loading", () => {
        detailState = { isPending: true, isError: false, refetch };
        render(<TrackingShipmentForm poSlug="po-a" />);
        expect(screen.getByRole("status", { name: "Memuat pengiriman" })).toBeTruthy();
    });

    test("explains a missing shipment without a retry", () => {
        shipmentState = { isPending: false, isError: true, error: new ApiClientError(404, "Not found"), refetch };
        render(<TrackingShipmentForm poSlug="po-a" shipmentSlug="missing" />);
        expect(screen.getByText("Pengiriman tidak ditemukan")).toBeTruthy();
        expect(screen.queryByRole("button", { name: "Coba lagi" })).toBeNull();
    });

    test("offers a retry for a load failure", () => {
        detailState = { isPending: false, isError: true, error: new ApiClientError(500, "Boom"), refetch };
        render(<TrackingShipmentForm poSlug="po-a" />);
        fireEvent.click(screen.getByRole("button", { name: "Coba lagi" }));
        expect(refetch).toHaveBeenCalledTimes(1);
    });
});
