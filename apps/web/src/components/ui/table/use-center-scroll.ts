import { useEffect, type RefObject } from "react";

type Box = RefObject<HTMLDivElement | null>;

/** The bottom rail is a sibling of the grid. Route both surfaces to the same horizontal offset. */
export function useCenterScroll(surface: Box, box: Box, overflow: number) {
    useEffect(() => {
        const root = surface.current;
        const grid = box.current;
        if (!root || !grid || overflow <= 0) return;

        const clamp = (x: number) => Math.max(0, Math.min(overflow, x));
        // Some browsers round scrollLeft. Keep fractional trackpad movement between events.
        let remainder = 0;
        const resetRemainder = () => { remainder = 0; };
        const wheel = (event: WheelEvent) => {
            if (event.ctrlKey || event.metaKey || event.altKey || event.defaultPrevented) return;
            const { deltaX, deltaY, target } = event;
            if (!(target instanceof Element) || (!event.cancelable && grid.contains(target))) return;

            // Leave vertical scrolling and scroll chaining to the browser. Some browsers already map Shift to deltaX.
            const vertical = Math.abs(deltaY) > Math.abs(deltaX);
            if (vertical && !event.shiftKey) return;
            const dx = vertical ? deltaY : deltaX;
            if (!dx) return;
            event.preventDefault();
            const unit = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16
                : event.deltaMode === WheelEvent.DOM_DELTA_PAGE ? grid.clientWidth : 1;
            const next = clamp(grid.scrollLeft + dx * unit + remainder);
            grid.scrollLeft = next;
            remainder = next - grid.scrollLeft;
        };

        let drag: { id: number; x: number; y: number; left: number; active: boolean } | undefined;
        const start = (event: PointerEvent) => {
            const target = event.target;
            if (event.pointerType !== "mouse" || event.button !== 0 || !(target instanceof Element)) return;
            if (!target.closest("tbody td[data-column-id]:not([data-pin-side])")) return;
            if (target.closest("button, input, textarea, select, a, label, [role=button], [contenteditable], [draggable=true]")) return;
            drag = { id: event.pointerId, x: event.clientX, y: event.clientY, left: grid.scrollLeft, active: false };
        };
        const move = (event: PointerEvent) => {
            if (!drag || event.pointerId !== drag.id) return;
            const dx = event.clientX - drag.x;
            if (!drag.active) {
                const dy = Math.abs(event.clientY - drag.y);
                if (dy >= 6 && dy > Math.abs(dx)) { drag = undefined; return; }
                if (Math.abs(dx) < 6) return;
                grid.setPointerCapture(event.pointerId);
                grid.dataset.panning = "true";
                drag.active = true;
            }
            grid.scrollLeft = clamp(drag.left - dx);
        };
        const end = () => {
            drag = undefined;
            delete grid.dataset.panning;
        };

        root.addEventListener("wheel", wheel, { passive: false });
        root.addEventListener("pointerdown", resetRemainder, true);
        root.addEventListener("keydown", resetRemainder, true);
        grid.addEventListener("pointerdown", start);
        grid.addEventListener("pointermove", move);
        grid.addEventListener("lostpointercapture", end);
        window.addEventListener("pointerup", end);
        window.addEventListener("pointercancel", end);
        window.addEventListener("blur", end);
        return () => {
            end();
            root.removeEventListener("wheel", wheel);
            root.removeEventListener("pointerdown", resetRemainder, true);
            root.removeEventListener("keydown", resetRemainder, true);
            grid.removeEventListener("pointerdown", start);
            grid.removeEventListener("pointermove", move);
            grid.removeEventListener("lostpointercapture", end);
            window.removeEventListener("pointerup", end);
            window.removeEventListener("pointercancel", end);
            window.removeEventListener("blur", end);
        };
    }, [surface, box, overflow]);
}
