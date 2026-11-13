/** @vitest-environment jsdom */
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { useColumnPinning, usePinnedColumnLayout } from "@/components/ui/table/use-column-pinning";

describe("pin preferences", () => {
    beforeEach(() => localStorage.clear());
    test("saves per table, reloads saved pins and resets", () => {
        const first = renderHook(() => useColumnPinning("pin-a", true));
        act(() => first.result.current.setPinning({ left: ["code"], right: ["actions"] }));
        expect(JSON.parse(localStorage.getItem("pin-a-pinning")!)).toEqual({ left: ["code"], right: ["actions"] });
        first.unmount();
        const next = renderHook(() => useColumnPinning("pin-a", true));
        expect(next.result.current.pinning.left).toEqual(["code"]);
        const other = renderHook(() => useColumnPinning("pin-b", true));
        expect(other.result.current.pinning).toEqual({ left: [], right: [] });
        act(() => next.result.current.reset());
        expect(JSON.parse(localStorage.getItem("pin-a-pinning")!)).toEqual({ left: [], right: [] });
    });
    test("invalid saved state falls back safely", () => {
        localStorage.setItem("invalid-pinning", '{"left":[2],"right":[]}');
        const { result } = renderHook(() => useColumnPinning("invalid", true));
        expect(result.current.pinning).toEqual({ left: [], right: [] });
    });
    test("disabled persistence does not read or write saved state", () => {
        localStorage.setItem("session-pinning", '{"left":["old"],"right":[]}');
        const { result } = renderHook(() => useColumnPinning("session", false));
        expect(result.current.pinning.left).toEqual([]);
        act(() => result.current.setPinning({ left: ["name"], right: [] }));
        expect(JSON.parse(localStorage.getItem("session-pinning")!).left).toEqual(["old"]);
    });
    test("changing tableId loads its preferences without overwriting either table", () => {
        localStorage.setItem("second-pinning", '{"left":[],"right":["actions"]}');
        const hook = renderHook(({ id }) => useColumnPinning(id, true), { initialProps: { id: "first" } });
        act(() => hook.result.current.setPinning({ left: ["code"], right: [] }));
        hook.rerender({ id: "second" });
        expect(hook.result.current.pinning.right).toEqual(["actions"]);
        expect(JSON.parse(localStorage.getItem("first-pinning")!).left).toEqual(["code"]);
    });
});

describe("table default pins", () => {
    const defaults = { left: ["code", "name"], right: [] };
    beforeEach(() => localStorage.clear());
    test("apply when the browser has no saved pins", () => {
        const { result } = renderHook(() => useColumnPinning("fresh", true, defaults));
        expect(result.current.pinning).toEqual(defaults);
        expect(JSON.parse(localStorage.getItem("fresh-pinning")!)).toEqual(defaults);
    });
    test("merge once into pins saved before the table had a default", () => {
        localStorage.setItem("legacy-pinning", '{"left":[],"right":["actions"]}');
        const first = renderHook(() => useColumnPinning("legacy", true, defaults));
        expect(first.result.current.pinning).toEqual({ left: ["code", "name"], right: ["actions"] });
        act(() => first.result.current.setPinning({ left: [], right: [] }));
        first.unmount();
        const next = renderHook(() => useColumnPinning("legacy", true, defaults));
        expect(next.result.current.pinning).toEqual({ left: [], right: [] });
    });
    test("reset returns to the table default", () => {
        const { result } = renderHook(() => useColumnPinning("reset", true, defaults));
        act(() => result.current.setPinning({ left: [], right: ["actions"] }));
        act(() => result.current.reset());
        expect(result.current.pinning).toEqual(defaults);
    });
    test("apply without persistence", () => {
        const { result } = renderHook(() => useColumnPinning("session", false, defaults));
        expect(result.current.pinning).toEqual(defaults);
        expect(localStorage.getItem("session-pinning")).toBeNull();
    });
    test("do not apply on a narrow viewport, and apply later on a wide one", () => {
        vi.stubGlobal("matchMedia", () => ({ matches: false }));
        const narrow = renderHook(() => useColumnPinning("phone", true, defaults));
        expect(narrow.result.current.pinning).toEqual({ left: [], right: [] });
        act(() => narrow.result.current.reset());
        expect(narrow.result.current.pinning).toEqual({ left: [], right: [] });
        narrow.unmount();
        vi.unstubAllGlobals();
        const wide = renderHook(() => useColumnPinning("phone", true, defaults));
        expect(wide.result.current.pinning).toEqual(defaults);
    });
});

describe("pin layout measurement", () => {
    test("uses rendered widths, refreshes offsets on resize and disconnects", () => {
        let resize: () => void = () => {};
        const disconnect = vi.fn();
        vi.stubGlobal("ResizeObserver", class {
            constructor(callback: () => void) { resize = callback; }
            observe() {}
            disconnect = disconnect;
        });
        const container = document.createElement("div");
        container.innerHTML = '<table><thead><tr><th data-column-id="code" data-pin-side="left"></th><th data-column-id="name" data-pin-side="left"></th></tr></thead><tbody><tr><td data-column-id="name" data-pin-side="left"></td></tr></tbody></table>';
        document.body.append(container);
        let width = 110;
        container.querySelectorAll("th").forEach((cell) => {
            vi.spyOn(cell, "getBoundingClientRect").mockImplementation(() => new DOMRect(0, 0, cell.dataset.columnId === "code" ? width : 250, 30));
        });
        const ref = { current: container };
        const hook = renderHook(() => usePinnedColumnLayout(ref, { left: ["code", "name"], right: [] }, "initial"));
        expect(container.querySelector("td")?.style.getPropertyValue("--column-pin-offset")).toBe("110px");
        width = 160;
        act(() => resize());
        expect(container.querySelector("td")?.style.getPropertyValue("--column-pin-offset")).toBe("160px");
        expect(container.querySelector("td")?.style.getPropertyValue("--column-pin-tint")).not.toBe("");
        hook.unmount();
        expect(disconnect).toHaveBeenCalled();
        container.remove();
        vi.unstubAllGlobals();
    });
    test("a group header cell takes the offset of its anchor leaf", () => {
        const container = document.createElement("div");
        container.innerHTML = '<table><thead><tr><th data-column-id="code" data-pin-side="left"></th><th data-column-id="wo" data-pin-side="left" data-pin-anchor="qty"></th></tr><tr><th data-column-id="qty" data-pin-side="left"></th></tr></thead></table>';
        document.body.append(container);
        container.querySelectorAll("th").forEach((cell) => {
            vi.spyOn(cell, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, cell.dataset.columnId === "code" ? 120 : 300, 30));
        });
        const hook = renderHook(() => usePinnedColumnLayout({ current: container }, { left: ["code", "qty"], right: [] }, "group"));
        expect(container.querySelector<HTMLElement>('[data-column-id="wo"]')?.style.getPropertyValue("--column-pin-offset")).toBe("120px");
        hook.unmount();
        container.remove();
    });
    test("does not measure or overwrite a nested table inside an expanded row", () => {
        const container = document.createElement("div");
        container.innerHTML = '<table><thead><tr><th data-column-id="code"></th><th data-column-id="name"></th></tr></thead><tbody><tr><td data-column-id="name" data-pin-side="left"><table><thead><tr><th data-column-id="code"></th></tr></thead><tbody><tr><td data-column-id="code" data-pin-side="left" style="--column-pin-offset:77px"></td></tr></tbody></table></td></tr></tbody></table>';
        document.body.append(container);
        container.querySelectorAll("th").forEach((cell, index) => {
            vi.spyOn(cell, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, index === 0 ? 110 : index === 1 ? 250 : 900, 30));
        });
        const hook = renderHook(() => usePinnedColumnLayout({ current: container }, { left: ["code", "name"], right: [] }, "nested"));
        expect(container.querySelector<HTMLTableCellElement>("tbody > tr > td")?.style.getPropertyValue("--column-pin-offset")).toBe("110px");
        expect(container.querySelector<HTMLTableCellElement>("td td")?.style.getPropertyValue("--column-pin-offset")).toBe("77px");
        hook.unmount();
        container.remove();
    });

});
