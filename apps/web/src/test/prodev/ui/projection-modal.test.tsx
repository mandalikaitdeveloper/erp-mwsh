/** @vitest-environment jsdom */
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Provider as JotaiProvider } from "jotai";
import { createStore } from "jotai/vanilla";
import type { ComponentProps } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ResponseProdevBomDTO, ResponseProdevProjectionDTO } from "@erp/shared/prodev/projection.schema";
import { ApiClientError } from "@/lib/api";
import { errorAtom } from "@/shared/store";
import { emptyProjectionFormValues } from "@/features/prodev/projection-form.schema";

globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
Element.prototype.scrollIntoView ??= () => {};

const GROUP = "0b9e4a52-1f0c-4a6e-8b7e-2f5d3c1a9e10";
const PROJECTION_ID = "1c0f5b63-2a1d-4b7f-9c8f-3a6e4d2b0f21";

const sales = Array.from({ length: 6 }, (_, i) => ({ year: 2026, month: i + 1, qty: 10 }));

const fixtures = vi.hoisted(() => {
    const fg = (slug: string, code: string, name: string, role: "MAIN_BOTTLE" | "VIAL" | "ATOMIZER" | "SINGLE") => ({
        fg_slug: slug,
        fg_code: code,
        fg_name: name,
        suggested_role: role,
    });
    return {
        referenceGroups: [{ id: "0b9e4a52-1f0c-4a6e-8b7e-2f5d3c1a9e10", name: "SERENITY", member_count: 4 }],
        referenceMembers: [
            { fg_slug: "ref-100", fg_code: "R100", fg_name: "SERENITY 100", role: "MAIN_BOTTLE", status: "ACTIVE" },
            { fg_slug: "ref-2", fg_code: "R2", fg_name: "SERENITY 2", role: "VIAL", status: "ACTIVE" },
            { fg_slug: "ref-atomizer", fg_code: "RA", fg_name: "SERENITY ATOMIZER", role: "ATOMIZER", status: "FAVOURITE" },
            { fg_slug: "ref-30", fg_code: "R30", fg_name: "SERENITY 30", role: "SINGLE", status: "ACTIVE" },
        ],
        fgOptions: [
            fg("aurora-100", "PP100E-AURORA", "AURORA 100", "MAIN_BOTTLE"),
            fg("aurora-2", "V2E-AURORA", "AURORA 2", "VIAL"),
            fg("aurora", "ATM-AURORA", "AURORA", "ATOMIZER"),
            fg("borealis-100", "PP100E-BOREALIS", "BOREALIS 100", "MAIN_BOTTLE"),
        ],
        rmOptions: [
            { slug: "rm-a", name: "Botol 100", barcode: null, unit: "pcs" },
            { slug: "rm-b", name: "Parfum", barcode: "8991", unit: "ml" },
        ],
        fgRows: [
            { reference_fg_slug: "ref-100", reference_fg_code: "R100", reference_fg_name: "SERENITY 100", reference_role: "MAIN_BOTTLE", fg: fg("aurora-100", "PP100E-AURORA", "AURORA 100", "MAIN_BOTTLE"), is_extra: false },
            { reference_fg_slug: "ref-2", reference_fg_code: "R2", reference_fg_name: "SERENITY 2", reference_role: "VIAL", fg: fg("aurora-2", "V2E-AURORA", "AURORA 2", "VIAL"), is_extra: false },
            { reference_fg_slug: "ref-atomizer", reference_fg_code: "RA", reference_fg_name: "SERENITY ATOMIZER", reference_role: "ATOMIZER", fg: fg("aurora", "ATM-AURORA", "AURORA", "ATOMIZER"), is_extra: false },
            { reference_fg_slug: "ref-30", reference_fg_code: "R30", reference_fg_name: "SERENITY 30", reference_role: "SINGLE", fg: null, is_extra: false },
        ],
        create: vi.fn(),
        update: vi.fn(),
        loadRows: vi.fn(),
        loadBom: vi.fn(),
        detail: { projection: undefined as unknown, isError: false, refetch: vi.fn() },
        bom: { data: undefined as unknown, isError: false, refetch: vi.fn() },
    };
});

vi.mock("@/features/prodev/use.projection", () => ({
    useFormProdevProjection: () => ({
        create: { mutateAsync: fixtures.create, isPending: false },
        update: { mutateAsync: fixtures.update, isPending: false },
    }),
    useProdevProjection: () => fixtures.detail,
    useProdevBom: () => fixtures.bom,
}));

vi.mock("@/features/prodev/use.option", () => ({
    useProdevReferenceGroups: () => ({ data: { items: fixtures.referenceGroups }, isLoading: false }),
    useProdevReferenceMembers: () => ({
        data: { items: fixtures.referenceMembers.map((member) => ({ ...member, sales })) },
        isLoading: false,
        isError: false,
        refetch: vi.fn(),
    }),
    useProdevFgOptions: () => ({ data: { items: fixtures.fgOptions }, isLoading: false }),
    useProdevRmOptions: () => ({ data: { items: fixtures.rmOptions }, isLoading: false }),
    useProdevFgOptionRowsLoader: () => fixtures.loadRows,
    useProdevReferenceBomLoader: () => fixtures.loadBom,
}));

import { ProjectionModal } from "@/features/prodev/components/projection-modal";

const COPIED_ITEMS = [
    { rm_slug: "rm-a", rm_name: "Botol 100", rm_barcode: null, rm_unit: "pcs", quantity: 1, use_size_calc: false },
    { rm_slug: "rm-b", rm_name: "Parfum", rm_barcode: "8991", rm_unit: "ml", quantity: 30, use_size_calc: true },
];

function renderModal(props: Partial<ComponentProps<typeof ProjectionModal>> = {}) {
    const onOpenChange = vi.fn();
    const store = createStore();
    render(
        <JotaiProvider store={store}>
            <ProjectionModal open onOpenChange={onOpenChange} {...props} />
        </JotaiProvider>,
    );
    return { onOpenChange, store };
}

const button = (name: string | RegExp) => screen.getByRole("button", { name });
const checkbox = (name: string) => screen.getByRole("checkbox", { name });

async function pick(comboboxName: string | RegExp, optionName: string | RegExp) {
    fireEvent.click(screen.getByRole("combobox", { name: comboboxName }));
    fireEvent.click(await screen.findByRole("option", { name: optionName }));
}

/** Types the group name, picks the reference group, and presses "Lanjut" to reach step 2. */
async function goToStep2(groupName = "Aurora") {
    fireEvent.change(screen.getByLabelText(/Nama grup baru/), { target: { value: groupName } });
    await pick(/Grup referensi/, /SERENITY/);
    fireEvent.click(button("Lanjut"));
    await screen.findByTestId("member-row-0");
}

const currentStepText = () => document.querySelector('[aria-current="step"]')?.textContent ?? "";

function savedProjection(overrides: Partial<ResponseProdevProjectionDTO> = {}): ResponseProdevProjectionDTO {
    return {
        id: PROJECTION_ID,
        group_id: "g1",
        group_name: "Aurora",
        reference_group_id: GROUP,
        reference_group_name: "SERENITY",
        launch_month: 2,
        launch_year: 2027,
        horizon: 3,
        status: "OPEN",
        version: 3,
        member_count: 1,
        work_order_count: 0,
        draft_work_order_count: 0,
        has_forecast: false,
        finished_at: null,
        finished_by: null,
        created_by: "Mika",
        updated_by: null,
        created_at: new Date("2026-11-01T03:00:00Z"),
        updated_at: new Date("2026-11-02T03:00:00Z"),
        members: [
            { fg_slug: "aurora-100", fg_code: "PP100E-AURORA", fg_name: "AURORA 100", role: "MAIN_BOTTLE", reference_fg_slug: "ref-100", reference_fg_code: "R100", reference_fg_name: "SERENITY 100" },
        ],
        ...overrides,
    };
}

const savedBom: ResponseProdevBomDTO = {
    members: [
        {
            fg_slug: "aurora-100",
            fg_code: "PP100E-AURORA",
            fg_name: "AURORA 100",
            items: [{ rm_slug: "rm-saved", rm_name: "RM Tersimpan", rm_barcode: null, rm_unit: "g", quantity: 7, use_size_calc: false }],
        },
    ],
};

function openEdit(step = 2, projection = savedProjection(), bom = savedBom) {
    fixtures.detail.projection = projection;
    fixtures.bom.data = bom;
    return renderModal({ projectionId: PROJECTION_ID, initialStep: step });
}

beforeEach(() => {
    vi.clearAllMocks();
    fixtures.detail.projection = undefined;
    fixtures.detail.isError = false;
    fixtures.bom.data = undefined;
    fixtures.bom.isError = false;
    fixtures.loadRows.mockResolvedValue(fixtures.fgRows);
    fixtures.loadBom.mockImplementation(async (slug: string) => ({
        fg_slug: slug,
        fg_code: null,
        fg_name: slug,
        items: COPIED_ITEMS,
        item_count: COPIED_ITEMS.length,
    }));
    fixtures.create.mockResolvedValue({});
    fixtures.update.mockResolvedValue({});
});

describe("projection modal, step 1 (AC17)", () => {
    it("blocks Lanjut until the group name and the reference group are set, and previews the reference members", async () => {
        renderModal();

        expect(currentStepText()).toContain("Grup & Referensi");
        expect((button("Lanjut") as HTMLButtonElement).disabled).toBe(true);

        fireEvent.change(screen.getByLabelText(/Nama grup baru/), { target: { value: "Aurora" } });
        expect((button("Lanjut") as HTMLButtonElement).disabled).toBe(true);

        await pick(/Grup referensi/, /SERENITY/);

        const preview = screen.getByRole("region", { name: "FG di grup referensi" });
        expect(within(preview).getAllByRole("row")).toHaveLength(5);
        const row = within(preview).getByRole("row", { name: /SERENITY ATOMIZER/ });
        expect(within(row).getByText("Atomizer")).toBeDefined();
        expect(within(row).getByText("FAVOURITE")).toBeDefined();
        expect(within(row).getByText("60")).toBeDefined();
        expect((button("Lanjut") as HTMLButtonElement).disabled).toBe(false);
    });
});

describe("projection modal, form validation (DS-N02)", () => {
    it("turns off native browser validation, so only react-hook-form and Zod show errors", () => {
        renderModal();

        const form = screen.getByLabelText(/Nama grup baru/).closest("form");

        expect(form?.noValidate).toBe(true);
    });
});

describe("projection modal, step 2 (AC17)", () => {
    it("loads the rows with the group name and the reference group, one per reference member", async () => {
        renderModal();
        await goToStep2();

        expect(fixtures.loadRows.mock.calls).toEqual([[{ groupName: "Aurora", referenceGroupId: GROUP }]]);
        expect(screen.getAllByTestId(/member-row-/)).toHaveLength(4);
        expect(screen.getByRole("combobox", { name: "FG baru baris 1" }).textContent).toContain("AURORA 100 · PP100E-AURORA");
        expect(screen.getByRole("combobox", { name: "FG baru baris 3" }).textContent).toContain("AURORA · ATM-AURORA");
        expect(screen.getByRole("combobox", { name: "FG baru baris 4" }).textContent).toContain("Pilih FG baru");
        expect(checkbox("Ikut baris 1").getAttribute("aria-checked")).toBe("true");
        expect(checkbox("Ikut baris 4").getAttribute("aria-checked")).toBe("false");
        expect(currentStepText()).toContain("FG Baru");
    });

    it("blocks Lanjut when a row takes part without an FG, and says why", async () => {
        renderModal();
        await goToStep2();
        expect((button("Lanjut") as HTMLButtonElement).disabled).toBe(false);

        fireEvent.click(checkbox("Ikut baris 4"));

        expect(await screen.findByText("Pilih FG baru atau hilangkan centang Ikut")).toBeDefined();
        expect((button("Lanjut") as HTMLButtonElement).disabled).toBe(true);

        fireEvent.click(checkbox("Ikut baris 4"));
        await waitFor(() => expect((button("Lanjut") as HTMLButtonElement).disabled).toBe(false));
    });

    it("blocks Lanjut when every row is skipped", async () => {
        renderModal();
        await goToStep2();

        for (const row of [1, 2, 3]) fireEvent.click(checkbox(`Ikut baris ${row}`));

        expect(await screen.findByText("Minimal 1 FG ikut")).toBeDefined();
        expect((button("Lanjut") as HTMLButtonElement).disabled).toBe(true);
    });

    it("offers an FG that sits in another row as disabled, and ticks Ikut when the user picks an FG for a skipped row", async () => {
        renderModal();
        await goToStep2();

        fireEvent.click(screen.getByRole("combobox", { name: "FG baru baris 4" }));
        const taken = await screen.findByRole("option", { name: /AURORA 100/ });
        expect(taken.getAttribute("aria-disabled")).toBe("true");
        fireEvent.click(await screen.findByRole("option", { name: /BOREALIS 100/ }));

        expect(screen.getByRole("combobox", { name: "FG baru baris 4" }).textContent).toContain("BOREALIS 100");
        expect(checkbox("Ikut baris 4").getAttribute("aria-checked")).toBe("true");
    });

    it("adds any other FG with a manual reference FG", async () => {
        renderModal();
        await goToStep2();

        await pick("FG baru tambahan", /BOREALIS 100/);
        expect((button("Tambah FG") as HTMLButtonElement).disabled).toBe(true);
        await pick("FG referensi untuk FG tambahan", /SERENITY 30/);
        fireEvent.click(button("Tambah FG"));

        const row = await screen.findByTestId("member-row-4");
        expect(within(row).getByText("Manual")).toBeDefined();
        expect(within(row).getByRole("combobox", { name: "FG referensi baris 5" }).textContent).toContain("SERENITY 30");
        expect(within(row).getByRole("combobox", { name: "FG baru baris 5" }).textContent).toContain("BOREALIS 100");
        expect(checkbox("Ikut baris 5").getAttribute("aria-checked")).toBe("true");
    });
});

describe("projection modal, step 3 and save (AC18)", () => {
    it("copies the reference BOM for each member with an empty BOM, then saves once with the wire body", async () => {
        const { onOpenChange } = renderModal();
        await goToStep2();
        fireEvent.click(checkbox("Ikut baris 3"));
        await pick("FG baru tambahan", /BOREALIS 100/);
        await pick("FG referensi untuk FG tambahan", /SERENITY 30/);
        fireEvent.click(button("Tambah FG"));
        await screen.findByTestId("member-row-4");

        fireEvent.click(button("Lanjut"));

        expect(await screen.findByRole("tab", { name: "AURORA 100" })).toBeDefined();
        expect(screen.getAllByRole("tab").map((tab) => tab.textContent)).toEqual(["AURORA 100", "AURORA 2", "BOREALIS 100"]);
        await waitFor(() => expect(button("Lanjut") as HTMLButtonElement).toHaveProperty("disabled", false));
        expect(fixtures.loadBom.mock.calls).toEqual([["ref-100"], ["ref-2"], ["ref-30"]]);
        expect(screen.getByText("BOM disalin dari SERENITY 100. Periksa dan ubah bila berbeda.")).toBeDefined();
        expect(screen.getByRole("combobox", { name: "RM baris 2" }).textContent).toContain("Parfum");
        expect((checkbox("Hitung per ukuran baris 2")).getAttribute("aria-checked")).toBe("true");

        fireEvent.change(screen.getByRole("spinbutton", { name: "Qty baris 1" }), { target: { value: "2.5" } });
        fireEvent.click(button("Lanjut"));
        await screen.findByText(/^Rencana:/);
        expect(screen.getByText("Jumlah FG").nextSibling?.textContent).toBe("3");
        fireEvent.click(button("Simpan"));

        await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
        const launch = emptyProjectionFormValues();
        const bom = (quantity: number) => [
            { rm_slug: "rm-a", quantity, use_size_calc: false },
            { rm_slug: "rm-b", quantity: 30, use_size_calc: true },
        ];
        expect(fixtures.create.mock.calls).toEqual([
            [
                {
                    group_name: "Aurora",
                    reference_group_id: GROUP,
                    launch_month: launch.launch_month,
                    launch_year: launch.launch_year,
                    horizon: 3,
                    members: [
                        { fg_slug: "aurora-100", reference_fg_slug: "ref-100", bom: bom(2.5) },
                        { fg_slug: "aurora-2", reference_fg_slug: "ref-2", bom: bom(1) },
                        { fg_slug: "borealis-100", reference_fg_slug: "ref-30", bom: bom(1) },
                    ],
                },
            ],
        ]);
        expect(fixtures.update).not.toHaveBeenCalled();
    });

    it("keeps the saved BOM on edit and copies only for a member without lines", async () => {
        const projection = savedProjection({
            member_count: 2,
            members: [
                ...(savedProjection().members ?? []),
                { fg_slug: "aurora-2", fg_code: "V2E-AURORA", fg_name: "AURORA 2", role: "VIAL", reference_fg_slug: "ref-2", reference_fg_code: "R2", reference_fg_name: "SERENITY 2" },
            ],
        });
        openEdit(2, projection);

        expect(await screen.findByRole("tab", { name: "AURORA 100" })).toBeDefined();
        expect(currentStepText()).toContain("BOM");
        expect(screen.getByRole("combobox", { name: "RM baris 1" }).textContent).toContain("RM Tersimpan");
        await waitFor(() => expect(fixtures.loadBom.mock.calls).toEqual([["ref-2"]]));
        expect(screen.queryByText(/BOM disalin dari/)).toBeNull();
    });

    it("asks before a re-copy replaces lines, and does not ask for an empty BOM", async () => {
        openEdit();
        await screen.findByRole("tab", { name: "AURORA 100" });

        fireEvent.click(button("Salin ulang dari referensi"));

        expect(await screen.findByText("BOM yang ada akan diganti dengan BOM dari FG referensi.")).toBeDefined();
        expect(fixtures.loadBom).not.toHaveBeenCalled();
        fireEvent.click(button("Batal"));
        await waitFor(() => expect(screen.queryByText("BOM yang ada akan diganti dengan BOM dari FG referensi.")).toBeNull());
        expect(fixtures.loadBom).not.toHaveBeenCalled();

        fireEvent.click(button("Salin ulang dari referensi"));
        fireEvent.click(await screen.findByRole("button", { name: "Salin ulang" }));

        await waitFor(() => expect(fixtures.loadBom.mock.calls).toEqual([["ref-100"]]));
        expect(await screen.findByText("BOM disalin dari SERENITY 100. Periksa dan ubah bila berbeda.")).toBeDefined();
        expect(screen.getByRole("combobox", { name: "RM baris 1" }).textContent).toContain("Botol 100");

        fireEvent.click(button("Hapus baris RM 2"));
        fireEvent.click(button("Hapus baris RM 1"));
        fireEvent.click(button("Salin ulang dari referensi"));

        await waitFor(() => expect(fixtures.loadBom).toHaveBeenCalledTimes(2));
        expect(screen.queryByText("BOM yang ada akan diganti dengan BOM dari FG referensi.")).toBeNull();
    });

    it("asks before a changed reference FG of a manual row clears its BOM", async () => {
        renderModal();
        await goToStep2();
        await pick("FG baru tambahan", /BOREALIS 100/);
        await pick("FG referensi untuk FG tambahan", /SERENITY 30/);
        fireEvent.click(button("Tambah FG"));
        await screen.findByTestId("member-row-4");
        fireEvent.click(button("Lanjut"));
        await waitFor(() => expect(fixtures.loadBom).toHaveBeenCalledTimes(4));
        await waitFor(() => expect((button("Lanjut") as HTMLButtonElement).disabled).toBe(false));
        fireEvent.click(button("Kembali"));
        await screen.findByTestId("member-row-4");

        await pick("FG referensi baris 5", /SERENITY 2$/);

        expect(await screen.findByText("Ganti FG referensi?")).toBeDefined();
        fireEvent.click(button("Batal"));
        await waitFor(() => expect(screen.queryByText("Ganti FG referensi?")).toBeNull());
        expect(screen.getByRole("combobox", { name: "FG referensi baris 5" }).textContent).toContain("SERENITY 30");

        await pick("FG referensi baris 5", /SERENITY 2$/);
        fireEvent.click(await screen.findByRole("button", { name: "Ganti" }));

        await waitFor(() =>
            expect(screen.getByRole("combobox", { name: "FG referensi baris 5" }).textContent).toContain("SERENITY 2"),
        );
        fireEvent.click(button("Lanjut"));
        await waitFor(() => expect(fixtures.loadBom).toHaveBeenLastCalledWith("ref-2"));
        expect(fixtures.loadBom).toHaveBeenCalledTimes(5);
    });

    it("asks before a changed group reloads rows that hold a BOM", async () => {
        renderModal();
        await goToStep2();
        fireEvent.click(button("Lanjut"));
        await waitFor(() => expect((button("Lanjut") as HTMLButtonElement).disabled).toBe(false));
        fireEvent.click(button("Kembali"));
        fireEvent.click(button("Kembali"));
        fireEvent.change(screen.getByLabelText(/Nama grup baru/), { target: { value: "Borealis" } });

        fireEvent.click(button("Lanjut"));

        expect(await screen.findByText("Muat ulang baris FG?")).toBeDefined();
        expect(fixtures.loadRows).toHaveBeenCalledTimes(1);
        fireEvent.click(await screen.findByRole("button", { name: "Muat ulang" }));
        await waitFor(() => expect(fixtures.loadRows).toHaveBeenCalledTimes(2));
        expect(fixtures.loadRows).toHaveBeenLastCalledWith({ groupName: "Borealis", referenceGroupId: GROUP });
    });
});

describe("projection modal, edit", () => {
    it("shows the plan range and saves with the saved id and version", async () => {
        const { onOpenChange } = openEdit(3);

        expect(await screen.findByText("Rencana: Feb 2027 – Apr 2027")).toBeDefined();
        expect(currentStepText()).toContain("Periode");
        fireEvent.click(button("Simpan"));

        await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
        expect(fixtures.update.mock.calls).toEqual([
            [
                {
                    id: PROJECTION_ID,
                    body: {
                        group_name: "Aurora",
                        reference_group_id: GROUP,
                        launch_month: 2,
                        launch_year: 2027,
                        horizon: 3,
                        members: [
                            { fg_slug: "aurora-100", reference_fg_slug: "ref-100", bom: [{ rm_slug: "rm-saved", quantity: 7, use_size_calc: false }] },
                        ],
                        version: 3,
                    },
                },
            ],
        ]);
        expect(fixtures.create).not.toHaveBeenCalled();
    });

    it("shows a loading state, then an error with a retry", async () => {
        fixtures.detail.isError = true;
        renderModal({ projectionId: PROJECTION_ID });

        expect(await screen.findByText("Proyeksi gagal dimuat")).toBeDefined();
        fireEvent.click(button("Coba lagi"));
        expect(fixtures.detail.refetch).toHaveBeenCalledTimes(1);
        expect(fixtures.bom.refetch).toHaveBeenCalledTimes(1);
    });
});

describe("projection modal, close", () => {
    it("closes at once when nothing changed", () => {
        const { onOpenChange } = renderModal();

        fireEvent.click(button("Batal"));

        expect(onOpenChange.mock.calls).toEqual([[false]]);
        expect(screen.queryByText("Perubahan belum disimpan.")).toBeNull();
    });

    it("asks to confirm when a field changed, and keeps the modal on cancel", async () => {
        const { onOpenChange } = renderModal();
        fireEvent.change(screen.getByLabelText(/Nama grup baru/), { target: { value: "Aurora" } });

        fireEvent.click(button("Batal"));

        expect(await screen.findByText("Perubahan belum disimpan.")).toBeDefined();
        expect(onOpenChange).not.toHaveBeenCalled();
        fireEvent.click(button("Batal"));
        await waitFor(() => expect(screen.queryByText("Perubahan belum disimpan.")).toBeNull());
        expect(onOpenChange).not.toHaveBeenCalled();

        fireEvent.click(button("Batal"));
        fireEvent.click(await screen.findByRole("button", { name: "Tutup" }));
        await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    });

    it("asks to confirm on Escape when a field changed", async () => {
        const { onOpenChange } = renderModal();
        fireEvent.change(screen.getByLabelText(/Nama grup baru/), { target: { value: "Aurora" } });

        fireEvent.keyDown(document.body, { key: "Escape" });

        expect(await screen.findByText("Perubahan belum disimpan.")).toBeDefined();
        expect(onOpenChange).not.toHaveBeenCalled();
    });
});

describe("projection modal, server errors", () => {
    const failWith = (error: ApiClientError) => fixtures.update.mockRejectedValueOnce(error);

    it("opens the BOM step for a 422 on a BOM line and shows the message on the field", async () => {
        failWith(new ApiClientError(422, "Validasi gagal", { details: [{ path: ["members", 0, "bom", 0, "quantity"], message: "Kuantitas minimal 0.000001" }] }));
        openEdit(3);
        await screen.findByText(/^Rencana:/);

        fireEvent.click(button("Simpan"));

        expect(await screen.findByText("Kuantitas minimal 0.000001")).toBeDefined();
        expect(currentStepText()).toContain("BOM");
        expect(fixtures.update).toHaveBeenCalledTimes(1);
    });

    it("opens step 1 for a 422 on the group name", async () => {
        failWith(new ApiClientError(422, "Validasi gagal", { details: [{ path: "group_name", message: "Nama grup sudah dipakai" }] }));
        openEdit(3);
        await screen.findByText(/^Rencana:/);

        fireEvent.click(button("Simpan"));

        expect(await screen.findByText("Nama grup sudah dipakai")).toBeDefined();
        expect(currentStepText()).toContain("Grup & Referensi");
    });

    it("opens the FG step with the message of a 400 that has no field", async () => {
        failWith(new ApiClientError(400, "FG AURORA 100 bukan NEW_LAUNCHING"));
        openEdit(3);
        await screen.findByText(/^Rencana:/);

        fireEvent.click(button("Simpan"));

        expect(await screen.findByText("FG AURORA 100 bukan NEW_LAUNCHING")).toBeDefined();
        expect(currentStepText()).toContain("FG Baru");
    });

    // A raw error can name internals. The toast and the inline message show only an ApiClientError message (security F4).
    const INTERNAL = "Cannot read properties of undefined (reading 'items')";

    it("shows a generic toast when the save throws a plain error", async () => {
        fixtures.update.mockRejectedValueOnce(new Error(INTERNAL));
        const { store } = openEdit(3);
        await screen.findByText(/^Rencana:/);

        fireEvent.click(button("Simpan"));

        await waitFor(() => expect(store.get(errorAtom).message).toBe("Gagal menyimpan Proyeksi"));
    });

    it("shows a generic toast when the FG rows load throws a plain error", async () => {
        fixtures.loadRows.mockRejectedValueOnce(new Error(INTERNAL));
        const { store } = renderModal();

        fireEvent.change(screen.getByLabelText(/Nama grup baru/), { target: { value: "Aurora" } });
        await pick(/Grup referensi/, /SERENITY/);
        fireEvent.click(button("Lanjut"));

        await waitFor(() => expect(store.get(errorAtom).message).toBe("FG baru gagal dimuat"));
    });

    it("shows a generic message when the reference BOM load throws a plain error", async () => {
        fixtures.loadBom.mockRejectedValueOnce(new Error(INTERNAL));
        openEdit(2, savedProjection(), { members: [{ ...savedBom.members[0], items: [] }] });

        expect(await screen.findByText("BOM referensi gagal dimuat")).toBeDefined();
        expect(screen.queryByText(INTERNAL)).toBeNull();
    });

    it("keeps the backend message when the reference BOM load throws an ApiClientError", async () => {
        fixtures.loadBom.mockRejectedValueOnce(new ApiClientError(404, "BOM referensi tidak ditemukan"));
        openEdit(2, savedProjection(), { members: [{ ...savedBom.members[0], items: [] }] });

        expect(await screen.findByText("BOM referensi tidak ditemukan")).toBeDefined();
    });

    it("keeps the step and shows a 409 as a form message", async () => {
        failWith(new ApiClientError(409, "Versi proyeksi sudah berubah"));
        openEdit(3);
        await screen.findByText(/^Rencana:/);

        fireEvent.click(button("Simpan"));

        expect(await screen.findByText("Versi proyeksi sudah berubah")).toBeDefined();
        expect(currentStepText()).toContain("Periode");
    });
});
