import { act } from "@testing-library/react";
import { expect } from "vitest";

const TABBABLE = "a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]";

/** Presses Tab (bounded) until `target` has focus; fails when `target` is not in the tab order (tabIndex -1). */
export async function tabTo(target: HTMLElement) {
    const order = () => Array.from(document.querySelectorAll<HTMLElement>(TABBABLE)).filter((element) => element.tabIndex >= 0);
    expect(order()).toContain(target);
    for (let press = 0; press < 80 && document.activeElement !== target; press += 1) {
        const stops = order();
        const next = stops[(stops.indexOf(document.activeElement as HTMLElement) + 1) % stops.length];
        await act(async () => { next.focus(); });
    }
    expect(document.activeElement).toBe(target);
}
