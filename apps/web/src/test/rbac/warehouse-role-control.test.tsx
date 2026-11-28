// @vitest-environment jsdom
import { afterEach, describe, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { ComponentProps } from "react";
import { WAREHOUSE_ACCESS_REQUIRED_KEYS } from "@erp/shared/rbac/warehouse-access";
import { WarehouseRoleControl } from "@/features/rbac/role/components/warehouse-role-control";

const DESCRIPTIONS: Readonly<Record<string, string>> = {
    "warehouse:transfer:read": "Lihat transfer",
    "warehouse:transfer:write": "Buat dan ubah draft transfer",
    "warehouse:transfer:prepare": "Siapkan transfer",
    "warehouse:transfer:send": "Kirim transfer",
    "warehouse:transfer:receive": "Catat penerimaan transfer",
    "warehouse:transfer:approve-send": "Setujui kirim transfer",
    "warehouse:transfer:approve-receive": "Setujui penerimaan transfer",
    "warehouse:transfer:approve-loss": "Setujui kehilangan transfer",
    "warehouse:opname:read": "Lihat stock opname",
    "warehouse:opname:write": "Kelola stock opname",
    "warehouse:opname:approve": "Setujui stock opname",
    "warehouse:opname:tolerance": "Ubah toleransi stock opname",
};
const catalog = WAREHOUSE_ACCESS_REQUIRED_KEYS.map((key) => ({ key, description: DESCRIPTIONS[key] ?? key, module: "warehouse" }));
const TRANSFER_READ = "warehouse:transfer:read";
const OPNAME_READ = "warehouse:opname:read";
const OPNAME_APPROVE = "warehouse:opname:approve";
const TRANSFER_SEND = "warehouse:transfer:send";

type Props = ComponentProps<typeof WarehouseRoleControl>;

function renderControl(overrides: Partial<Props> = {}) {
    const props: Props = {
        role: null,
        selected: new Set<string>(),
        catalog,
        disabled: false,
        delegable: () => true,
        onPreset: vi.fn(),
        onToggleKey: vi.fn(),
        ...overrides,
    };
    render(<WarehouseRoleControl {...props} />);
    return props;
}

afterEach(cleanup);

describe("WarehouseRoleControl (Peran Gudang, BR13, BR14)", () => {
    test("offers Lihat saja, Staf Gudang, Kepala Gudang, and Kustom in this order (AC15)", () => {
        renderControl();
        const group = screen.getByRole("radiogroup", { name: /Peran Gudang/ });
        expect(within(group).getAllByRole("radio").map((radio) => radio.textContent)).toEqual(["Lihat saja", "Staf Gudang", "Kepala Gudang", "Kustom"]);
    });

    test("picking Kepala Gudang asks for the head preset and shows no key list (AC15)", () => {
        const props = renderControl();
        fireEvent.click(screen.getByRole("radio", { name: "Kepala Gudang" }));
        expect(props.onPreset).toHaveBeenCalledWith("head");
        expect(screen.queryByRole("group", { name: "Transfer Stok" })).toBeNull();
    });

    test("shows Kustom checked when the held keys match no preset, with the held keys ticked (AC16)", () => {
        const headWithoutApproveLoss = [
            "warehouse:transfer:read",
            "warehouse:transfer:write",
            "warehouse:transfer:prepare",
            "warehouse:transfer:send",
            "warehouse:transfer:receive",
            "warehouse:transfer:approve-send",
            "warehouse:transfer:approve-receive",
            "warehouse:opname:read",
            "warehouse:opname:write",
            "warehouse:opname:approve",
        ];
        renderControl({ role: "custom", selected: new Set(headWithoutApproveLoss) });
        const group = screen.getByRole("radiogroup", { name: /Peran Gudang/ });
        expect(within(group).getByRole("radio", { name: "Kustom" }).getAttribute("aria-checked")).toBe("true");
        expect(screen.getByRole("checkbox", { name: /warehouse:transfer:approve-send/ }).getAttribute("data-state")).toBe("checked");
        expect(screen.getByRole("checkbox", { name: /warehouse:transfer:approve-loss/ }).getAttribute("data-state")).toBe("unchecked");
    });

    test("shows Lihat saja checked for the two read keys and hides the key list (AC16)", () => {
        renderControl({ role: "view", selected: new Set([TRANSFER_READ, OPNAME_READ]) });
        const group = screen.getByRole("radiogroup", { name: /Peran Gudang/ });
        expect(within(group).getByRole("radio", { name: "Lihat saja" }).getAttribute("aria-checked")).toBe("true");
        expect(screen.queryByRole("group", { name: "Transfer Stok" })).toBeNull();
    });

    test("Kustom expands the twelve key checkboxes in the groups Transfer Stok and Stock Opname (AC16)", () => {
        const props = renderControl({ role: null, selected: new Set([TRANSFER_READ]) });
        fireEvent.click(screen.getByRole("radio", { name: "Kustom" }));
        expect(props.onPreset).not.toHaveBeenCalled();
        const transfer = screen.getByRole("group", { name: "Transfer Stok" });
        const opname = screen.getByRole("group", { name: "Stock Opname" });
        expect(within(transfer).getAllByRole("checkbox")).toHaveLength(8);
        expect(within(opname).getAllByRole("checkbox")).toHaveLength(4);
        fireEvent.click(within(opname).getByRole("checkbox", { name: /warehouse:opname:approve/ }));
        expect(props.onToggleKey).toHaveBeenCalledWith(OPNAME_APPROVE);
    });

    test("Staf Gudang shows its action line and the tolerance note (ui.md wireframe)", () => {
        const staffKeys = [
            "warehouse:transfer:read",
            "warehouse:transfer:write",
            "warehouse:transfer:prepare",
            "warehouse:transfer:send",
            "warehouse:transfer:receive",
            "warehouse:opname:read",
            "warehouse:opname:write",
        ];
        renderControl({ role: "staff", selected: new Set(staffKeys) });
        expect(screen.getByText("Staf Gudang: buat draft, siapkan, kirim, catat penerimaan transfer; rencanakan dan hitung opname.")).toBeDefined();
        expect(screen.getByText("Toleransi SO hanya lewat Kustom.")).toBeDefined();
    });

    test("with Tidak ada akses the radio is disabled and no key is offered while nothing is held (AC17, BR32)", () => {
        renderControl({ disabled: true });
        for (const radio of screen.getAllByRole("radio")) expect(radio.hasAttribute("disabled")).toBe(true);
        expect(screen.queryByRole("checkbox")).toBeNull();
    });

    test("with Tidak ada akses a held key stays clearable and an unheld key stays disabled (AC17)", () => {
        const props = renderControl({ role: "custom", disabled: true, selected: new Set([TRANSFER_READ, "warehouse:transfer:write"]) });
        for (const radio of screen.getAllByRole("radio")) expect(radio.hasAttribute("disabled")).toBe(true);
        const held = screen.getByRole("checkbox", { name: new RegExp(TRANSFER_READ) });
        expect(held.hasAttribute("disabled")).toBe(false);
        expect(screen.getByRole("checkbox", { name: new RegExp(OPNAME_APPROVE) }).hasAttribute("disabled")).toBe(true);
        fireEvent.click(held);
        expect(props.onToggleKey).toHaveBeenCalledWith(TRANSFER_READ);
    });

    test("a key the actor cannot grant is disabled and marked until it is held (QA Q8)", () => {
        renderControl({ role: null, selected: new Set([TRANSFER_READ]), delegable: (key) => key !== OPNAME_APPROVE });
        fireEvent.click(screen.getByRole("radio", { name: "Kustom" }));
        expect(screen.getByRole("checkbox", { name: new RegExp(OPNAME_APPROVE) }).hasAttribute("disabled")).toBe(true);
        expect(screen.getAllByText("Tidak bisa didelegasikan")).toHaveLength(1);
    });

    test("F3 disables a preset whose key the actor cannot grant and shows the note; other presets stay enabled", () => {
        const props = renderControl({ delegable: (key) => key !== OPNAME_APPROVE });
        const head = screen.getByRole("radio", { name: "Kepala Gudang" });
        expect(head.hasAttribute("disabled")).toBe(true);
        expect(screen.getByRole("radio", { name: "Staf Gudang" }).hasAttribute("disabled")).toBe(false);
        expect(screen.getByRole("radio", { name: "Lihat saja" }).hasAttribute("disabled")).toBe(false);
        expect(screen.getByRole("radio", { name: "Kustom" }).hasAttribute("disabled")).toBe(false);
        expect(screen.getByText("Kepala Gudang: Tidak bisa didelegasikan")).toBeDefined();
        fireEvent.click(head);
        expect(props.onPreset).not.toHaveBeenCalled();
    });

    test("F3 keeps every preset enabled when the actor can grant all its keys", () => {
        renderControl({ delegable: () => true });
        for (const radio of screen.getAllByRole("radio")) expect(radio.hasAttribute("disabled")).toBe(false);
        expect(screen.queryByText(/Tidak bisa didelegasikan/)).toBeNull();
    });

    test("with Tidak ada akses and no held key, the warning asks to pick Akses Gudang first (AC17)", () => {
        renderControl({ disabled: true });
        expect(screen.getByRole("alert").textContent).toBe("Akses Gudang belum diatur. Peran Gudang hanya berlaku di gudang yang ada di Akses Gudang. Pilih Akses Gudang lebih dulu.");
    });

    test("with Tidak ada akses, each held key of the twelve is listed as not effective (AC51, BR26)", () => {
        renderControl({ role: "custom", disabled: true, selected: new Set([TRANSFER_SEND, OPNAME_APPROVE]) });
        expect(screen.getByRole("alert").textContent).toBe("Izin berikut belum berlaku karena Jabatan ini belum punya Akses Gudang: Kirim transfer, Setujui stock opname. Pilih Akses Gudang lebih dulu.");
    });
});
