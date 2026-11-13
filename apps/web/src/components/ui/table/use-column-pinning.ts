import { useCallback, useEffect, useLayoutEffect, useState, type RefObject } from "react";
import type { ColumnPinningState, Updater } from "@tanstack/react-table";
import { getPinOffsets, isPinPreference, type PinPreference } from "./column-pinning";

const NO_PINS: PinPreference = { left: [], right: [] };

/** Pinned columns need room: a table default applies from the `md` breakpoint up. */
function tableDefault(defaults: PinPreference | undefined): PinPreference | undefined {
    if (!defaults || typeof window === "undefined") return undefined;
    return typeof window.matchMedia !== "function" || window.matchMedia("(min-width: 768px)").matches ? defaults : undefined;
}

/**
 * Saved pins, with the table default merged in once per browser: `seeded` is true when the
 * `${key}-default` marker exists or the default is in `value` now. Later the saved pins win.
 */
function readPreference(key: string | undefined, defaults?: PinPreference): { value: PinPreference; seeded: boolean } {
    let saved = NO_PINS;
    let seeded = false;
    if (key && typeof window !== "undefined") {
        try {
            const raw = window.localStorage.getItem(key);
            const parsed: unknown = raw ? JSON.parse(raw) : null;
            if (isPinPreference(parsed)) saved = parsed;
            seeded = window.localStorage.getItem(`${key}-default`) !== null;
        } catch (error) {
            console.warn("Unable to read column pinning", error);
        }
    }
    const initial = seeded ? undefined : tableDefault(defaults);
    if (!initial) return { value: saved, seeded };
    const savedIds = new Set([...saved.left, ...saved.right]);
    return {
        value: {
            left: [...initial.left.filter((id) => !savedIds.has(id)), ...saved.left],
            right: [...initial.right.filter((id) => !savedIds.has(id)), ...saved.right],
        },
        seeded: true,
    };
}

/** `defaultPinning` must be a stable reference (a module constant). */
export function useColumnPinning(tableId: string | undefined, persistState: boolean, defaultPinning?: PinPreference) {
    const key = persistState && tableId ? `${tableId}-pinning` : undefined;
    // Read after hydration; server and first client render have the same order.
    const [stored, setStored] = useState<{ key: string | undefined; value: PinPreference; seeded: boolean; ready: boolean }>(() => ({ key: undefined, value: NO_PINS, seeded: false, ready: false }));
    const isReady = stored.ready && stored.key === key;
    useEffect(() => {
        setStored((current) => current.ready && current.key === key ? current : { key, ...readPreference(key, defaultPinning), ready: true });
    }, [key, defaultPinning]);
    useEffect(() => {
        if (!key || !isReady) return;
        try {
            window.localStorage.setItem(key, JSON.stringify(stored.value));
            if (defaultPinning && stored.seeded) window.localStorage.setItem(`${key}-default`, "1");
        } catch (error) {
            console.warn("Unable to save column pinning", error);
        }
    }, [key, stored, isReady, defaultPinning]);
    const setPinning = useCallback((updater: Updater<ColumnPinningState>) => {
        setStored((current) => {
            const previous = current.ready && current.key === key ? current : readPreference(key, defaultPinning);
            const next = typeof updater === "function" ? updater(previous.value) : updater;
            const value = {
                left: [...new Set(next.left ?? [])].filter((id) => id !== "select"),
                right: [...new Set(next.right ?? [])].filter((id) => id !== "select" && !next.left?.includes(id)),
            };
            if (current.ready && current.key === key && JSON.stringify(current.value) === JSON.stringify(value)) return current;
            return { key, value, seeded: previous.seeded, ready: true };
        });
    }, [key, defaultPinning]);
    const reset = useCallback(() => setPinning(tableDefault(defaultPinning) ?? NO_PINS), [setPinning, defaultPinning]);
    return { pinning: isReady ? stored.value : NO_PINS, isReady, setPinning, reset };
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
