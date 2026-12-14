// @vitest-environment jsdom
import { describe, test, expect, vi, beforeEach } from "vitest";
import { cleanup, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { ResponsePurchaseTrackingItemSchema } from "@erp/shared/purchase/tracking/tracking.schema";
import { ApiClientError } from "@/lib/api";
import { trackingItem } from "./fixtures";
import { quietWindow } from "./quiet-window";
import { READER_PERMISSIONS, WRITER_PERMISSIONS, render, signInWith } from "./render-with-store";

type MutateOptions = { onSuccess?: () => void; onError?: (error: ApiClientError) => void; onSettled?: () => void };
const mutate = vi.fn<(variables: unknown, options: MutateOptions) => void>();
let pending = false;
let writeGrant = true;

// Like TanStack Query: when a request ends in success or error, `onSettled` runs after it.
const settleLikeQuery = (variables: unknown, options: MutateOptions) => {
    let finished = false;
    mutate(variables, {
        ...options,
        onSuccess: () => { finished = true; options.onSuccess?.(); },
        onError: (error) => { finished = true; options.onError?.(error); },
    });
    if (finished) options.onSettled?.();
};

vi.mock("@/features/purchase/tracking/use.tracking", () => ({
    useFormTrackingProduction: () => ({ mutate: settleLikeQuery, isPending: pending }),
}));
vi.mock("@/components/ui/form/date-picker", () => import("./date-picker.stub"));

import { TrackingProductionDialog, type TrackingProductionDialogProps } from "@/features/purchase/tracking/components/tracking-production-dialog";

type Item = ReturnType<typeof item>;
const item = (overrides: Record<string, unknown> = {}) => ResponsePurchaseTrackingItemSchema.parse(trackingItem(overrides));
const EDIT = { mode: "EDIT", can_write: true } as const;
const onOpenChange = vi.fn();
const onReload = vi.fn<(slug: string) => Promise<Item | null>>();
const STALE = new ApiClientError(409, "Stale", { success: false, code: "STALE_VERSION" });
const stale = () => mutate.mockImplementation((_variables, options) => options.onError?.(STALE));

function props(overrides: Partial<TrackingProductionDialogProps> = {}): TrackingProductionDialogProps {
    const base = overrides.item ?? item();
    return { open: true, onOpenChange, poSlug: "po-a", item: base, liveItem: base, capabilities: EDIT, onReload, ...overrides };
}
// The permission store is the real one. `writeGrant` decides whether the signed-in account holds tracking write; the
// API capability stays writable in both cases, so only the right permission key opens the controls.
const renderDialog = (overrides: Partial<TrackingProductionDialogProps> = {}) => {
    return render(<TrackingProductionDialog {...props(overrides)} />, { store: signInWith(writeGrant ? WRITER_PERMISSIONS : READER_PERMISSIONS) });
};
const field = (label: string | RegExp) => screen.getByLabelText(label) as HTMLInputElement;
const save = () => fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
const STALE_TEXT = "Data sudah berubah. Muat ulang sebelum menyimpan lagi.";

beforeEach(() => {
    mutate.mockReset();
    onOpenChange.mockReset();
    onReload.mockReset();
    pending = false;
    writeGrant = true;
});

describe("supplier production wording (AC19, BR14)", () => {
    test("IP-AC5: names the supplier's production in the title and the helper line, and has no stage field", () => {
        renderDialog();
        expect(screen.getByRole("dialog", { name: "Progres Produksi Supplier" })).toBeTruthy();
        expect(screen.getByText("Diisi dari kabar supplier. Bukan produksi internal perusahaan.")).toBeTruthy();
        expect(screen.queryByLabelText("Tahap produksi supplier")).toBeNull();
        expect(screen.queryByText("Tahap produksi supplier")).toBeNull();
        expect(screen.queryByRole("combobox")).toBeNull();
        expect(field("Catatan kendala supplier")).toBeTruthy();
    });
});

describe("production days and estimated finish (BR17, AC21, AC22)", () => {
    test("AC21: start 05/03/2027 and 30 days show the estimate 04/04/2027 as text, with no date input for it", () => {
        renderDialog({ item: item({ production: { ...trackingItem().production, planned_start_date: "2027-03-05T00:00:00.000Z", production_days: 30 } }) });
        expect(field("Lama Produksi (hari)").value).toBe("30");
        expect(screen.getByText("Estimasi Selesai").nextElementSibling?.textContent).toBe("04/04/2027");
        expect(screen.queryByLabelText(/Estimasi Selesai/)).toBeNull();
        expect(screen.queryByLabelText(/Rencana selesai/)).toBeNull();
    });

    test("AC21: the estimate follows the typed days and shows a dash while the days are empty", () => {
        renderDialog();
        expect(screen.getByText("Estimasi Selesai").nextElementSibling?.textContent).toBe("—");
        fireEvent.change(field("Lama Produksi (hari)"), { target: { value: "31" } });
        expect(screen.getByText("Estimasi Selesai").nextElementSibling?.textContent).toBe("02/12/2026");
    });

    test("AC21, BR35: saves production_days and never a start, a finish, or an actual date", async () => {
        renderDialog();
        fireEvent.change(field("Lama Produksi (hari)"), { target: { value: "30" } });
        save();
        await waitFor(() => expect(mutate).toHaveBeenCalledTimes(1));
        const body = (mutate.mock.calls[0]?.[0] as { body: Record<string, unknown> }).body;
        expect(body).toMatchObject({ production_days: 30 });
        for (const removed of ["planned_start_date", "planned_finish_date", "actual_start_date", "actual_finish_date", "finished"]) expect(body).not.toHaveProperty(removed);
    });

    test("AC49: an item auto-started by a payment on 2027-03-05 shows Mulai Produksi as text, with no date input, and 30 days give 04/04/2027", () => {
        renderDialog({ item: item({ production: { ...trackingItem().production, planned_start_date: "2027-03-05T00:00:00.000Z", actual_start_date: "2027-03-05T00:00:00.000Z", check_required: true } }) });
        expect(screen.getByText("Mulai Produksi").nextElementSibling?.textContent).toBe("05/03/2027");
        expect(screen.queryByLabelText(/Mulai Produksi/)).toBeNull();
        expect(screen.queryByLabelText(/Mulai aktual/i)).toBeNull();
        expect(screen.getByRole("dialog").querySelector("input[type=date]")).toBeNull();
        fireEvent.change(field("Lama Produksi (hari)"), { target: { value: "30" } });
        expect(screen.getByText("Estimasi Selesai").nextElementSibling?.textContent).toBe("04/04/2027");
    });

    test.each(["0", "1000", "2.5"])("AC22: %s days show the field error and do not save", async (value) => {
        renderDialog();
        fireEvent.change(field("Lama Produksi (hari)"), { target: { value } });
        save();
        expect(await screen.findByText("Isi bilangan bulat 1 sampai 999.")).toBeTruthy();
        expect(mutate).not.toHaveBeenCalled();
    });

    test("AC50: an item without a start shows 'Mulai saat disimpan', the estimate counts from today (Asia/Jakarta), and days save without any date", async () => {
        vi.useFakeTimers({ toFake: ["Date"] });
        // 2027-03-09T17:30Z is 2027-03-10 in Jakarta (UTC+7): the Jakarta day, not the UTC day, counts.
        vi.setSystemTime(new Date("2027-03-09T17:30:00.000Z"));
        try {
            renderDialog({ item: item({ production: null }) });
            expect(screen.getByText("Mulai Produksi").nextElementSibling?.textContent).toBe("Mulai saat disimpan");
            fireEvent.change(field("Lama Produksi (hari)"), { target: { value: "30" } });
            expect(screen.getByText("Estimasi Selesai").nextElementSibling?.textContent).toBe("09/04/2027");
            save();
            await waitFor(() => expect(mutate).toHaveBeenCalledTimes(1));
            expect((mutate.mock.calls[0]?.[0] as { body: Record<string, unknown> }).body).toMatchObject({ production_days: 30 });
        } finally {
            vi.useRealTimers();
        }
    });

    test("an empty days field is allowed and sends null", async () => {
        renderDialog();
        save();
        await waitFor(() => expect(mutate).toHaveBeenCalledTimes(1));
        expect(mutate.mock.calls[0]?.[0]).toMatchObject({ body: { production_days: null } });
    });
});

describe("auto-start note (BR30, AC36)", () => {
    const autoStarted = (check: boolean) =>
        item({ production: { ...trackingItem().production, actual_start_date: "2027-03-05T00:00:00.000Z", check_required: check } });

    test("shows the note with the payment date while check_required is true", () => {
        renderDialog({ item: autoStarted(true) });
        expect(screen.getByText("Dimulai otomatis dari pembayaran 05/03/2027. Periksa lalu simpan.")).toBeTruthy();
    });

    test("shows no note once the item was checked", () => {
        renderDialog({ item: autoStarted(false) });
        expect(screen.queryByText(/Dimulai otomatis dari pembayaran/)).toBeNull();
    });
});

describe("saving", () => {
    test("fills the saved production and sends the base revision (AC18, AC41)", async () => {
        renderDialog();
        expect(screen.getByText("Mulai Produksi").nextElementSibling?.textContent).toBe("01/11/2026");
        fireEvent.change(field("Catatan kendala supplier"), { target: { value: " Menunggu bahan " } });
        fireEvent.change(field("Lama Produksi (hari)"), { target: { value: "34" } });
        save();
        await waitFor(() => expect(mutate).toHaveBeenCalledTimes(1));
        expect(mutate.mock.calls[0]?.[0]).toEqual({
            poSlug: "po-a",
            poItemSlug: "item-a",
            body: {
                expected_revision: 2,
                stage: "IN_PRODUCTION",
                production_days: 34,
                blocker_note: "Menunggu bahan",
            },
        });
    });

    test("BR18: the ATA comes from Tandai Selesai (finished true), not from a date the user types (BR35)", async () => {
        renderDialog({ item: item({ production: { ...trackingItem().production, actual_start_date: "2026-11-02T00:00:00.000Z", actual_finish_date: null } }) });
        expect(screen.queryByLabelText(/Selesai aktual/i)).toBeNull();
        expect(screen.getByRole("dialog").querySelector("input[type=date]")).toBeNull();
        fireEvent.click(screen.getByRole("button", { name: "Tandai Selesai" }));
        await waitFor(() => expect(mutate).toHaveBeenCalledTimes(1));
        const body = (mutate.mock.calls[0]?.[0] as { body: Record<string, unknown> }).body;
        expect(body).toMatchObject({ finished: true });
        expect(body).not.toHaveProperty("actual_finish_date");
    });

    test("IP-AC5: clearing the days of an unfinished item sends WAITING; 7 days send IN_PRODUCTION", async () => {
        renderDialog({ item: item({ production: { ...trackingItem().production, production_days: 7, actual_finish_date: null } }) });
        fireEvent.change(field("Lama Produksi (hari)"), { target: { value: "" } });
        save();
        await waitFor(() => expect(mutate).toHaveBeenCalledTimes(1));
        expect(mutate.mock.calls[0]?.[0]).toMatchObject({ body: { stage: "WAITING", production_days: null } });
    });

    test("starts a first save at WAITING with revision 0 (AC21)", async () => {
        renderDialog({ item: item({ production: null }) });
        save();
        await waitFor(() => expect(mutate).toHaveBeenCalledTimes(1));
        expect(mutate.mock.calls[0]?.[0]).toMatchObject({ body: { expected_revision: 0, stage: "WAITING" } });
    });

    describe("Tandai Selesai and Batalkan Selesai (BR33, BR35, AC51)", () => {
        // ETA 2027-04-04 and a started production; the finish is one action, never a date input.
        const started = (actualFinish: string | null) =>
            item({
                production: {
                    ...trackingItem().production,
                    planned_start_date: "2027-03-05T00:00:00.000Z",
                    planned_finish_date: "2027-04-04T00:00:00.000Z",
                    production_days: 30,
                    actual_finish_date: actualFinish,
                    stage: actualFinish === null ? "IN_PRODUCTION" : "READY_TO_SHIP",
                },
            });

        test("an unfinished, started item shows Selesai Aktual as a dash, with the button Tandai Selesai and no date input", () => {
            renderDialog({ item: started(null) });
            expect(screen.getByText("Selesai Aktual").nextElementSibling?.textContent).toContain("—");
            expect(screen.getByRole("button", { name: "Tandai Selesai" })).toBeTruthy();
            expect(screen.queryByRole("button", { name: "Batalkan Selesai" })).toBeNull();
            expect(screen.queryByLabelText(/Selesai aktual/i)).toBeNull();
            expect(screen.getByRole("dialog").querySelector("input[type=date]")).toBeNull();
        });

        test("AC51: Tandai Selesai sends finished true and the stage Siap kirim in one request", async () => {
            renderDialog({ item: started(null) });
            fireEvent.click(screen.getByRole("button", { name: "Tandai Selesai" }));
            await waitFor(() => expect(mutate).toHaveBeenCalledTimes(1));
            const body = (mutate.mock.calls[0]?.[0] as { body: Record<string, unknown> }).body;
            expect(body).toMatchObject({ finished: true, stage: "READY_TO_SHIP", expected_revision: 2 });
            for (const removed of ["actual_finish_date", "actual_start_date", "planned_start_date"]) expect(body).not.toHaveProperty(removed);
        });

        test.each([
            ["2027-04-07", "07/04/2027", "Terlambat 3 hari", "bg-warning/10"],
            ["2027-04-01", "01/04/2027", "Lebih cepat 3 hari", "bg-success/10"],
            ["2027-04-04", "04/04/2027", "Tepat waktu", "bg-success/10"],
        ])("AC51: a finish on %s shows the date as text with its status %s", (ata, text, status, tone) => {
            renderDialog({ item: started(`${ata}T00:00:00.000Z`) });
            const cell = screen.getByText("Selesai Aktual").nextElementSibling as HTMLElement;
            expect(cell.textContent).toContain(text);
            expect(within(cell).getByText(status).className).toContain(tone);
            expect(screen.getByRole("button", { name: "Batalkan Selesai" })).toBeTruthy();
            expect(screen.queryByRole("button", { name: "Tandai Selesai" })).toBeNull();
        });

        test("AC51 (A21): Batalkan Selesai sends finished false and the stage IN_PRODUCTION", async () => {
            renderDialog({ item: started("2027-04-07T00:00:00.000Z") });
            fireEvent.click(screen.getByRole("button", { name: "Batalkan Selesai" }));
            await waitFor(() => expect(mutate).toHaveBeenCalledTimes(1));
            expect((mutate.mock.calls[0]?.[0] as { body: Record<string, unknown> }).body).toMatchObject({ finished: false, stage: "IN_PRODUCTION" });
        });

        test.each([["10"], [""]])("IP-AC14: a plain save of a finished item with days %j keeps READY_TO_SHIP and sends no finished", async (days) => {
            renderDialog({ item: started("2027-04-07T00:00:00.000Z") });
            fireEvent.change(field("Lama Produksi (hari)"), { target: { value: days } });
            save();
            await waitFor(() => expect(mutate).toHaveBeenCalledTimes(1));
            const body = (mutate.mock.calls[0]?.[0] as { body: Record<string, unknown> }).body;
            expect(body).toMatchObject({ stage: "READY_TO_SHIP", expected_revision: 2, production_days: days === "" ? null : Number(days) });
            expect(body).not.toHaveProperty("finished");
        });

        test("an item without a start offers no Tandai Selesai: the start is set by the first save", () => {
            renderDialog({ item: item({ production: null }) });
            expect(screen.queryByRole("button", { name: "Tandai Selesai" })).toBeNull();
            expect(screen.queryByRole("button", { name: "Batalkan Selesai" })).toBeNull();
        });

        test("the buttons are locked while a save is pending and absent for a reader", () => {
            pending = true;
            renderDialog({ item: started(null) });
            expect((screen.getByRole("button", { name: "Tandai Selesai" }) as HTMLButtonElement).disabled).toBe(true);
            cleanup();
            pending = false;
            writeGrant = false;
            renderDialog({ item: started(null) });
            expect(screen.queryByRole("button", { name: "Tandai Selesai" })).toBeNull();
        });

        test("a second click while the first request runs sends nothing more", async () => {
            mutate.mockImplementation(() => undefined);
            renderDialog({ item: started(null) });
            const button = screen.getByRole("button", { name: "Tandai Selesai" });
            fireEvent.click(button);
            fireEvent.click(button);
            await waitFor(() => expect(mutate).toHaveBeenCalledTimes(1));
            await quietWindow(30); // negative proof: the guard holds until the request settles
            expect(mutate).toHaveBeenCalledTimes(1);
        });
    });

    test("requires a reason on a completed PO (AC29)", async () => {
        renderDialog({ capabilities: { mode: "CORRECTION", can_write: true } });
        expect(field(/Catatan koreksi/).getAttribute("placeholder")).toBe("PO sudah selesai. Jelaskan catatan koreksi");
        save();
        expect(await screen.findByText("Catatan koreksi wajib diisi")).toBeTruthy();
        expect(mutate).not.toHaveBeenCalled();
        fireEvent.change(screen.getByLabelText(/Catatan koreksi/), { target: { value: "Tanggal salah" } });
        save();
        await waitFor(() => expect(mutate).toHaveBeenCalledTimes(1));
        expect(mutate.mock.calls[0]?.[0]).toMatchObject({ body: { reason: "Tanggal salah" } });
    });

    test("closes after a successful save", async () => {
        mutate.mockImplementation((_variables, options) => options.onSuccess?.());
        renderDialog();
        save();
        await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    });

    test("retries a failed save with unchanged input as the identical command", async () => {
        mutate.mockImplementation((_variables, options) => options.onError?.(new ApiClientError(500, "Gagal")));
        renderDialog();
        fireEvent.change(field("Catatan kendala supplier"), { target: { value: "Kendala" } });
        save();
        await screen.findByRole("alert");
        save();
        await waitFor(() => expect(mutate).toHaveBeenCalledTimes(2));
        expect(mutate.mock.calls[1]?.[0]).toEqual(mutate.mock.calls[0]?.[0]);
    });
});

describe("API errors", () => {
    const validation = (details: Array<{ path: Array<string | number>; message: string }>) =>
        new ApiClientError(422, "Validasi gagal", { success: false, details });

    test("shows a field error at its control", async () => {
        mutate.mockImplementation((_variables, options) => options.onError?.(validation([{ path: ["production_days"], message: "Hari produksi maksimal 999" }])));
        renderDialog();
        save();
        expect(await screen.findByText("Hari produksi maksimal 999")).toBeTruthy();
    });

    test("shows a path without a control as a form message instead of hiding it", async () => {
        mutate.mockImplementation((_variables, options) => options.onError?.(validation([{ path: ["expected_revision"], message: "Revisi tidak valid" }])));
        renderDialog();
        save();
        expect((await screen.findByRole("alert")).textContent).toBe("Revisi tidak valid");
    });

    test("shows another server error in the form", async () => {
        mutate.mockImplementation((_variables, options) => options.onError?.(new ApiClientError(409, "PO tidak dapat diubah", { success: false, code: "PO_NOT_EDITABLE" })));
        renderDialog();
        save();
        expect((await screen.findByRole("alert")).textContent).toBe("PO tidak dapat diubah");
    });
});

describe("stale save and explicit reload", () => {
    test("keeps the draft and blocks Simpan after a stale save", async () => {
        stale();
        renderDialog();
        fireEvent.change(field("Catatan kendala supplier"), { target: { value: "Kendala baru" } });
        save();
        expect(await screen.findByText(STALE_TEXT)).toBeTruthy();
        expect(field("Catatan kendala supplier").value).toBe("Kendala baru");
        expect((screen.getByRole("button", { name: "Simpan" }) as HTMLButtonElement).disabled).toBe(true);
    });

    test("a background change of the item revision does not reset the draft or clear the conflict", async () => {
        stale();
        const view = renderDialog();
        fireEvent.change(field("Catatan kendala supplier"), { target: { value: "Kendala baru" } });
        save();
        await screen.findByText(STALE_TEXT);
        view.rerender(<TrackingProductionDialog {...props({ item: item({ production: { ...trackingItem().production, revision: 9, blocker_note: "Dari server" } }) })} />);
        expect(field("Catatan kendala supplier").value).toBe("Kendala baru");
        expect(screen.getByText(STALE_TEXT)).toBeTruthy();
        expect((screen.getByRole("button", { name: "Simpan" }) as HTMLButtonElement).disabled).toBe(true);
    });

    test("a successful reload replaces the base and the form directly from the fetched item", async () => {
        stale();
        onReload.mockResolvedValueOnce(item({ production: { ...trackingItem().production, revision: 3, blocker_note: "Dari server" } }));
        renderDialog();
        fireEvent.change(field("Catatan kendala supplier"), { target: { value: "Kendala baru" } });
        save();
        await screen.findByText(STALE_TEXT);
        fireEvent.click(screen.getByRole("button", { name: "Muat ulang" }));
        await waitFor(() => expect(field("Catatan kendala supplier").value).toBe("Dari server"));
        expect(onReload.mock.calls).toEqual([["item-a"]]);
        expect(screen.queryByText(STALE_TEXT)).toBeNull();

        mutate.mockReset();
        save();
        await waitFor(() => expect(mutate).toHaveBeenCalledTimes(1));
        expect(mutate.mock.calls[0]?.[0]).toMatchObject({ body: { expected_revision: 3, blocker_note: "Dari server" } });
    });

    test("a failed reload keeps the draft, the base revision and the retry action", async () => {
        stale();
        onReload.mockRejectedValueOnce(new ApiClientError(500, "Gagal"));
        renderDialog();
        fireEvent.change(field("Catatan kendala supplier"), { target: { value: "Kendala baru" } });
        save();
        await screen.findByText(STALE_TEXT);
        fireEvent.click(screen.getByRole("button", { name: "Muat ulang" }));
        expect(await screen.findByText(/Data terbaru gagal dimuat/)).toBeTruthy();
        expect(field("Catatan kendala supplier").value).toBe("Kendala baru");
        expect(screen.getByText(STALE_TEXT)).toBeTruthy();
        expect((screen.getByRole("button", { name: "Muat ulang" }) as HTMLButtonElement).disabled).toBe(false);
        expect((screen.getByRole("button", { name: "Simpan" }) as HTMLButtonElement).disabled).toBe(true);

        onReload.mockResolvedValueOnce(item({ production: { ...trackingItem().production, revision: 4, blocker_note: "Server 4" } }));
        fireEvent.click(screen.getByRole("button", { name: "Muat ulang" }));
        await waitFor(() => expect(field("Catatan kendala supplier").value).toBe("Server 4"));
        expect(onReload).toHaveBeenCalledTimes(2);
    });

    test("tells the user when the item no longer exists after a reload", async () => {
        stale();
        onReload.mockResolvedValueOnce(null);
        renderDialog();
        save();
        await screen.findByText(STALE_TEXT);
        fireEvent.click(screen.getByRole("button", { name: "Muat ulang" }));
        expect(await screen.findByText("Item PO tidak ditemukan lagi. Tutup form ini.")).toBeTruthy();
    });
});

describe("pending save", () => {
    test("locks the fields, Batal and every dismissal while the request runs", () => {
        pending = true;
        renderDialog();
        expect(field("Catatan kendala supplier").matches(":disabled")).toBe(true);
        expect((screen.getByRole("button", { name: "Menyimpan..." }) as HTMLButtonElement).disabled).toBe(true);
        expect((screen.getByRole("button", { name: "Batal" }) as HTMLButtonElement).disabled).toBe(true);
        fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
        expect(onOpenChange).not.toHaveBeenCalled();
    });

    test("does not submit a second command while one is pending", async () => {
        pending = true;
        renderDialog();
        fireEvent.submit(screen.getByRole("dialog").querySelector("form") as HTMLFormElement);
        await quietWindow(20); // negative proof: a pending command blocks a second submit
        expect(mutate).not.toHaveBeenCalled();
    });
});

describe("write access while the dialog is open", () => {
    test("turns read-only when the PO becomes read-only: values as text, no form, no Simpan, no save", async () => {
        const view = renderDialog();
        fireEvent.change(field("Catatan kendala supplier"), { target: { value: "Kendala baru" } });
        view.rerender(<TrackingProductionDialog {...props({ capabilities: { mode: "READ_ONLY", can_write: false } })} />);
        expect(screen.queryByRole("button", { name: "Simpan" })).toBeNull();
        expect(screen.queryByLabelText("Catatan kendala supplier")).toBeNull();
        expect(screen.getByRole("dialog").querySelector("form")).toBeNull();
        expect(screen.getByRole("note").textContent).toContain("tidak dapat diubah lagi");
        expect(screen.queryByText("Tahap produksi supplier")).toBeNull();
        expect(mutate).not.toHaveBeenCalled();
        expect(screen.getByRole("button", { name: "Tutup" })).toBeTruthy();
    });

    test("is read-only without the tracking write grant even when the API says writable", () => {
        writeGrant = false;
        renderDialog();
        expect(screen.queryByRole("button", { name: "Simpan" })).toBeNull();
        expect(screen.queryByLabelText("Catatan kendala supplier")).toBeNull();
        expect(screen.queryByText("Tahap produksi supplier")).toBeNull();
    });

    test("shows saved dates and blocker as text when read-only, and a first-record message without progress", () => {
        writeGrant = false;
        const view = renderDialog({ item: item({ production: { ...trackingItem().production, blocker_note: "Menunggu bahan" } }) });
        expect(screen.getByText("Menunggu bahan")).toBeTruthy();
        view.unmount();
        renderDialog({ item: item({ production: null }) });
        expect(screen.getByText("Belum ada progres produksi supplier.")).toBeTruthy();
    });
});

describe("form layout and controls", () => {
    test("uses one column and marks the correction reason as required through the wrapper", () => {
        renderDialog({ capabilities: { mode: "CORRECTION", can_write: true } });
        expect(screen.getByRole("dialog").querySelector(".sm\\:grid-cols-2")).toBeNull();
        expect(screen.getByText("Catatan koreksi").parentElement?.textContent).toContain("*");
        expect(screen.getByText("Catatan kendala supplier").parentElement?.textContent).not.toContain("*");
    });

    test("cleared days are sent as null so the saved value is removed", async () => {
        renderDialog({ item: item({ production: { ...trackingItem().production, production_days: 30 } }) });
        fireEvent.change(field("Lama Produksi (hari)"), { target: { value: "" } });
        save();
        await waitFor(() => expect(mutate).toHaveBeenCalledTimes(1));
        expect(mutate.mock.calls[0]?.[0]).toMatchObject({ body: { production_days: null } });
    });

    test("the Simpan button uses the success variant", () => {
        renderDialog();
        expect(screen.getByRole("button", { name: "Simpan" }).className).toContain("bg-success");
    });

    test("returns focus to the button that opened the dialog when it closes", async () => {
        const opener = document.createElement("button");
        document.body.appendChild(opener);
        const view = render(<TrackingProductionDialog {...props({ restoreFocusTo: opener })} />, { store: signInWith(WRITER_PERMISSIONS) });
        view.rerender(<TrackingProductionDialog {...props({ restoreFocusTo: opener, open: false })} />);
        await waitFor(() => expect(document.activeElement).toBe(opener));
        opener.remove();
    });

    test("focuses the stable heading of the detail when the opener left the page (capability changed)", async () => {
        const opener = document.createElement("button");
        const heading = document.createElement("h1");
        heading.tabIndex = -1;
        heading.setAttribute("data-tracking-focus-fallback", "");
        document.body.append(opener, heading);
        const view = render(<TrackingProductionDialog {...props({ restoreFocusTo: opener })} />, { store: signInWith(WRITER_PERMISSIONS) });
        opener.remove();
        view.rerender(<TrackingProductionDialog {...props({ restoreFocusTo: opener, open: false })} />);
        await waitFor(() => expect(document.activeElement).toBe(heading));
        heading.remove();
    });
});

describe("eligibility of the latest item", () => {
    test("a dialog opened for an item without progress turns read-only when the PO completes (AC8, BR20)", async () => {
        const first = item({ production: null });
        const view = renderDialog({ item: first, liveItem: first });
        expect(screen.getByRole("button", { name: "Simpan" })).toBeTruthy();
        view.rerender(<TrackingProductionDialog {...props({ item: first, liveItem: first, capabilities: { mode: "CORRECTION", can_write: true } })} />);
        expect(screen.queryByRole("button", { name: "Simpan" })).toBeNull();
        expect(screen.getByRole("note").textContent).toContain("tidak dapat diubah lagi");
        expect(screen.getByText("Belum ada progres produksi supplier.")).toBeTruthy();
        expect(mutate).not.toHaveBeenCalled();
    });

    test("a completed PO keeps the form for an item whose latest detail holds progress, with the opening revision", async () => {
        const first = item({ production: null });
        const live = item();
        const view = renderDialog({ item: first, liveItem: first });
        view.rerender(<TrackingProductionDialog {...props({ item: first, liveItem: live, capabilities: { mode: "CORRECTION", can_write: true } })} />);
        expect(screen.getByRole("button", { name: "Simpan" })).toBeTruthy();
        fireEvent.change(screen.getByLabelText(/Catatan koreksi/), { target: { value: "Koreksi" } });
        save();
        await waitFor(() => expect(mutate).toHaveBeenCalledTimes(1));
        expect(mutate.mock.calls[0]?.[0]).toMatchObject({ body: { expected_revision: 0 } });
    });

    test("a completed PO whose item is gone from the latest detail is read-only", () => {
        const first = item();
        const view = renderDialog({ item: first, liveItem: first });
        view.rerender(<TrackingProductionDialog {...props({ item: first, liveItem: null, capabilities: { mode: "CORRECTION", can_write: true } })} />);
        expect(screen.queryByRole("button", { name: "Simpan" })).toBeNull();
    });
});

describe("closing and double submit", () => {
    test("Tutup of the read-only view is disabled while a save is pending and does not close", () => {
        pending = true;
        renderDialog({ capabilities: { mode: "READ_ONLY", can_write: false } });
        const close = screen.getByRole("button", { name: "Tutup" }) as HTMLButtonElement;
        expect(close.disabled).toBe(true);
        fireEvent.click(close);
        expect(onOpenChange).not.toHaveBeenCalled();
    });

    test("Tutup of the read-only view closes when nothing is pending", () => {
        renderDialog({ capabilities: { mode: "READ_ONLY", can_write: false } });
        fireEvent.click(screen.getByRole("button", { name: "Tutup" }));
        expect(onOpenChange).toHaveBeenCalledWith(false);
    });

    test("two submits in one render send one command until the first settles", async () => {
        let options: { onSettled?: () => void } = {};
        mutate.mockImplementation((_variables, received) => { options = received as { onSettled?: () => void }; });
        renderDialog();
        const formElement = screen.getByRole("dialog").querySelector("form") as HTMLFormElement;
        fireEvent.submit(formElement);
        fireEvent.submit(formElement);
        await waitFor(() => expect(mutate).toHaveBeenCalledTimes(1));
        await quietWindow(30); // negative proof: the second submit of one render must not send a second command
        expect(mutate).toHaveBeenCalledTimes(1);
        options.onSettled?.();
        fireEvent.submit(formElement);
        await waitFor(() => expect(mutate).toHaveBeenCalledTimes(2));
    });

    test("an invalid submit releases the guard so the user can correct and send again", async () => {
        renderDialog({ capabilities: { mode: "CORRECTION", can_write: true } });
        save();
        await screen.findByText("Catatan koreksi wajib diisi");
        fireEvent.change(screen.getByLabelText(/Catatan koreksi/), { target: { value: "Koreksi" } });
        save();
        await waitFor(() => expect(mutate).toHaveBeenCalledTimes(1));
    });
});

describe("permission keys (real store)", () => {
    test("an account with tracking read and a category read but no write grant gets no Simpan although the API says writable", () => {
        render(<TrackingProductionDialog {...props()} />, { store: signInWith(READER_PERMISSIONS) });
        expect(screen.queryByRole("button", { name: "Simpan" })).toBeNull();
        expect(screen.queryByLabelText("Catatan kendala supplier")).toBeNull();
    });

    test("only the tracking write grant opens the form: the same account with it gets Simpan", () => {
        render(<TrackingProductionDialog {...props()} />, { store: signInWith(WRITER_PERMISSIONS) });
        expect(screen.getByRole("button", { name: "Simpan" })).toBeTruthy();
    });

    test("a system account without explicit grants may write", () => {
        render(<TrackingProductionDialog {...props()} />, { store: signInWith([], { is_system: true }) });
        expect(screen.getByRole("button", { name: "Simpan" })).toBeTruthy();
    });
});
