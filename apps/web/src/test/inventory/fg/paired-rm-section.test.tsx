/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ApiClientError } from "@/lib/api";
import type { ResponseFGDTO } from "@/features/inventory/fg/fg.schema";
import type { ResponseRMDTO } from "@erp/shared/inventory/rm/rm.schema";
import { fgGroupingFixture } from "./fg-grouping-fixture";

const ALL = ["inventory:fg:write", "inventory:rm:write", "forecast:recipe:write", "inventory:rm:read"];
const state = vi.hoisted(() => ({
    permissions: new Set<string>(),
    proposal: { data: undefined as { items: unknown[] } | undefined, isLoading: false, isError: false, isSuccess: false },
    proposalArgs: [] as Array<[string, boolean]>,
    mutateAsync: vi.fn(),
}));

vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({
        hasAll: (keys: string[]) => keys.every((key) => state.permissions.has(key)),
    }),
}));
vi.mock("@/features/inventory/fg/use.fg", () => ({
    useFGPairedRmProposal: (code: string, enabled: boolean) => {
        state.proposalArgs.push([code, enabled]);
        return state.proposal;
    },
    useActionFGPairRm: () => ({ mutateAsync: state.mutateAsync, isPending: false }),
}));
vi.mock("@/features/inventory/rm/components/rm-picker", () => ({
    RmPicker: (props: { paired?: boolean; onChange: (slug: string, rm?: { slug: string; name: string; barcode: string | null }) => void }) => (
        <div data-testid="rm-picker">
            {`paired=${String(props.paired)}`}
            <button type="button" onClick={() => props.onChange("kertas-pilihan", { slug: "kertas-pilihan", name: "Kertas Pilihan", barcode: "KP-1" })}>pick</button>
        </div>
    ),
}));

import { PairedRmSection } from "@/features/inventory/fg/components/form/paired-rm-section";

const fg = (overrides: Partial<ResponseFGDTO> = {}): ResponseFGDTO => ({ ...fgGroupingFixture(), code: "FG-001", unit: "PCS", paired_rm: null, ...overrides });

const rm = (overrides: Partial<ResponseRMDTO> = {}): ResponseRMDTO => ({
    slug: "kertas", barcode: "FG-001", name: "Kertas Tester", min_stock: null, unit: "PCS", raw_mat_category: null, suppliers: [],
    updated_by: null, created_at: new Date(), updated_at: null, deleted_at: null, is_others: false, z_value: null,
    paired_fg: null, is_paired: false, ...overrides,
});

const proposalOf = (items: unknown[]) => ({ data: { items }, isLoading: false, isError: false, isSuccess: true });

beforeEach(() => {
    state.permissions = new Set(ALL);
    state.proposal = proposalOf([]);
    state.proposalArgs = [];
    state.mutateAsync.mockReset();
});
afterEach(cleanup);

describe("PairedRmSection", () => {
    test("a paired FG shows its RM read only, with Di Trash for a trashed RM (AC11, P9)", () => {
        render(<PairedRmSection fg={fg({ paired_rm: { slug: "kertas", barcode: "FG-001", name: "Kertas Tester", is_deleted: true } })} />);

        expect(screen.getByText("Kertas Tester")).toBeTruthy();
        expect(screen.getByText("Di Trash")).toBeTruthy();
        expect(screen.queryByRole("button")).toBeNull();
        expect(state.proposalArgs.every(([, enabled]) => !enabled)).toBe(true);
    });

    test("without the RM and recipe write keys no pair action shows (AC12)", () => {
        state.permissions = new Set(["inventory:fg:write", "inventory:rm:read"]);

        render(<PairedRmSection fg={fg()} />);

        expect(screen.getByText("Belum ada RM pasangan.")).toBeTruthy();
        expect(screen.queryByRole("button")).toBeNull();
        expect(screen.queryByTestId("rm-picker")).toBeNull();
    });

    test("without inventory:rm:read only Buat RM dari FG shows, and no proposal is requested (AC12)", () => {
        state.permissions = new Set(ALL.filter((key) => key !== "inventory:rm:read"));
        state.proposal = { data: undefined, isLoading: false, isError: false, isSuccess: false };

        render(<PairedRmSection fg={fg()} />);

        expect(screen.getByRole("button", { name: /Buat RM dari FG/ })).toBeTruthy();
        expect(screen.queryByRole("button", { name: /Hubungkan/ })).toBeNull();
        expect(screen.queryByTestId("rm-picker")).toBeNull();
        expect(state.proposalArgs.every(([, enabled]) => !enabled)).toBe(true);
    });

    test("an eligible RM with the FG code as barcode is proposed, and create does not show (AC8, P3)", () => {
        state.proposal = proposalOf([rm()]);

        render(<PairedRmSection fg={fg()} />);

        expect(screen.getByText(/RM dengan barcode FG-001 ditemukan/)).toBeTruthy();
        expect(screen.getAllByRole("button", { name: /Hubungkan/ })).toHaveLength(2);
        expect(screen.queryByRole("button", { name: /Buat RM dari FG/ })).toBeNull();
        expect(screen.getByTestId("rm-picker").textContent).toContain("paired=false");
        expect(state.proposalArgs.at(-1)).toEqual(["FG-001", true]);
    });

    test.each([
        [rm({ is_paired: true, paired_fg: null }), "sudah berpasangan dengan FG di Trash"],
        [rm({ is_paired: true, paired_fg: { code: "FG-OTHER", name: "Other" } }), "sudah berpasangan dengan FG-OTHER"],
        [rm({ deleted_at: new Date() }), "di Trash"],
        [rm({ is_others: true }), "Others"],
        [rm({ unit: "KG" }), "unitnya berbeda"],
    ])("an ineligible RM is named with its reason and no link or create shows (AC16)", (proposed, reason) => {
        state.proposal = proposalOf([proposed]);

        render(<PairedRmSection fg={fg()} />);

        expect(screen.getByText(new RegExp(`ditemukan, tetapi ${reason}`))).toBeTruthy();
        expect(screen.queryByRole("button", { name: /Buat RM dari FG/ })).toBeNull();
        expect(screen.getAllByRole("button", { name: /Hubungkan/ })).toHaveLength(1);
    });

    test("a picked RM is confirmed by its name and sent by its slug (AC10, DS-W04)", async () => {
        state.mutateAsync.mockResolvedValueOnce(fg());

        render(<PairedRmSection fg={fg()} />);
        fireEvent.click(screen.getByRole("button", { name: "pick" }));
        fireEvent.click(screen.getByRole("button", { name: /Hubungkan/ }));

        expect(screen.getByText("Hubungkan RM Kertas Pilihan?")).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "Hubungkan" }));
        await waitFor(() => expect(state.mutateAsync).toHaveBeenCalledWith({ slug: "fg-a", body: { mode: "EXISTING", rm_slug: "kertas-pilihan" } }));
    });

    test("no RM with the barcode: create shows and confirms with the recipe note, then sends mode NEW (AC9, P6)", async () => {
        state.mutateAsync.mockResolvedValueOnce(fg());

        render(<PairedRmSection fg={fg()} />);
        fireEvent.click(screen.getByRole("button", { name: /Buat RM dari FG/ }));

        expect(screen.getByText("Buat RM dari FG-001?")).toBeTruthy();
        expect(screen.getByText(/RM akan ditambahkan ke resep dengan jumlah 1 jika belum ada di resep\./)).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "Buat RM" }));
        await waitFor(() => expect(state.mutateAsync).toHaveBeenCalledWith({ slug: "fg-a", body: { mode: "NEW" } }));
    });

    test("a code over 50 characters asks for no proposal, keeps the picker, and disables create with a hint (AC13)", () => {
        const code = "X".repeat(51);
        state.proposal = { data: undefined, isLoading: false, isError: false, isSuccess: false };

        render(<PairedRmSection fg={fg({ code })} />);

        expect(screen.getByTestId("rm-picker")).toBeTruthy();
        expect((screen.getByRole("button", { name: /Buat RM dari FG/ }) as HTMLButtonElement).disabled).toBe(true);
        expect(screen.getByText("Kode FG lebih dari 50 karakter; hubungkan RM yang ada")).toBeTruthy();
    });

    test("an FG without a unit disables create with Isi unit FG dulu (P4)", () => {
        render(<PairedRmSection fg={fg({ unit: null })} />);

        expect((screen.getByRole("button", { name: /Buat RM dari FG/ }) as HTMLButtonElement).disabled).toBe(true);
        expect(screen.getByText("Isi unit FG dulu")).toBeTruthy();
    });

    test("RM_BARCODE_TAKEN names the RM from the details in an alert (P5)", async () => {
        state.mutateAsync.mockRejectedValueOnce(new ApiClientError(409, "Kode produk sudah dipakai", {
            code: "RM_BARCODE_TAKEN", message: "Kode produk sudah dipakai", details: { rm_slug: "kertas", rm_name: "Kertas Lama", is_deleted: true },
        }));

        render(<PairedRmSection fg={fg()} />);
        fireEvent.click(screen.getByRole("button", { name: /Buat RM dari FG/ }));
        fireEvent.click(screen.getByRole("button", { name: "Buat RM" }));

        expect(await screen.findByText('Kode produk sudah dipakai RM "Kertas Lama" (di Trash). Hubungkan RM itu.')).toBeTruthy();
    });
});
