import { useLayoutEffect, useRef, type RefObject } from "react";

type Positions = Map<string, DOMRect>;
type Shift = { from: number; to: number };

const reducedMotion = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

function positions(grid: HTMLElement): Positions {
    const result: Positions = new Map();
    for (const header of grid.querySelectorAll<HTMLElement>("thead th[data-column-id]")) {
        const label = header.firstElementChild ?? header;
        result.set(header.dataset.columnId!, label.getBoundingClientRect());
    }
    return result;
}

// Translate the label inside each header so the drop targets stay under the pointer.
function slide(grid: HTMLElement, shifts: Map<string, Shift>, preview: boolean) {
    const animations: Animation[] = [];
    if (!shifts.size) return animations;
    const frame = (x: number) => ({transform: `translateX(${x}px)`, pointerEvents: "none"});
    for (const cell of grid.querySelectorAll<HTMLElement>("thead th[data-column-id], tbody td[data-column-id]")) {
        const shift = shifts.get(cell.dataset.columnId!);
        if (!shift) continue;
        const target = cell.tagName === "TH" ? cell.firstElementChild : cell;
        const animation = target?.animate?.([frame(shift.from), frame(shift.to)], {
            duration: 180, easing: "cubic-bezier(0.2, 0, 0, 1)", fill: preview ? "forwards" : "none",
        });
        if (animation) animations.push(animation);
    }
    return animations;
}

/** Preview same-side moves without changing table state. Measure committed moves after sticky offsets settle. */
export function useColumnMotion(box: RefObject<HTMLDivElement | null>) {
    const before = useRef<Positions | null>(null);
    const active = useRef<Animation[]>([]);
    const hover = useRef<string | undefined>(undefined);

    const transition = (grid: HTMLElement, start: Positions, offsets?: Map<string, number>) => {
        for (const animation of active.current) animation.cancel();
        const shifts = new Map<string, Shift>();
        // An unpinned column can land several screens away. Stop its visible travel at the edge.
        const viewport = grid.getBoundingClientRect();
        const limit = (rect: DOMRect) => Math.max(viewport.left - rect.width, Math.min(rect.left, viewport.right));
        for (const [id, rect] of positions(grid)) {
            const previous = start.get(id) ?? rect;
            const from = (offsets ? previous.left : limit(previous)) - rect.left;
            const to = offsets ? offsets.get(id) ?? 0 : limit(rect) - rect.left;
            if (from !== to || offsets?.has(id)) shifts.set(id, {from, to});
        }
        active.current = slide(grid, shifts, !!offsets);
    };

    const preview = (source?: string, target?: string) => {
        const grid = box.current;
        if (!grid || hover.current === target || before.current || reducedMotion()) return;
        hover.current = target;
        const offsets = new Map<string, number>();
        if (source && target) {
            const headers = Array.from(grid.querySelectorAll<HTMLElement>("thead th[data-column-id]"));
            const from = headers.findIndex(header => header.dataset.columnId === source);
            const to = headers.findIndex(header => header.dataset.columnId === target);
            const sourceHeader = headers[from], targetHeader = headers[to];
            if (sourceHeader && targetHeader && sourceHeader.dataset.pinSide === targetHeader.dataset.pinSide) {
                const first = sourceHeader.getBoundingClientRect(), last = targetHeader.getBoundingClientRect();
                offsets.set(source, from < to ? last.right - first.right : last.left - first.left);
                for (const header of headers.slice(Math.min(from, to), Math.max(from, to) + 1)) {
                    const id = header.dataset.columnId!;
                    if (id !== source) offsets.set(id, from < to ? -first.width : first.width);
                }
            }
        }
        transition(grid, positions(grid), offsets.size ? offsets : undefined);
    };

    const capture = () => {
        hover.current = undefined;
        if (box.current && !reducedMotion()) before.current = positions(box.current);
    };
    useLayoutEffect(() => {
        if (before.current && box.current) transition(box.current, before.current);
        before.current = null;
    });
    return { capture, preview };
}
