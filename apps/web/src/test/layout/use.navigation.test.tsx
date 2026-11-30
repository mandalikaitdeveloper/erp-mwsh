// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { Provider, createStore } from "jotai";
import type { PropsWithChildren } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useNavigation } from "@/components/layout/use.navigation";
import type { SidebarItemConfig } from "@/components/layout/sidebar.config";
import { currentUserAtom } from "@/features/auth/auth.store";
import type { AuthUser } from "@/features/auth/auth.schema";
import { PERMISSIONS } from "@/shared/permissions";

const state = vi.hoisted(() => ({
    fgActive: undefined as boolean | undefined, approvalEnabled: false, approvalReady: true, pending: null as number | null,
    myTasks: { transfer: null, opname: null } as { transfer: number | null; opname: number | null },
}));
const mocks = vi.hoisted(() => ({ settings: vi.fn(), purchase: vi.fn(), pending: vi.fn(), myTasks: vi.fn() }));
vi.mock("@/features/warehouse/my-tasks/use.my-tasks", () => ({
    useMyTasksCount: (enabled: boolean) => {
        mocks.myTasks(enabled);
        return enabled ? { ...state.myTasks, status: "success" } : { transfer: null, opname: null, status: "pending" };
    },
}));
vi.mock("@/features/forecast/settings/use.settings", () => ({ useGlobalSettings: (enabled: boolean) => {
    mocks.settings(enabled);
    return { data: state.fgActive === undefined ? undefined : { fg_forecast_active: state.fgActive } };
} }));
vi.mock("@/features/purchase/po/use.po", () => ({
    usePurchaseSettings: (enabled: boolean) => { mocks.purchase(enabled); return { poApprovalEnabled: state.approvalEnabled, isReady: state.approvalReady }; },
    usePendingApprovalCount: (enabled: boolean) => { mocks.pending(enabled); return { count: state.pending }; },
}));

function user(permissions: string[], extra: Partial<AuthUser> = {}): AuthUser {
    return { id: "1", email: "menu@example.com", status: "ACTIVE", role: "staff", permissions,
        profile: { first_name: "Menu", last_name: null, photo: null }, ...extra };
}

function setup(account: AuthUser) {
    const store = createStore();
    store.set(currentUserAtom, account);
    const wrapper = ({ children }: PropsWithChildren) => <Provider store={store}>{children}</Provider>;
    return { ...renderHook(useNavigation, { wrapper }), store };
}

function leaves(items: SidebarItemConfig[]): SidebarItemConfig[] {
    return items.flatMap(item => item.items ? leaves(item.items) : item.url ? [item] : []);
}

beforeEach(() => { vi.clearAllMocks(); state.fgActive = undefined; state.approvalEnabled = false; state.approvalReady = true; state.pending = null; state.myTasks = { transfer: null, opname: null }; });

describe("menu badge of Perlu Tindakan Saya (AC22, BR17)", () => {
    const bothReadKeys = [PERMISSIONS.warehouse.transferRead, PERMISSIONS.warehouse.opnameRead];

    const findLeaf = (result: ReturnType<typeof setup>["result"], title: string) =>
        leaves(result.current.sidebarGroups.flatMap(group => group.items)).find(item => item.title === title);

    it("BR17 asks for the count when the actor holds both read keys", () => {
        setup(user(bothReadKeys));
        expect(mocks.myTasks).toHaveBeenLastCalledWith(true);
    });

    it("BR17 asks for the count when the actor holds only the transfer read key", () => {
        setup(user([PERMISSIONS.warehouse.transferRead]));
        expect(mocks.myTasks).toHaveBeenLastCalledWith(true);
    });

    it("BR17 asks for the count when the actor holds only the opname read key", () => {
        setup(user([PERMISSIONS.warehouse.opnameRead]));
        expect(mocks.myTasks).toHaveBeenLastCalledWith(true);
    });

    it("BR17 keeps the count query off without either read key", () => {
        setup(user([]));
        expect(mocks.myTasks).toHaveBeenLastCalledWith(false);
    });

    it("AC22 puts the count 1 as the badge of Transfer Stok in the shell navigation", () => {
        state.myTasks = { transfer: 1, opname: null };
        const { result } = setup(user(bothReadKeys));
        expect(findLeaf(result, "Transfer Stok")?.badge).toBe(1);
    });

    it("AC22 shows only the Transfer Stok badge when the actor holds only the transfer read key", () => {
        state.myTasks = { transfer: 1, opname: null };
        const { result } = setup(user([PERMISSIONS.warehouse.transferRead]));
        expect(findLeaf(result, "Transfer Stok")?.badge).toBe(1);
        expect(findLeaf(result, "Stock Opname")?.badge).toBeUndefined();
    });

    it("AC22 shows only the Stock Opname badge when the actor holds only the opname read key", () => {
        state.myTasks = { transfer: null, opname: 2 };
        const { result } = setup(user([PERMISSIONS.warehouse.opnameRead]));
        expect(findLeaf(result, "Stock Opname")?.badge).toBe(2);
        expect(findLeaf(result, "Transfer Stok")?.badge).toBeUndefined();
    });
});

describe("RM Issuance menu follows the /me flag (AC11, AC27, BR4)", () => {
    const rmReader = [PERMISSIONS.inventory.rmIssuanceRead];
    const urls = (result: ReturnType<typeof setup>["result"]) =>
        result.current.sidebarGroups.flatMap(group => leaves(group.items)).map(item => item.url);
    const issuanceGroupShown = (result: ReturnType<typeof setup>["result"]) =>
        result.current.sidebarGroups.some(group => group.items.some(item => item.title === "Issuance"));

    it("AC11 shows Issuance → Raw Material when the flag is true", () => {
        const { result } = setup(user(rmReader, { features: { rm_issuance_enabled: true } }));
        expect(urls(result)).toContain("/inventory/issuance/rm");
    });

    it("AC11 hides Raw Material and the empty Issuance group when the flag is false", () => {
        const { result } = setup(user(rmReader, { features: { rm_issuance_enabled: false } }));
        expect(urls(result)).not.toContain("/inventory/issuance/rm");
        expect(issuanceGroupShown(result)).toBe(false);
    });

    it("AC11 hides Raw Material while /me has not answered (no features)", () => {
        const { result } = setup(user(rmReader));
        expect(urls(result)).not.toContain("/inventory/issuance/rm");
        expect(issuanceGroupShown(result)).toBe(false);
    });

    it("AC11 keeps Finished Good in the Issuance group when the flag is false", () => {
        const { result } = setup(user([...rmReader, PERMISSIONS.inventory.fgIssuanceRead], { features: { rm_issuance_enabled: false } }));
        expect(urls(result)).toContain("/inventory/issuance/fg");
        expect(urls(result)).not.toContain("/inventory/issuance/rm");
    });

    it("AC27 follows the flag without a new login: false removes the item, true brings it back", () => {
        const { result, store } = setup(user(rmReader, { features: { rm_issuance_enabled: true } }));
        expect(urls(result)).toContain("/inventory/issuance/rm");
        act(() => store.set(currentUserAtom, user(rmReader, { features: { rm_issuance_enabled: false } })));
        expect(urls(result)).not.toContain("/inventory/issuance/rm");
        act(() => store.set(currentUserAtom, user(rmReader, { features: { rm_issuance_enabled: true } })));
        expect(urls(result)).toContain("/inventory/issuance/rm");
    });
});

describe("shared navigation visibility", () => {
    it("keeps own-account links and gates existing setting queries", () => {
        const { result } = setup(user([]));
        expect(result.current.accountItems.map(item => item.url)).toEqual(["/me", "/me/address"]);
        expect(mocks.settings).toHaveBeenLastCalledWith(false);
        expect(mocks.purchase).toHaveBeenLastCalledWith(false);
        expect(mocks.pending).toHaveBeenLastCalledWith(false);
        expect(result.current.sidebarGroups.flatMap(group => leaves(group.items)).map(item => item.url)).toEqual(["/", "/master/exchange-rate"]);
    });

    it("updates visible menus after permission changes", () => {
        const { result, store } = setup(user([]));
        act(() => store.set(currentUserAtom, user([PERMISSIONS.system.accountAssign, PERMISSIONS.forecastRm.read])));
        expect(result.current.accountItems.map(item => item.url)).toContain("/settings");
        expect(result.current.sidebarGroups.flatMap(group => leaves(group.items)).map(item => item.url)).toContain("/forecast/rm");
        expect(mocks.settings).toHaveBeenLastCalledWith(true);
        act(() => store.set(currentUserAtom, user([])));
        expect(result.current.accountItems.map(item => item.url)).not.toContain("/settings");
    });

    it.each([{ is_system: true }, { permissions: ["*"] }, { role: "developer" }])("preserves bypass permissions %o", extra => {
        const { result } = setup(user([], extra));
        expect(result.current.accountItems.map(item => item.url)).toContain("/settings");
        expect(mocks.settings).toHaveBeenLastCalledWith(true);
        expect(mocks.purchase).toHaveBeenLastCalledWith(true);
        expect(mocks.pending).toHaveBeenLastCalledWith(true);
    });

    it("uses the current forecast default while settings are unavailable", () => {
        const { result, rerender } = setup(user([PERMISSIONS.forecastRm.read]));
        const groups = () => result.current.sidebarGroups.flatMap(group => leaves(group.items)).map(item => item.rmPlanningGroup);
        expect(groups()).not.toContain("ALL");
        expect(groups()).toContain("FFO");
        state.fgActive = false;
        rerender();
        expect(groups()).toContain("ALL");
    });

    it("shows the approval inbox only after the read confirms approval is active (BR14)", () => {
        const { result, rerender } = setup(user([PERMISSIONS.purchase.localRead, PERMISSIONS.purchase.localApprove]));
        const inbox = () => result.current.sidebarGroups.flatMap(group => leaves(group.items)).find(item => item.url === "/purchase/po/approvals");
        expect(inbox()).toBeUndefined();
        state.pending = 2;
        rerender();
        expect(inbox()).toBeUndefined();
        state.approvalEnabled = true;
        state.approvalReady = false;
        rerender();
        expect(inbox()).toBeUndefined();
        state.approvalReady = true;
        rerender();
        expect(inbox()?.badge).toBe(2);
        state.pending = 0;
        rerender();
        expect(inbox()).toBeDefined();
        expect(inbox()?.badge).toBeUndefined();
    });
});
