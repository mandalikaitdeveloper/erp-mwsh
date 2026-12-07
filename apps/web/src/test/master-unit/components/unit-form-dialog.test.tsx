/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Provider as JotaiProvider, createStore } from "jotai";
import { useEffect, useState, type ReactNode } from "react";
import { ApiClientError, ApiOutcomeUnknownError } from "@/lib/api";
import { errorAtom, notificationAtom } from "@/shared/store";

vi.mock("@/features/master/unit/unit.service", () => ({
    list: vi.fn(),
    detail: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    deleteUnit: vi.fn(),
    bulkDelete: vi.fn(),
}));
// The panel guard reads the router blocker. No router runs here.
const blocker = vi.hoisted(() => ({ shouldBlockFn: null as null | (() => boolean) }));
vi.mock("@tanstack/react-router", async (original) => ({
    ...(await original<typeof import("@tanstack/react-router")>()),
    useBlocker: (options: { shouldBlockFn: () => boolean }) => {
        // The router drops a blocker when its component unmounts.
        useEffect(() => {
            blocker.shouldBlockFn = options.shouldBlockFn;
            return () => {
                blocker.shouldBlockFn = null;
            };
        });
        return { status: "idle", proceed: vi.fn(), reset: vi.fn() };
    },
}));

import * as unitService from "@/features/master/unit/unit.service";
import { UnitFormDialog } from "@/features/master/unit/components/unit-form-dialog";

const createMock = vi.mocked(unitService.create);
const updateMock = vi.mocked(unitService.update);
const detailMock = vi.mocked(unitService.detail);

const NAME_TAKEN = "Nama unit sudah ada";
const NAME_TAKEN_UNCERTAIN = "Nama unit sudah ada. Unit ini mungkin sudah tersimpan. Pilih Periksa Data untuk memastikan.";
const UNCERTAIN_TITLE = "Status penyimpanan belum pasti";

const nameTaken = () =>
    new ApiClientError(409, NAME_TAKEN, { code: "UNIT_NAME_TAKEN", message: NAME_TAKEN, details: [{ path: ["name"], message: NAME_TAKEN }] });
const lostAnswer = () => new ApiOutcomeUnknownError("network", new TypeError("Failed to fetch"));

function setup(props: { id?: number | null } = {}) {
    const store = createStore();
    const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    const onOpenChange = vi.fn();
    const onCheckData = vi.fn();
    const Wrapper = ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={client}>
            <JotaiProvider store={store}>{children}</JotaiProvider>
        </QueryClientProvider>
    );
    render(<UnitFormDialog id={props.id ?? null} open onOpenChange={onOpenChange} onCheckData={onCheckData} />, { wrapper: Wrapper });
    return { store, onOpenChange, onCheckData };
}

/** A parent that owns `open`, as the unit list does, so the panel can close and open again. */
function setupHost() {
    const store = createStore();
    const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    function Host() {
        const [open, setOpen] = useState(true);
        return (
            <>
                <button type="button" onClick={() => setOpen(true)}>Buka</button>
                <button type="button" onClick={() => setOpen(false)}>Tutup dari luar</button>
                <UnitFormDialog id={null} open={open} onOpenChange={setOpen} onCheckData={vi.fn()} />
            </>
        );
    }
    render(
        <QueryClientProvider client={client}>
            <JotaiProvider store={store}>
                <Host />
            </JotaiProvider>
        </QueryClientProvider>,
    );
}
const guardIsOff = () => blocker.shouldBlockFn === null || blocker.shouldBlockFn() === false;

const nameField = () => screen.getByLabelText(/Nama Unit/) as HTMLInputElement;
const typeName = (value: string) => fireEvent.change(nameField(), { target: { value } });
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

async function loseCreate(name = "Box") {
    createMock.mockRejectedValueOnce(lostAnswer());
    typeName(name);
    click("Simpan");
    await screen.findByText(UNCERTAIN_TITLE);
}

afterEach(() => {
    blocker.shouldBlockFn = null;
    vi.clearAllMocks();
    createMock.mockReset();
    updateMock.mockReset();
    detailMock.mockReset();
});

describe("UnitFormDialog", () => {
    it("renders in a side panel, not a Dialog (DS-F04)", () => {
        setup();

        expect(document.querySelector('[data-slot="sheet-content"]')).not.toBeNull();
        expect(document.querySelector('[data-slot="dialog-content"]')).toBeNull();
        expect(screen.getByText("Tambah Unit")).toBeDefined();
    });

    it("submits the name only payload and closes with the success toast", async () => {
        createMock.mockResolvedValueOnce({ id: 1, name: "Gram", slug: "gram" });
        const { store, onOpenChange } = setup();

        typeName("Gram");
        click("Simpan");

        await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
        expect(createMock.mock.calls).toEqual([[{ name: "Gram" }, expect.any(Function)]]);
        expect(store.get(notificationAtom)).toMatchObject({ title: "Tambah Unit" });
    });

    it("maps a 400 detail onto the field", async () => {
        createMock.mockRejectedValueOnce(new ApiClientError(400, "Bad Request", { details: [{ path: "name", message: "Nama sudah digunakan" }] }));
        const { onOpenChange } = setup();

        typeName("Gram");
        click("Simpan");

        expect(await screen.findByText("Nama sudah digunakan")).toBeDefined();
        expect(onOpenChange).not.toHaveBeenCalled();
    });

    it("shows a 409 UNIT_NAME_TAKEN under Nama Unit and stays open on create (AC9)", async () => {
        // The rejection arrives after the "sending" render, as it does over a real network.
        let reject: (error: unknown) => void = () => undefined;
        createMock.mockReturnValueOnce(new Promise((_resolve, rejectFn) => { reject = rejectFn; }));
        const { onOpenChange, store } = setup();

        typeName("kg");
        click("Simpan");
        await waitFor(() => expect(createMock).toHaveBeenCalled());
        await act(async () => {});
        await act(async () => reject(nameTaken()));

        const message = await screen.findByText(NAME_TAKEN);
        expect(message.closest("div")?.textContent).toContain("Nama Unit");
        // The attempt ends with the rejection: the typed value and the field message must survive it (QA Q4).
        await act(async () => {});
        expect(screen.getByText(NAME_TAKEN)).toBeDefined();
        expect(nameField().value).toBe("kg");
        expect(screen.queryByText(UNCERTAIN_TITLE)).toBeNull();
        expect(onOpenChange).not.toHaveBeenCalled();
        expect(store.get(errorAtom).message).toBe("");
        // The first send was rejected for sure: the field stays open for another try.
        expect(nameField().readOnly).toBe(false);
    });

    it("shows a 409 UNIT_NAME_TAKEN under Nama Unit and stays open on edit (AC9)", async () => {
        detailMock.mockResolvedValue({ id: 7, name: "Gram", slug: "gram" });
        let reject: (error: unknown) => void = () => undefined;
        updateMock.mockReturnValueOnce(new Promise((_resolve, rejectFn) => { reject = rejectFn; }));
        const { onOpenChange } = setup({ id: 7 });
        await waitFor(() => expect(nameField().value).toBe("Gram"));

        typeName("Kg");
        click("Simpan");
        await waitFor(() => expect(updateMock).toHaveBeenCalled());
        await act(async () => {});
        await act(async () => reject(nameTaken()));

        const message = await screen.findByText(NAME_TAKEN);
        expect(message.closest("div")?.textContent).toContain("Nama Unit");
        await act(async () => {});
        expect(screen.getByText(NAME_TAKEN)).toBeDefined();
        expect(nameField().value).toBe("Kg");
        expect(updateMock.mock.calls).toEqual([[7, { name: "Kg" }, expect.any(Function)]]);
        expect(onOpenChange).not.toHaveBeenCalled();
    });

    it("shows a 409 without details as an error toast and stays open", async () => {
        createMock.mockRejectedValueOnce(new ApiClientError(409, "Unit sedang diproses", { code: "UNIT_BUSY", message: "Unit sedang diproses" }));
        const { onOpenChange, store } = setup();

        typeName("Box");
        click("Simpan");

        await waitFor(() => expect(store.get(errorAtom).message).toBe("Unit sedang diproses"));
        expect(onOpenChange).not.toHaveBeenCalled();
        expect(screen.queryByText(UNCERTAIN_TITLE)).toBeNull();
    });

    it("shows the uncertain state for a lost answer: DS-M07 text, read-only field, no error toast (AC10)", async () => {
        const { store, onOpenChange } = setup();

        await loseCreate();

        expect(screen.getByText(/Server belum memberi jawaban yang dapat dibaca\. Pilih Kirim Ulang untuk memastikan\. Data tidak akan tersimpan dua kali\./)).toBeDefined();
        expect(screen.getByRole("button", { name: "Periksa Data" })).toBeDefined();
        expect(screen.getByRole("button", { name: "Kirim Ulang" })).toBeDefined();
        expect(screen.queryByRole("button", { name: "Simpan" })).toBeNull();
        expect(nameField().readOnly).toBe(true);
        expect(store.get(errorAtom).message).toBe("");
        expect(onOpenChange).not.toHaveBeenCalled();
    });

    it("Kirim Ulang that answers 201 closes the panel and shows the success toast (AC10)", async () => {
        const { store, onOpenChange } = setup();
        await loseCreate();
        createMock.mockResolvedValueOnce({ id: 1, name: "Box", slug: "box" });

        click("Kirim Ulang");

        await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
        expect(createMock.mock.calls).toEqual([
            [{ name: "Box" }, expect.any(Function)],
            [{ name: "Box" }, expect.any(Function)],
        ]);
        expect(store.get(notificationAtom)).toMatchObject({ title: "Tambah Unit" });
    });

    it("a create resend that answers 409 shows the name-taken message and stays uncertain (AC11 a)", async () => {
        const { onOpenChange, store } = setup();
        await loseCreate();
        createMock.mockRejectedValueOnce(nameTaken());

        click("Kirim Ulang");

        expect(await screen.findByText(NAME_TAKEN_UNCERTAIN)).toBeDefined();
        expect(screen.getByText(UNCERTAIN_TITLE)).toBeDefined();
        expect(screen.getByRole("button", { name: "Kirim Ulang" })).toBeDefined();
        expect(onOpenChange).not.toHaveBeenCalled();
        expect(store.get(errorAtom).message).toBe("");
    });

    it("Periksa Data closes the panel without a question and hands the sent name to the list (AC11 b)", async () => {
        const { onOpenChange, onCheckData } = setup();
        await loseCreate("Box");

        click("Periksa Data");

        expect(onCheckData).toHaveBeenCalledWith("Box");
        expect(onOpenChange).toHaveBeenCalledWith(false);
        expect(screen.queryByText("Tutup tanpa memastikan status?")).toBeNull();
    });

    it("Periksa Data lets the list search navigation pass the panel guard (QA Q1)", async () => {
        const { onCheckData } = setup();
        await loseCreate("Box");
        // While uncertain, the guard blocks a navigation.
        expect(blocker.shouldBlockFn?.()).toBe(true);

        click("Periksa Data");

        expect(onCheckData).toHaveBeenCalledWith("Box");
        // The debounced search commit of the list is a navigation: the guard must not block it.
        expect(blocker.shouldBlockFn?.()).toBe(false);
    });

    it("a rename resend that answers 409 shows the name-taken message and stays uncertain (AC11 c)", async () => {
        detailMock.mockResolvedValue({ id: 7, name: "Gram", slug: "gram" });
        updateMock.mockRejectedValueOnce(lostAnswer()).mockRejectedValueOnce(nameTaken());
        const { onOpenChange } = setup({ id: 7 });
        await waitFor(() => expect(nameField().value).toBe("Gram"));
        typeName("Kg");
        click("Simpan");
        await screen.findByText(UNCERTAIN_TITLE);

        click("Kirim Ulang");

        expect(await screen.findByText(NAME_TAKEN_UNCERTAIN)).toBeDefined();
        expect(updateMock.mock.calls).toEqual([
            [7, { name: "Kg" }, expect.any(Function)],
            [7, { name: "Kg" }, expect.any(Function)],
        ]);
        expect(onOpenChange).not.toHaveBeenCalled();
    });

    it("a resend that answers 403 stays uncertain (AC11 d)", async () => {
        const { store } = setup();
        await loseCreate();
        createMock.mockRejectedValueOnce(new ApiClientError(403, "Forbidden", { code: "FORBIDDEN", message: "Forbidden" }));

        click("Kirim Ulang");

        await waitFor(() => expect(createMock).toHaveBeenCalledTimes(2));
        expect(await screen.findByText(UNCERTAIN_TITLE)).toBeDefined();
        expect((screen.getByRole("button", { name: "Kirim Ulang" }) as HTMLButtonElement).disabled).toBe(true);
        expect(store.get(errorAtom).message).toBe("");
    });

    it("the guard ends with the panel: after Tutup on the uncertain close the blocker no longer blocks (QA Q2 a)", async () => {
        setupHost();
        await loseCreate();
        click("Batal");
        click("Tutup");
        await waitFor(() => expect(screen.queryByLabelText(/Nama Unit/)).toBeNull());

        expect(guardIsOff()).toBe(true);
    });

    it("a panel closed from outside while uncertain reopens with the sent name, read-only, and the notice (QA F1)", async () => {
        setupHost();
        await loseCreate("Box");

        fireEvent.click(screen.getByText("Tutup dari luar")); // the modal hides it from the role query
        await waitFor(() => expect(screen.queryByLabelText(/Nama Unit/)).toBeNull());
        click("Buka");

        expect(nameField().value).toBe("Box");
        expect(nameField().readOnly).toBe(true);
        expect(screen.getByText(UNCERTAIN_TITLE)).toBeDefined();
    });

    it("after Buang and a reopen, a new typed name is guarded again (QA Q2 b)", async () => {
        setupHost();
        typeName("Box");
        click("Batal");
        click("Buang");
        await waitFor(() => expect(screen.queryByLabelText(/Nama Unit/)).toBeNull());

        click("Buka");
        typeName("Kg");

        expect(blocker.shouldBlockFn?.()).toBe(true);
    });

    it("asks 'Buang perubahan?' when the user closes a changed form that is not uncertain", async () => {
        const { onOpenChange } = setup();
        typeName("Box");

        click("Batal");

        expect(await screen.findByText("Buang perubahan?")).toBeDefined();
        expect(onOpenChange).not.toHaveBeenCalled();
        expect(blocker.shouldBlockFn?.()).toBe(true);
    });

    it("asks 'Tutup tanpa memastikan status?' when the user closes while uncertain", async () => {
        const { onOpenChange } = setup();
        await loseCreate();

        click("Batal");

        expect(await screen.findByText("Tutup tanpa memastikan status?")).toBeDefined();
        expect(onOpenChange).not.toHaveBeenCalled();

        click("Tutup");

        await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    });
});
