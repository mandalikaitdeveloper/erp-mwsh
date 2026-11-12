/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useForm } from "react-hook-form";
import type { ResponseRMDTO } from "@erp/shared/inventory/rm/rm.schema";
import { Form } from "@/components/ui/form/main";
import type { RequestFGDTO } from "@/features/inventory/fg/fg.schema";

// FG README PC1, AC17, AC18 and ui.md "RM pasangan in Tambah Produk".
const PAIR = ["inventory:fg:write", "inventory:rm:write", "forecast:recipe:write", "inventory:rm:read"];
const state = vi.hoisted(() => ({
    permissions: new Set<string>(),
    proposal: { data: undefined as { items: unknown[] } | undefined, isSuccess: false, isLoading: false, isError: false },
    proposalArgs: [] as Array<[string, boolean]>,
}));

vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({
        has: (key: string) => state.permissions.has(key),
        hasAny: (keys: string[]) => keys.some((key) => state.permissions.has(key)),
        hasAll: (keys: string[]) => keys.every((key) => state.permissions.has(key)),
    }),
}));
vi.mock("@/shared/hooks", () => ({ useDebounce: (value: string) => value }));
const createMutateAsync = vi.hoisted(() => vi.fn());
vi.mock("@/features/inventory/fg/use.fg", () => ({
    useFormInventoryFG: () => ({ create: { mutateAsync: createMutateAsync, isPending: false }, update: { mutateAsync: vi.fn(), isPending: false } }),
    useFGPairedRmProposal: (code: string, enabled: boolean) => {
        state.proposalArgs.push([code, enabled]);
        return state.proposal;
    },
}));
vi.mock("@/features/inventory/rm/components/rm-picker", () => ({
    RmPicker: (props: { paired?: boolean; onChange: (slug: string, rm?: { slug: string; name: string; barcode: string | null }) => void }) => (
        <button type="button" onClick={() => props.onChange("rm-picked", { slug: "rm-picked", name: "RM Picked", barcode: null })}>{`pick paired=${String(props.paired)}`}</button>
    ),
}));

vi.mock("@/features/master/size/use.size-picker", () => ({ useSizeSelector: () => ({ options: [] }) }));
vi.mock("@/features/master/unit/use.unit-picker", () => ({ useUnitSelector: () => ({ options: [] }) }));
vi.mock("@/features/master/fg-category/use.fg-category-picker", () => ({ useFGCategorySelector: () => ({ options: [] }) }));
// A plain registered input stands in for the combobox, so the create form can pass validation.
vi.mock("@/components/ui/form/createable.combobox", async () => {
    const { useFormContext } = await import("react-hook-form");
    return {
        EnhancedCreatableCombobox: ({ name, label }: { name: string; label: string }) => {
            const { register } = useFormContext();
            return <label>{label}<input {...register(name, name === "size" ? { setValueAs: (value: string) => Number(value) } : {})} /></label>;
        },
    };
});

import { CreatePairedRmFields } from "@/features/inventory/fg/components/form/create-paired-rm-fields";
import { CreateFGBody } from "@/features/inventory/fg/components/form/create";
import { ApiClientError } from "@/lib/api";

function Harness({ code = "FG-001", unit = "PCS" }: { code?: string; unit?: string }) {
    const form = useForm<RequestFGDTO>({ defaultValues: { code, name: "FG", size: 30, unit } });
    return (
        <Form methods={form} onSubmit={form.handleSubmit(() => {})}>
            <CreatePairedRmFields />
            <pre data-testid="value">{JSON.stringify(form.watch("paired_rm") ?? null)}</pre>
        </Form>
    );
}

const rm = (overrides: Partial<ResponseRMDTO> = {}): ResponseRMDTO => ({
    slug: "kertas", barcode: "FG-001", name: "Kertas Tester", min_stock: null, unit: "PCS", raw_mat_category: null, suppliers: [],
    updated_by: null, created_at: new Date(), updated_at: null, deleted_at: null, is_others: false, z_value: null,
    paired_fg: null, is_paired: false, ...overrides,
});

const value = () => JSON.parse(screen.getByTestId("value").textContent ?? "null");

function choose(label: string) {
    fireEvent.click(screen.getByRole("combobox", { name: "RM Pasangan" }));
    fireEvent.click(screen.getByRole("option", { name: label }));
}

beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn();
    state.permissions = new Set(PAIR);
    state.proposal = { data: { items: [] }, isSuccess: true, isLoading: false, isError: false };
    state.proposalArgs = [];
});
afterEach(cleanup);

describe("CreatePairedRmFields", () => {
    test("is hidden without the pair keys (PC1)", () => {
        state.permissions = new Set(["inventory:fg:write", "inventory:rm:read"]);

        render(<Harness />);

        expect(screen.queryByRole("combobox", { name: "RM Pasangan" })).toBeNull();
    });

    test("defaults to Tanpa RM pasangan and sends no pair", () => {
        render(<Harness />);

        expect(screen.getByRole("combobox", { name: "RM Pasangan" }).textContent).toContain("Tanpa RM pasangan");
        expect(value()).toBeNull();
        expect(state.proposalArgs.every(([, enabled]) => !enabled)).toBe(true);
    });

    test("Buat RM dari FG sets mode NEW and shows the recipe note (AC17)", () => {
        render(<Harness />);

        choose("Buat RM dari FG");

        expect(value()).toEqual({ mode: "NEW" });
        expect(screen.getByText("RM baru memakai nama, unit, dan kode produk ini sebagai barcode.")).toBeTruthy();
        expect(screen.getByText("RM akan ditambahkan ke resep dengan jumlah 1.")).toBeTruthy();
    });

    test("Hubungkan RM yang ada uses the picker with paired=false and sets the picked slug", () => {
        render(<Harness />);

        choose("Hubungkan RM yang ada");
        fireEvent.click(screen.getByRole("button", { name: "pick paired=false" }));

        expect(value()).toEqual({ mode: "EXISTING", rm_slug: "rm-picked" });
    });

    test("proposes the RM with the typed code as barcode and the same unit, and Pakai RM ini picks it", () => {
        state.proposal = { data: { items: [rm()] }, isSuccess: true, isLoading: false, isError: false };
        render(<Harness />);

        choose("Hubungkan RM yang ada");
        fireEvent.click(screen.getByRole("button", { name: "Pakai RM ini" }));

        expect(screen.getByText(/RM dengan barcode FG-001 ditemukan/)).toBeTruthy();
        expect(value()).toEqual({ mode: "EXISTING", rm_slug: "kertas" });
        expect(state.proposalArgs.at(-1)).toEqual(["FG-001", true]);
    });

    test("names an ineligible proposed RM with its reason and offers no Pakai RM ini", () => {
        state.proposal = { data: { items: [rm({ unit: "KG" })] }, isSuccess: true, isLoading: false, isError: false };
        render(<Harness />);

        choose("Hubungkan RM yang ada");

        expect(screen.getByText(/ditemukan, tetapi unitnya berbeda/)).toBeTruthy();
        expect(screen.queryByRole("button", { name: "Pakai RM ini" })).toBeNull();
    });

    test("without inventory:rm:read only Tanpa RM pasangan and Buat RM dari FG are offered", () => {
        state.permissions = new Set(PAIR.filter((key) => key !== "inventory:rm:read"));
        render(<Harness />);

        fireEvent.click(screen.getByRole("combobox", { name: "RM Pasangan" }));

        expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual(["Tanpa RM pasangan", "Buat RM dari FG"]);
    });

    test("a code over 50 characters disables Buat RM dari FG with its hint", () => {
        render(<Harness code={"X".repeat(51)} />);

        fireEvent.click(screen.getByRole("combobox", { name: "RM Pasangan" }));

        expect(screen.getByRole("option", { name: "Buat RM dari FG" }).getAttribute("aria-disabled")).toBe("true");
        fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
        expect(screen.getByText("Kode FG lebih dari 50 karakter; hubungkan RM yang ada")).toBeTruthy();
    });

    test("Tanpa RM pasangan clears a chosen pair", () => {
        render(<Harness />);
        choose("Buat RM dari FG");

        choose("Tanpa RM pasangan");

        expect(value()).toBeNull();
    });
});

describe("CreateFGBody with a pair (AC17, AC18)", () => {
    test("sends the pair in the create request and shows a pair refusal at the RM Pasangan block", async () => {
        globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
        createMutateAsync.mockRejectedValueOnce(new ApiClientError(409, "RM ini sudah berpasangan dengan produk lain", { code: "RM_ALREADY_PAIRED" }));
        render(<CreateFGBody />);
        fireEvent.change(screen.getByLabelText(/^KODE/i), { target: { value: "FG-NEW" } });
        fireEvent.change(screen.getByLabelText(/^NAMA PRODUK/i), { target: { value: "Produk Baru" } });
        fireEvent.change(screen.getByLabelText(/^UKURAN/i), { target: { value: "30" } });
        choose("Buat RM dari FG");

        fireEvent.click(screen.getByRole("button", { name: "Simpan Produk" }));

        expect(await screen.findByText("RM ini sudah berpasangan dengan produk lain")).toBeTruthy();
        expect(createMutateAsync.mock.calls[0]?.[0]).toMatchObject({ code: "FG-NEW", paired_rm: { mode: "NEW" }, count_fg_stock_in_rm_planning: false });
    });
});
