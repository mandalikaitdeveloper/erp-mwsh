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
        let frame: number | undefined;
        let destination = 0;
        let easedTarget = 0;
        let lastFrame = 0;
        let lastInput = -Infinity;
        let vertical = false;
        const stop = () => {
            if (frame !== undefined) cancelAnimationFrame(frame);
            frame = undefined;
            remainder = 0;
        };
        const write = (next: number) => {
            grid.scrollLeft = next;
            remainder = next - grid.scrollLeft;
        };
        // Ease the target and the offset so each new notch builds speed gradually.
        const advance = (time: number) => {
            const elapsed = Math.max(0, time - lastFrame);
            lastFrame = time;
            const progress = 1 - Math.exp(-elapsed / 26);
            easedTarget += (destination - easedTarget) * progress;
            const current = grid.scrollLeft + remainder;
            const next = current + (easedTarget - current) * progress;
            if (Math.abs(destination - next) < 0.5) {
                write(destination);
                frame = undefined;
                return;
            }
            write(next);
            frame = requestAnimationFrame(advance);
        };
        const wheel = (event: WheelEvent) => {
            if (event.ctrlKey || event.metaKey || event.altKey || event.defaultPrevented) return;
            const { deltaX, deltaY, target } = event;
            if (!(target instanceof Element) || (!event.cancelable && grid.contains(target))) return;
            const cell = target.closest("th[data-column-id], td[data-column-id]");
            const center = cell && grid.contains(cell) && !cell.hasAttribute("data-pin-side");
            const x = Math.abs(deltaX), y = Math.abs(deltaY);
            // Keep the previous axis for near-diagonal samples in the same gesture.
            const now = performance.now();
            if (!center || event.shiftKey || now - lastInput >= 100 || Math.max(x, y) > 1.4 * Math.min(x, y)) {
                vertical = !event.shiftKey && y > x;
            }
            lastInput = center && !event.shiftKey ? now : -Infinity;
            if (vertical) {
                if (!center) return;
                if (frame !== undefined && (destination - grid.scrollLeft) * deltaY < 0) stop();
                // At either end the next outward gesture can scroll the rows or the page.
                if (deltaY < 0 ? grid.scrollLeft <= 0 : grid.scrollLeft >= overflow) return;
            }
            const dx = vertical ? deltaY : deltaX || (event.shiftKey ? deltaY : 0);
            if (!dx) return;
            event.preventDefault();
            const unit = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16
                : event.deltaMode === WheelEvent.DOM_DELTA_PAGE ? grid.clientWidth : 1;
            const distance = dx * unit;
            // Small trackpad deltas already include momentum. Keep them directly coupled to the fingers.
            if (!vertical || (frame === undefined && Math.abs(distance) < 32)
                || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
                if (frame !== undefined) stop();
                write(clamp(grid.scrollLeft + distance + remainder));
                return;
            }
            if (frame === undefined) {
                destination = grid.scrollLeft + remainder;
                easedTarget = destination;
                lastFrame = now;
                frame = requestAnimationFrame(advance);
            }
            destination = clamp(destination + distance);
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
        root.addEventListener("pointerdown", stop, true);
        root.addEventListener("keydown", stop, true);
        grid.addEventListener("pointerdown", start);
        grid.addEventListener("pointermove", move);
        grid.addEventListener("lostpointercapture", end);
        window.addEventListener("pointerup", end);
        window.addEventListener("pointercancel", end);
        window.addEventListener("blur", end);
        return () => {
            end();
            root.removeEventListener("wheel", wheel);
            stop();
            root.removeEventListener("pointerdown", stop, true);
            root.removeEventListener("keydown", stop, true);
            grid.removeEventListener("pointerdown", start);
            grid.removeEventListener("pointermove", move);
            grid.removeEventListener("lostpointercapture", end);
            window.removeEventListener("pointerup", end);
            window.removeEventListener("pointercancel", end);
            window.removeEventListener("blur", end);
        };
    }, [surface, box, overflow]);
}
