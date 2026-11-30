import { act } from "@testing-library/react";
import { expect } from "vitest";

const TABBABLE = "a[href],button,input,select,textarea,[tabindex]";

/**
 * Simulates the Tab order in jsdom: walks the tabbable elements in DOM order and calls `focus()` on
 * each until `target` has focus. It does not press a real Tab key. Fails when `target` is not in the
 * order (disabled or tabIndex -1). The real browser Tab check stays with QA (T17).
 */
export async function simulateTabOrderFocus(target: HTMLElement) {
    const order = () => Array.from(document.querySelectorAll<HTMLElement>(TABBABLE))
        .filter((element) => !element.matches(":disabled") && element.tabIndex >= 0);
    expect(order()).toContain(target);
    for (let press = 0; press < 80 && document.activeElement !== target; press += 1) {
        const stops = order();
        const next = stops[(stops.indexOf(document.activeElement as HTMLElement) + 1) % stops.length];
        await act(async () => { next.focus(); });
    }
    expect(document.activeElement).toBe(target);
}
