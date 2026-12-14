// @vitest-environment jsdom
import { describe, test, expect, vi, beforeEach } from "vitest";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { ResponsePurchaseTrackingItemSchema } from "@erp/shared/purchase/tracking/tracking.schema";
import { ApiClientError } from "@/lib/api";
import { notificationAtom } from "@/shared/store";
import { trackingItem } from "./fixtures";
import { WRITER_PERMISSIONS, render, signInWith } from "./render-with-store";

type MutateOptions = { onSuccess?: () => void; onError?: (error: unknown) => void; onSettled?: () => void };
const mutate = vi.fn<(variables: unknown, options: MutateOptions) => void>();
let pending = false;

// Like TanStack Query: `onSettled` runs after a success or an error.
vi.mock("@/features/purchase/tracking/use.tracking", () => ({
    useFormTrackingProduction: () => ({
        mutate: (variables: unknown, options: MutateOptions) => {
            let finished = false;
            mutate(variables, {
                ...options,
                onSuccess: () => { finished = true; options.onSuccess?.(); },
                onError: (error) => { finished = true; options.onError?.(error); },
            });
            if (finished) options.onSettled?.();
        },
        isPending: pending,
    }),
}));

import { TrackingStatusButton } from "@/features/purchase/tracking/components/tracking-status-button";

const item = (overrides: Record<string, unknown> = {}) => ResponsePurchaseTrackingItemSchema.parse(trackingItem(overrides));
const started = (overrides: Record<string, unknown> = {}) =>
    item({ production: { ...trackingItem().production, planned_start_date: "2027-03-05T00:00:00.000Z", production_days: 7, revision: 4, actual_finish_date: null, ...overrides } });
const finished = () => started({ actual_finish_date: "2027-03-12T00:00:00.000Z", stage: "READY_TO_SHIP" });

const onAdjust = vi.fn();
const onNotice = vi.fn();
const onReload = vi.fn<() => Promise<unknown>>();

const view = (row = started(), blocked = false) => {
    const store = signInWith(WRITER_PERMISSIONS);
    render(<TrackingStatusButton poSlug="po-a" item={row} onAdjust={onAdjust} onNotice={onNotice} onReload={onReload} blocked={blocked} />, { store });
    return store;
};
const STALE = new ApiClientError(409, "Stale", { success: false, code: "STALE_VERSION" });

beforeEach(() => {
    cleanup();
    mutate.mockReset();
    onAdjust.mockReset();
    onNotice.mockReset();
    onReload.mockReset();
    onReload.mockResolvedValue(null);
    pending = false;
});

describe("IP-AC1: Tandai Selesai from the row", () => {
    test("a started, unfinished item shows Tandai Selesai and sends one request with finished true", async () => {
        const store = view();
        expect(screen.queryByRole("button", { name: "Batalkan Selesai Bahan A" })).toBeNull();
        expect(screen.queryByRole("button", { name: "Atur Produksi Bahan A" })).toBeNull();
        mutate.mockImplementation((_variables, options) => options.onSuccess?.());
        fireEvent.click(screen.getByRole("button", { name: "Tandai Selesai Bahan A" }));
        await waitFor(() => expect(mutate).toHaveBeenCalledTimes(1));
        expect(mutate.mock.calls[0]?.[0]).toEqual({
            poSlug: "po-a",
            poItemSlug: "item-a",
            body: { expected_revision: 4, stage: "READY_TO_SHIP", production_days: 7, blocker_note: null, finished: true },
        });
        expect(store.get(notificationAtom)).toMatchObject({ message: "Produksi Bahan A ditandai selesai." });
        expect(onNotice).toHaveBeenLastCalledWith(null);
    });
});

describe("IP-AC2: Batalkan Selesai asks first", () => {
    test("a finished item shows Batalkan Selesai; Batal sends nothing", async () => {
        view(finished());
        expect(screen.queryByRole("button", { name: "Tandai Selesai Bahan A" })).toBeNull();
        fireEvent.click(screen.getByRole("button", { name: "Batalkan Selesai Bahan A" }));
        expect(screen.getByText("Batalkan status selesai Bahan A?")).toBeTruthy();
        expect(screen.getByText("Item tidak bisa dikirim sampai ditandai selesai lagi.")).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "Batal" }));
        expect(mutate).not.toHaveBeenCalled();
    });

    test("confirming sends finished false with IN_PRODUCTION and the saved revision", async () => {
        view(finished());
        mutate.mockImplementation((_variables, options) => options.onSuccess?.());
        fireEvent.click(screen.getByRole("button", { name: "Batalkan Selesai Bahan A" }));
        fireEvent.click(screen.getByRole("button", { name: "Konfirmasi" }));
        await waitFor(() => expect(mutate).toHaveBeenCalledTimes(1));
        expect(mutate.mock.calls[0]?.[0]).toMatchObject({ body: { finished: false, stage: "IN_PRODUCTION", expected_revision: 4, production_days: 7 } });
    });
});

describe("IP-BR4, IP-AC3: Atur Produksi for an item with no started production", () => {
    test.each([
        ["no production", item({ production: null })],
        ["no start date", item({ production: { ...trackingItem().production, planned_start_date: null } })],
    ])("%s shows Atur Produksi, which opens the dialog and sends nothing", (_name, row) => {
        view(row);
        expect(screen.queryByRole("button", { name: "Tandai Selesai Bahan A" })).toBeNull();
        fireEvent.click(screen.getByRole("button", { name: "Atur Produksi Bahan A" }));
        expect(onAdjust).toHaveBeenCalledWith(row, screen.getByRole("button", { name: "Atur Produksi Bahan A" }));
        expect(mutate).not.toHaveBeenCalled();
    });
});

describe("IP-AC7: one request at a time", () => {
    test("two quick clicks send one request", async () => {
        view();
        const button = screen.getByRole("button", { name: "Tandai Selesai Bahan A" });
        fireEvent.click(button);
        fireEvent.click(button);
        await waitFor(() => expect(mutate).toHaveBeenCalledTimes(1));
    });

    test("the button is disabled and reads Menyimpan... while the save is pending", () => {
        pending = true;
        view();
        const button = screen.getByRole("button", { name: "Tandai Selesai Bahan A" }) as HTMLButtonElement;
        expect(button.disabled).toBe(true);
        expect(button.textContent).toBe("Menyimpan...");
        fireEvent.click(button);
        expect(mutate).not.toHaveBeenCalled();
    });
});

describe("IP-AC6, IP-AC12: failures", () => {
    test("a stale revision reads the detail again and shows the changed-data notice, with no second request", async () => {
        view();
        mutate.mockImplementation((_variables, options) => options.onError?.(STALE));
        fireEvent.click(screen.getByRole("button", { name: "Tandai Selesai Bahan A" }));
        await waitFor(() => expect(onNotice).toHaveBeenCalledWith({ message: "Data item berubah. Periksa baris lalu ulangi.", reload: false }));
        expect(onReload).toHaveBeenCalledTimes(1);
        expect(mutate).toHaveBeenCalledTimes(1);
    });

    test("a refusal of the server (422) shows its message and no reload notice", async () => {
        view();
        mutate.mockImplementation((_variables, options) => options.onError?.(new ApiClientError(422, "Tanggal mulai produksi belum tiba", { success: false, code: "FIELD_REFUSED" })));
        fireEvent.click(screen.getByRole("button", { name: "Tandai Selesai Bahan A" }));
        await waitFor(() => expect(onNotice).toHaveBeenCalledWith({ message: "Tanggal mulai produksi belum tiba", reload: false }));
        expect(onReload).not.toHaveBeenCalled();
    });

    test.each([
        ["a lost answer (network)", new TypeError("Failed to fetch")],
        ["a server error (500)", new ApiClientError(500, "Internal")],
        ["a 4xx answer without a body", new ApiClientError(400, "Bad request")],
    ])("%s is not shown as a failure: the notice says the result is uncertain and offers Muat ulang", async (_name, error) => {
        view();
        mutate.mockImplementation((_variables, options) => options.onError?.(error));
        fireEvent.click(screen.getByRole("button", { name: "Tandai Selesai Bahan A" }));
        await waitFor(() => expect(onNotice).toHaveBeenCalledWith({ message: "Hasil belum pasti. Periksa baris item.", reload: true }));
    });

    test("IP-BR7: while an uncertain answer is open, the button is disabled and sends nothing", () => {
        view(started(), true);
        const button = screen.getByRole("button", { name: "Tandai Selesai Bahan A" }) as HTMLButtonElement;
        expect(button.disabled).toBe(true);
        fireEvent.click(button);
        expect(mutate).not.toHaveBeenCalled();
    });

    test("a retry sends the same payload (the hook keeps the key for it)", async () => {
        view();
        mutate.mockImplementationOnce((_variables, options) => options.onError?.(new TypeError("Failed to fetch")));
        fireEvent.click(screen.getByRole("button", { name: "Tandai Selesai Bahan A" }));
        await waitFor(() => expect(mutate).toHaveBeenCalledTimes(1));
        fireEvent.click(screen.getByRole("button", { name: "Tandai Selesai Bahan A" }));
        await waitFor(() => expect(mutate).toHaveBeenCalledTimes(2));
        expect(mutate.mock.calls[1]?.[0]).toEqual(mutate.mock.calls[0]?.[0]);
    });
});
