import { useCallback, useEffect, useLayoutEffect, useState, type RefObject } from "react";
import type { ColumnPinningState, Updater } from "@tanstack/react-table";
import { getPinOffsets, isPinPreference, type PinPreference } from "./column-pinning";

function readPreference(key: string | undefined): PinPreference {
    if (key && typeof window !== "undefined") {
        try {
            const raw = window.localStorage.getItem(key);
            const parsed: unknown = raw ? JSON.parse(raw) : null;
            if (isPinPreference(parsed)) return parsed;
        } catch (error) {
            console.warn("Unable to read column pinning", error);
        }
    }
    return { left: [], right: [] };
}

export function useColumnPinning(tableId: string | undefined, persistState: boolean) {
    const key = persistState && tableId ? `${tableId}-pinning` : undefined;
    // Read after hydration; server and first client render have the same order.
    const [stored, setStored] = useState<{ key: string | undefined; value: PinPreference }>(() => ({ key: undefined, value: { left: [], right: [] } }));
    useEffect(() => {
        setStored((current) => current.key === key ? current : { key, value: readPreference(key) });
    }, [key]);
    useEffect(() => {
        if (!key || stored.key !== key) return;
        try {
            window.localStorage.setItem(key, JSON.stringify(stored.value));
        } catch (error) {
            console.warn("Unable to save column pinning", error);
        }
    }, [key, stored]);
    const setPinning = useCallback((updater: Updater<ColumnPinningState>) => {
        setStored((current) => {
            const previous = current.key === key ? current.value : readPreference(key);
            const next = typeof updater === "function" ? updater(previous) : updater;
            const value = {
                left: [...new Set(next.left ?? [])].filter((id) => id !== "select"),
                right: [...new Set(next.right ?? [])].filter((id) => id !== "select" && !next.left?.includes(id)),
            };
            if (current.key === key && JSON.stringify(current.value) === JSON.stringify(value)) return current;
            return { key, value };
        });
    }, [key]);
    const reset = useCallback(() => setPinning({ left: [], right: [] }), [setPinning]);
    return { pinning: stored.key === key ? stored.value : { left: [], right: [] }, isReady: stored.key === key, setPinning, reset };
}

export function usePinnedColumnLayout<TData>(containerRef: RefObject<HTMLDivElement | null>, pins: PinPreference, revision: string, data?: TData[]): void {
    const left = pins.left.join("\u0000");
    const right = pins.right.join("\u0000");
    useLayoutEffect(() => {
        const container = containerRef.current;
        if (!container) return;
        const grid = container.querySelector("table");
        if (!grid) return;
        const measure = () => {
            const widths = new Map<string, number>();
            const headers = grid.querySelectorAll<HTMLElement>(":scope > thead [data-column-id]");
            headers.forEach((cell) => {
                const id = cell.dataset.columnId;
                if (id) widths.set(id, cell.getBoundingClientRect().width);
            });
            const offsets = getPinOffsets({ left: left ? left.split("\u0000") : [], right: right ? right.split("\u0000") : [] }, [...widths.keys()], widths);
            grid.querySelectorAll<HTMLElement>(":scope > thead [data-column-id], :scope > tbody > tr > [data-column-id]").forEach((cell) => {
                // A pinned group header cell takes the offset of the leaf it starts from (data-pin-anchor).
                const offset = offsets.get(cell.dataset.pinAnchor ?? cell.dataset.columnId ?? "");
                if (offset) {
                    cell.style.setProperty("--column-pin-offset", `${offset.offset}px`);
                    // The opaque card layer sits behind the existing semantic row tint.
                    cell.style.setProperty("--column-pin-tint", window.getComputedStyle(cell).backgroundColor);
                } else {
                    cell.style.removeProperty("--column-pin-offset");
                    cell.style.removeProperty("--column-pin-tint");
                }
            });
        };
        measure();
        const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : undefined;
        grid.querySelectorAll(":scope > thead [data-column-id]").forEach((cell) => observer?.observe(cell));
        observer?.observe(container);
        window.addEventListener("resize", measure);
        return () => {
            observer?.disconnect();
            window.removeEventListener("resize", measure);
        };
    }, [containerRef, left, right, revision, data]);
}
