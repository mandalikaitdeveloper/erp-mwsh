/** @vitest-environment jsdom */
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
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
const ADOPT = "5c2f7a10-3d4e-4b6f-9a1c-7e8d9f0a1b2c";
const OTHER_GROUP = "7d3a9b21-4c5e-4f60-8b1d-9e0f1a2b3c4d";

const sales = Array.from({ length: 6 }, (_, i) => ({ year: 2026, month: i + 1, qty: 10 }));

const fixtures = vi.hoisted(() => {
    const fg = (slug: string, code: string, name: string, role: "MAIN_BOTTLE" | "VIAL" | "ATOMIZER" | "SINGLE") => ({
        fg_slug: slug,
        fg_code: code,
        fg_name: name,
        suggested_role: role,
    });
    const newFg = (slug: string, code: string, name: string, role: "MAIN_BOTTLE" | "VIAL" | "ATOMIZER" | "SINGLE", abbreviation: string) => ({
        kind: "NEW_FG" as const,
        reference_fg_slug: slug,
        reference_fg_code: `${code}-HOL`,
        reference_fg_name: name,
        reference_role: role,
        fg: null,
        suggested_code: `${code}-${abbreviation}`,
        is_extra: false,
    });
    return {
        referenceGroups: [
            { id: "0b9e4a52-1f0c-4a6e-8b7e-2f5d3c1a9e10", name: "SERENITY", member_count: 4 },
            { id: "7d3a9b21-4c5e-4f60-8b1d-9e0f1a2b3c4d", name: "AQUA", member_count: 4 },
        ],
        // Most members are WOMEN, so the default gender is "Wanita" (BR24).
        referenceMembers: [
            { fg_slug: "ref-100", fg_code: "R100", fg_name: "SERENITY 100", role: "MAIN_BOTTLE", status: "ACTIVE", gender: "WOMEN" },
            { fg_slug: "ref-2", fg_code: "R2", fg_name: "SERENITY 2", role: "VIAL", status: "ACTIVE", gender: "WOMEN" },
            { fg_slug: "ref-atomizer", fg_code: "RA", fg_name: "SERENITY ATOMIZER", role: "ATOMIZER", status: "FAVOURITE", gender: "MEN" },
            { fg_slug: "ref-30", fg_code: "R30", fg_name: "SERENITY 30", role: "SINGLE", status: "ACTIVE", gender: "UNISEX" },
        ],
        rmOptions: [
            { slug: "rm-a", name: "Botol 100", barcode: null, unit: "pcs" },
            { slug: "rm-b", name: "Parfum", barcode: "8991", unit: "ml" },
        ],
        // A new group "Aurora" with abbreviation AUR: every reference member offers a new FG (AC22).
        fgRows: [
            newFg("ref-100", "R100", "SERENITY 100", "MAIN_BOTTLE", "AUR"),
            newFg("ref-2", "R2", "SERENITY 2", "VIAL", "AUR"),
            newFg("ref-atomizer", "RA", "SERENITY ATOMIZER", "ATOMIZER", "AUR"),
            newFg("ref-30", "R30", "SERENITY 30", "SINGLE", "AUR"),
        ],
        // The adoption of MAGNETISM: an FG per matched role, a new FG for the rest, and an FG whose role the reference lacks (AC24, AC29).
        adoptRows: [
            { kind: "ADOPTED" as const, reference_fg_slug: "ref-100", reference_fg_code: "R100-HOL", reference_fg_name: "SERENITY 100", reference_role: "MAIN_BOTTLE" as const, fg: fg("pu120e-mag", "PU120E-MAG", "MAGNETISM", "MAIN_BOTTLE"), suggested_code: null, is_extra: false },
            newFg("ref-2", "R2", "SERENITY 2", "VIAL", "MAG"),
            { kind: "ADOPTED" as const, reference_fg_slug: null, reference_fg_code: null, reference_fg_name: null, reference_role: null, fg: fg("a10m-mag", "A10M-MAG", "MAGNETISM", "ATOMIZER"), suggested_code: null, is_extra: false },
        ],
        adoptableGroups: [] as { id: string; name: string; member_count: number; default_abbreviation: string | null }[],
        create: vi.fn(),
        update: vi.fn(),
        loadRows: vi.fn(),
        loadBom: vi.fn(),
        loadReferenceMembers: vi.fn(),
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
    useProdevAdoptableGroups: () => ({ data: { items: fixtures.adoptableGroups }, isLoading: false, isError: false, refetch: vi.fn() }),
    useProdevRmOptions: () => ({ data: { items: fixtures.rmOptions }, isLoading: false }),
    useProdevReferenceMembersLoader: () => fixtures.loadReferenceMembers,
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

/** Types the group name and the abbreviation, picks the reference group, and presses "Lanjut" to reach step 2. */
async function goToStep2(groupName = "Aurora", abbreviation = "AUR") {
    fireEvent.change(screen.getByLabelText(/Nama grup baru/), { target: { value: groupName } });
    fireEvent.change(screen.getByLabelText(/Singkatan kode/), { target: { value: abbreviation } });
    await pick(/Grup referensi/, /SERENITY/);
    fireEvent.click(button("Lanjut"));
    await screen.findByTestId("member-row-0");
}

/** Adopts MAGNETISM with the reference group and presses "Lanjut" to reach step 2. */
async function goToStep2Adopting() {
    fireEvent.click(screen.getByRole("radio", { name: "Pakai grup New Launching yang sudah ada" }));
    await pick(/Grup New Launching/, "MAGNETISM · 3 FG");
    await pick(/Grup referensi/, /SERENITY/);
    fireEvent.click(button("Lanjut"));
    await screen.findByTestId("member-row-0");
}

const codeInput = (row: number) => screen.getByRole("textbox", { name: `Kode FG baru baris ${row}` }) as HTMLInputElement;
const isDisabled = (element: HTMLElement) => element.hasAttribute("disabled") || element.getAttribute("data-disabled") !== null;

/** "+ Tambah FG baru": types the code, picks the reference FG, and adds the row. */
async function addNewFg(code: string, reference: RegExp) {
    const rows = screen.getAllByTestId(/member-row-/).length;
    fireEvent.change(screen.getByRole("textbox", { name: "Kode FG baru tambahan" }), { target: { value: code } });
    await pick("FG referensi untuk FG baru tambahan", reference);
    fireEvent.click(button("Tambah FG baru"));
    await screen.findByTestId(`member-row-${rows}`);
}

/** From step 2: Lanjut to the BOM step (copies finish), Lanjut to the period step. */
async function goFromStep2ToStep4() {
    fireEvent.click(button("Lanjut"));
    await waitFor(() => expect((button("Lanjut") as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(button("Lanjut"));
    await screen.findByText(/^Rencana:/);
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
        group_adopted: false,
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
        default_abbreviation: "AURORA",
        gender: "MEN",
        members: [
            { fg_slug: "aurora-100", fg_code: "PP100E-AURORA", fg_name: "AURORA 100", role: "MAIN_BOTTLE", reference_fg_slug: "ref-100", reference_fg_code: "R100", reference_fg_name: "SERENITY 100", fg_created: true },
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

/** An adopted group whose lowest code has no `-`, so the detail has no default abbreviation (BR24). */
function adoptedProjection(): ResponseProdevProjectionDTO {
    return savedProjection({
        group_id: ADOPT,
        group_name: "MAGNETISM",
        group_adopted: true,
        default_abbreviation: null,
        gender: "WOMEN",
        members: [
            { fg_slug: "pu120e", fg_code: "PU120E", fg_name: "MAGNETISM", role: "MAIN_BOTTLE", reference_fg_slug: "ref-100", reference_fg_code: "R100", reference_fg_name: "SERENITY 100", fg_created: false },
        ],
    });
}

const adoptedBom: ResponseProdevBomDTO = {
    members: [{ fg_slug: "pu120e", fg_code: "PU120E", fg_name: "MAGNETISM", items: savedBom.members[0]?.items ?? [] }],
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
    fixtures.adoptableGroups = [{ id: ADOPT, name: "MAGNETISM", member_count: 3, default_abbreviation: "MAG" }];
    fixtures.loadRows.mockResolvedValue(fixtures.fgRows);
    fixtures.loadReferenceMembers.mockResolvedValue(fixtures.referenceMembers.map((member) => ({ ...member, sales })));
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

describe("projection modal, step 1 (BR1, BR25)", () => {
    it("starts in the new group mode and asks the name, the abbreviation, and the gender", () => {
        renderModal();

        expect(screen.getByRole("radio", { name: "Buat grup baru" }).getAttribute("aria-checked")).toBe("true");
        expect(screen.getByRole("radio", { name: "Pakai grup New Launching yang sudah ada" }).getAttribute("aria-checked")).toBe("false");
        expect(screen.getByLabelText(/Nama grup baru/)).toBeDefined();
        expect(screen.getByLabelText(/Singkatan kode/)).toBeDefined();
        expect(screen.getByRole("combobox", { name: /Gender/ }).textContent).toContain("Unisex");
        expect(screen.queryByRole("combobox", { name: /Grup New Launching/ })).toBeNull();
    });

    it("lists the adoptable groups with their FG count and fills the default abbreviation (AC24)", async () => {
        renderModal();

        fireEvent.click(screen.getByRole("radio", { name: "Pakai grup New Launching yang sudah ada" }));
        expect(screen.queryByLabelText(/Nama grup baru/)).toBeNull();
        await pick(/Grup New Launching/, "MAGNETISM · 3 FG");

        expect((screen.getByLabelText(/Singkatan kode/) as HTMLInputElement).value).toBe("MAG");
        await pick(/Grup referensi/, /SERENITY/);
        expect((button("Lanjut") as HTMLButtonElement).disabled).toBe(false);
    });

    it("shows a 409 'group in use' of an adoption on step 1", async () => {
        fixtures.loadRows.mockResolvedValue(fixtures.adoptRows.slice(0, 2));
        fixtures.create.mockRejectedValueOnce(new ApiClientError(409, "Grup MAGNETISM sudah dipakai Proyeksi lain"));
        renderModal();
        fireEvent.click(screen.getByRole("radio", { name: "Pakai grup New Launching yang sudah ada" }));
        await pick(/Grup New Launching/, "MAGNETISM · 3 FG");
        await pick(/Grup referensi/, /SERENITY/);
        fireEvent.click(button("Lanjut"));
        await screen.findByTestId("member-row-0");
        fireEvent.click(button("Lanjut"));
        await waitFor(() => expect((button("Lanjut") as HTMLButtonElement).disabled).toBe(false));
        fireEvent.click(button("Lanjut"));
        await screen.findByText(/^Rencana:/);

        fireEvent.click(button("Simpan"));

        expect(await screen.findByText("Grup MAGNETISM sudah dipakai Proyeksi lain")).toBeDefined();
        expect(currentStepText()).toContain("Grup & Referensi");
        expect(fixtures.loadRows.mock.calls).toEqual([[{ referenceGroupId: GROUP, abbreviation: "MAG", adoptGroupId: ADOPT }]]);
    });

    it("asks 'Gender FG baru' in the adoption mode and sends it in the adoption body (BR23)", async () => {
        fixtures.loadRows.mockResolvedValue(fixtures.adoptRows.slice(0, 2));
        renderModal();
        fireEvent.click(screen.getByRole("radio", { name: "Pakai grup New Launching yang sudah ada" }));
        await pick(/Grup New Launching/, "MAGNETISM · 3 FG");
        await pick(/Grup referensi/, /SERENITY/);
        await pick(/Gender FG baru/, "Pria");
        fireEvent.click(button("Lanjut"));
        await screen.findByTestId("member-row-0");
        await goFromStep2ToStep4();

        fireEvent.click(button("Simpan"));

        await waitFor(() => expect(fixtures.create).toHaveBeenCalledTimes(1));
        expect(fixtures.create.mock.calls[0]?.[0].group).toEqual({ mode: "ADOPT", group_id: ADOPT, gender: "MEN" });
    });

    it("defaults the gender to the gender of most reference members, in both modes (BR24)", async () => {
        renderModal();

        await pick(/Grup referensi/, /SERENITY/);
        await waitFor(() => expect(screen.getByRole("combobox", { name: /Gender/ }).textContent).toContain("Wanita"));
        expect(fixtures.loadReferenceMembers.mock.calls).toEqual([[GROUP]]);

        fixtures.loadReferenceMembers.mockResolvedValue(fixtures.referenceMembers.map((member) => ({ ...member, gender: "MEN", sales })));
        fireEvent.click(screen.getByRole("radio", { name: "Pakai grup New Launching yang sudah ada" }));
        await pick(/Grup referensi/, /AQUA/);
        await waitFor(() => expect(screen.getByRole("combobox", { name: /Gender FG baru/ }).textContent).toContain("Pria"));
        expect(fixtures.loadReferenceMembers.mock.calls).toEqual([[GROUP], [OTHER_GROUP]]);
    });

    it("keeps the gender the user picked when the reference members load (BR24)", async () => {
        let resolveMembers: (members: unknown[]) => void = () => {};
        fixtures.loadReferenceMembers.mockReturnValueOnce(new Promise((resolve) => (resolveMembers = resolve)));
        renderModal();

        await pick(/Grup referensi/, /SERENITY/);
        await pick(/Gender/, "Pria");
        await act(async () => resolveMembers(fixtures.referenceMembers.map((member) => ({ ...member, sales }))));

        expect(screen.getByRole("combobox", { name: /Gender/ }).textContent).toContain("Pria");
    });

    it("says so when no group can be adopted", () => {
        fixtures.adoptableGroups = [];
        renderModal();

        fireEvent.click(screen.getByRole("radio", { name: "Pakai grup New Launching yang sudah ada" }));

        expect(screen.getByText("Belum ada grup New Launching yang bisa dipakai.")).toBeDefined();
    });

    it("blocks Lanjut until the group name, the abbreviation, and the reference group are set, and previews the reference members", async () => {
        renderModal();

        expect(currentStepText()).toContain("Grup & Referensi");
        expect((button("Lanjut") as HTMLButtonElement).disabled).toBe(true);

        fireEvent.change(screen.getByLabelText(/Nama grup baru/), { target: { value: "Aurora" } });
        fireEvent.change(screen.getByLabelText(/Singkatan kode/), { target: { value: "AUR" } });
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

describe("projection modal, step 2 (BR1, BR24–BR26)", () => {
    it("shows a new FG row per reference member with its code and name, the suggested code, and the count (AC22, AC28)", async () => {
        renderModal();
        await goToStep2();

        expect(fixtures.loadRows.mock.calls).toEqual([[{ referenceGroupId: GROUP, abbreviation: "AUR", adoptGroupId: undefined }]]);
        expect(screen.getAllByTestId(/member-row-/)).toHaveLength(4);
        const first = screen.getByTestId("member-row-0");
        expect(within(first).getByText("R100-HOL")).toBeDefined();
        expect(within(first).getByText("SERENITY 100")).toBeDefined();
        expect(within(first).getByText("Baru · Aurora")).toBeDefined();
        expect(codeInput(1).value).toBe("R100-AUR");
        expect(codeInput(4).value).toBe("R30-AUR");
        expect(checkbox("Ikut baris 1").getAttribute("aria-checked")).toBe("true");
        expect(screen.getByText("4/20 FG")).toBeDefined();
        expect(currentStepText()).toContain("FG Baru");
    });

    it("shows an adopted FG read-only with 'Grup lama' and Ikut on and locked, next to new FG rows (AC24)", async () => {
        fixtures.loadRows.mockResolvedValue(fixtures.adoptRows);
        renderModal();
        await goToStep2Adopting();

        expect(fixtures.loadRows.mock.calls).toEqual([[{ referenceGroupId: GROUP, abbreviation: "MAG", adoptGroupId: ADOPT }]]);
        const adopted = screen.getByTestId("member-row-0");
        expect(within(adopted).getByText("PU120E-MAG · MAGNETISM")).toBeDefined();
        expect(within(adopted).getByText("Grup lama")).toBeDefined();
        expect(within(adopted).queryByRole("textbox")).toBeNull();
        expect(checkbox("Ikut baris 1").getAttribute("aria-checked")).toBe("true");
        expect(isDisabled(checkbox("Ikut baris 1"))).toBe(true);
        expect(codeInput(2).value).toBe("R2-MAG");
        expect(within(screen.getByTestId("member-row-1")).getByText("Baru · MAGNETISM")).toBeDefined();
    });

    it("needs a reference FG for an adopted FG whose role the reference lacks (AC29)", async () => {
        fixtures.loadRows.mockResolvedValue(fixtures.adoptRows);
        renderModal();
        await goToStep2Adopting();

        expect(screen.getByRole("combobox", { name: "FG referensi baris 3" }).textContent).toContain("Pilih FG referensi");
        expect((button("Lanjut") as HTMLButtonElement).disabled).toBe(true);

        await pick("FG referensi baris 3", /SERENITY ATOMIZER/);

        await waitFor(() => expect((button("Lanjut") as HTMLButtonElement).disabled).toBe(false));
    });

    it("turns new FG rows on while slots remain and keeps an off row off at 20 FG (AC31)", async () => {
        const group = Array.from({ length: 18 }, (_, i) => ({
            ...fixtures.adoptRows[0],
            fg: { ...fixtures.adoptRows[0].fg, fg_slug: `fg-${i}`, fg_code: `FG${i}-MAG` },
        }));
        fixtures.loadRows.mockResolvedValue([...fixtures.fgRows, ...group]);
        renderModal();
        await goToStep2Adopting();

        expect(screen.getByText("20/20 FG")).toBeDefined();
        expect(["1", "2", "3", "4"].map((row) => checkbox(`Ikut baris ${row}`).getAttribute("aria-checked"))).toEqual([
            "true",
            "true",
            "false",
            "false",
        ]);
        expect(isDisabled(checkbox("Ikut baris 3"))).toBe(true);
        expect(isDisabled(button("Tambah FG baru"))).toBe(true);
        expect(screen.getByText("Maksimal 20 FG per Proyeksi.")).toBeDefined();
    });

    it("keeps an edited code when the abbreviation changes and suggests the others again (BR24)", async () => {
        renderModal();
        await goToStep2();
        fireEvent.change(codeInput(1), { target: { value: "R100-SPECIAL" } });
        fireEvent.click(button("Kembali"));
        fireEvent.change(screen.getByLabelText(/Singkatan kode/), { target: { value: "BOR" } });

        fireEvent.click(button("Lanjut"));

        await screen.findByTestId("member-row-0");
        expect(codeInput(1).value).toBe("R100-SPECIAL");
        expect(codeInput(2).value).toBe("R2-BOR");
        expect(fixtures.loadRows).toHaveBeenCalledTimes(1);
    });

    it("blocks Lanjut on a code that another row has (BR24)", async () => {
        renderModal();
        await goToStep2();

        fireEvent.change(codeInput(2), { target: { value: "R100-AUR" } });

        expect(await screen.findByText("Kode FG sama dengan baris lain")).toBeDefined();
        expect((button("Lanjut") as HTMLButtonElement).disabled).toBe(true);
    });

    it("blocks Lanjut when every row is skipped", async () => {
        renderModal();
        await goToStep2();

        for (const row of [1, 2, 3, 4]) fireEvent.click(checkbox(`Ikut baris ${row}`));

        expect(await screen.findByText("Minimal 1 FG ikut")).toBeDefined();
        expect((button("Lanjut") as HTMLButtonElement).disabled).toBe(true);
    });

    it("adds a new FG with a typed code and a manual reference FG", async () => {
        renderModal();
        await goToStep2();

        fireEvent.change(screen.getByRole("textbox", { name: "Kode FG baru tambahan" }), { target: { value: "R30-EXTRA" } });
        expect(isDisabled(button("Tambah FG baru"))).toBe(true);
        await pick("FG referensi untuk FG baru tambahan", /SERENITY 30/);
        fireEvent.click(button("Tambah FG baru"));

        const row = await screen.findByTestId("member-row-4");
        expect(within(row).getByText("Manual")).toBeDefined();
        expect(within(row).getByRole("combobox", { name: "FG referensi baris 5" }).textContent).toContain("SERENITY 30");
        expect(codeInput(5).value).toBe("R30-EXTRA");
        expect(checkbox("Ikut baris 5").getAttribute("aria-checked")).toBe("true");
        expect(screen.getByText("5/20 FG")).toBeDefined();
    });

    it("shows a 400 code error from the server on its row (AC23)", async () => {
        fixtures.create.mockRejectedValueOnce(
            new ApiClientError(400, "Kode FG sudah dipakai", { details: [{ path: ["members", 1, "code"], message: "Kode R2-AUR sudah dipakai" }] }),
        );
        renderModal();
        await goToStep2();
        await goFromStep2ToStep4();

        fireEvent.click(button("Simpan"));

        expect(await screen.findByText("Kode R2-AUR sudah dipakai")).toBeDefined();
        expect(currentStepText()).toContain("FG Baru");
        expect(within(screen.getByTestId("member-row-1")).getByText("Kode R2-AUR sudah dipakai")).toBeDefined();
    });

    it("keeps the code of a saved member read-only (BR26)", async () => {
        openEdit(1);

        const row = await screen.findByTestId("member-row-0");
        expect(within(row).queryByRole("textbox")).toBeNull();
        expect(within(row).getByText("PP100E-AURORA")).toBeDefined();
        expect(isDisabled(checkbox("Ikut baris 1"))).toBe(false);
    });
});

describe("projection modal, step 3 and save (AC18)", () => {
    it("copies the reference BOM for each member with an empty BOM, then saves once with the wire body", async () => {
        const { onOpenChange } = renderModal();
        await goToStep2();
        fireEvent.click(checkbox("Ikut baris 3"));
        await addNewFg("R30-EXTRA", /SERENITY 30/);

        fireEvent.click(button("Lanjut"));

        expect(await screen.findByRole("tab", { name: "R100-AUR" })).toBeDefined();
        expect(screen.getAllByRole("tab").map((tab) => tab.textContent)).toEqual(["R100-AUR", "R2-AUR", "R30-AUR", "R30-EXTRA"]);
        await waitFor(() => expect(button("Lanjut") as HTMLButtonElement).toHaveProperty("disabled", false));
        expect(fixtures.loadBom.mock.calls).toEqual([["ref-100"], ["ref-2"], ["ref-30"], ["ref-30"]]);
        expect(screen.getByText("BOM disalin dari SERENITY 100. Periksa dan ubah bila berbeda.")).toBeDefined();
        expect(screen.getByRole("combobox", { name: "RM baris 2" }).textContent).toContain("Parfum");
        expect((checkbox("Hitung per ukuran baris 2")).getAttribute("aria-checked")).toBe("true");

        fireEvent.change(screen.getByRole("spinbutton", { name: "Qty baris 1" }), { target: { value: "2.5" } });
        fireEvent.click(button("Lanjut"));
        await screen.findByText(/^Rencana:/);
        expect(screen.getByText("Jumlah FG").nextSibling?.textContent).toBe("4");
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
                    group: { mode: "NEW", name: "Aurora", abbreviation: "AUR", gender: "WOMEN" },
                    reference_group_id: GROUP,
                    launch_month: launch.launch_month,
                    launch_year: launch.launch_year,
                    horizon: 3,
                    members: [
                        { code: "R100-AUR", reference_fg_slug: "ref-100", bom: bom(2.5) },
                        { code: "R2-AUR", reference_fg_slug: "ref-2", bom: bom(1) },
                        { code: "R30-AUR", reference_fg_slug: "ref-30", bom: bom(1) },
                        { code: "R30-EXTRA", reference_fg_slug: "ref-30", bom: bom(1) },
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
                { fg_slug: "aurora-2", fg_code: "V2E-AURORA", fg_name: "AURORA 2", role: "VIAL", reference_fg_slug: "ref-2", reference_fg_code: "R2", reference_fg_name: "SERENITY 2", fg_created: true },
            ],
        });
        openEdit(2, projection);

        expect(await screen.findByRole("tab", { name: "PP100E-AURORA" })).toBeDefined();
        expect(currentStepText()).toContain("BOM");
        expect(screen.getByRole("combobox", { name: "RM baris 1" }).textContent).toContain("RM Tersimpan");
        await waitFor(() => expect(fixtures.loadBom.mock.calls).toEqual([["ref-2"]]));
        expect(screen.queryByText(/BOM disalin dari/)).toBeNull();
    });

    it("asks before a re-copy replaces lines, and does not ask for an empty BOM", async () => {
        openEdit();
        await screen.findByRole("tab", { name: "PP100E-AURORA" });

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
        await addNewFg("R30-EXTRA", /SERENITY 30/);
        fireEvent.click(button("Lanjut"));
        await waitFor(() => expect(fixtures.loadBom).toHaveBeenCalledTimes(5));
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
        expect(fixtures.loadBom).toHaveBeenCalledTimes(6);
    });

    it("asks before a changed group mode reloads rows that hold a BOM", async () => {
        renderModal();
        await goToStep2();
        fireEvent.click(button("Lanjut"));
        await waitFor(() => expect((button("Lanjut") as HTMLButtonElement).disabled).toBe(false));
        fireEvent.click(button("Kembali"));
        fireEvent.click(button("Kembali"));
        fireEvent.click(screen.getByRole("radio", { name: "Pakai grup New Launching yang sudah ada" }));
        await pick(/Grup New Launching/, "MAGNETISM · 3 FG");

        fireEvent.click(button("Lanjut"));

        expect(await screen.findByText("Muat ulang baris FG?")).toBeDefined();
        expect(fixtures.loadRows).toHaveBeenCalledTimes(1);
        fireEvent.click(await screen.findByRole("button", { name: "Muat ulang" }));
        await waitFor(() => expect(fixtures.loadRows).toHaveBeenCalledTimes(2));
        expect(fixtures.loadRows).toHaveBeenLastCalledWith({ referenceGroupId: GROUP, abbreviation: "MAG", adoptGroupId: ADOPT });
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
                        group: { mode: "NEW", name: "Aurora", abbreviation: "AURORA", gender: "MEN" },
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

    it("prefills the abbreviation and the gender of step 1 from the detail (FS09)", async () => {
        openEdit(0);

        expect(((await screen.findByLabelText(/Singkatan kode/)) as HTMLInputElement).value).toBe("AURORA");
        expect(screen.getByRole("combobox", { name: /Gender/ }).textContent).toContain("Pria");
        expect(fixtures.loadReferenceMembers).not.toHaveBeenCalled();
    });

    it("saves an adoption whose detail has no abbreviation, with the detail gender and no abbreviation (FS09)", async () => {
        const { onOpenChange } = openEdit(3, adoptedProjection(), adoptedBom);
        await screen.findByText(/^Rencana:/);

        fireEvent.click(button("Simpan"));

        await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
        expect(fixtures.update.mock.calls[0]?.[0].body.group).toEqual({ mode: "ADOPT", group_id: ADOPT, gender: "WOMEN" });
    });

    it("needs the abbreviation when an adoption edit without one adds a new FG (FS09)", async () => {
        openEdit(1, adoptedProjection(), adoptedBom);
        await screen.findByTestId("member-row-0");
        await addNewFg("R30-EXTRA", /SERENITY 30/);
        await goFromStep2ToStep4();

        fireEvent.click(button("Simpan"));

        expect(await screen.findByText("CODE wajib diisi")).toBeDefined();
        expect(currentStepText()).toContain("Grup & Referensi");
        expect(fixtures.update).not.toHaveBeenCalled();
    });

    it("asks the abbreviation before an adoption edit without one loads new FG rows (FS09)", async () => {
        openEdit(0, adoptedProjection(), adoptedBom);
        await screen.findByLabelText(/Singkatan kode/);
        await pick(/Grup referensi/, /AQUA/);

        fireEvent.click(button("Lanjut"));

        expect(await screen.findByText("Singkatan kode wajib diisi untuk FG baru")).toBeDefined();
        expect(fixtures.loadRows).not.toHaveBeenCalled();
        expect(screen.queryByText("Muat ulang baris FG?")).toBeNull();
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
        failWith(new ApiClientError(422, "Validasi gagal", { details: [{ path: ["group", "name"], message: "Nama grup sudah dipakai" }] }));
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
        fireEvent.change(screen.getByLabelText(/Singkatan kode/), { target: { value: "AUR" } });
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
