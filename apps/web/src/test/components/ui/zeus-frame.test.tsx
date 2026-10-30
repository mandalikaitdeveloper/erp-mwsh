// @vitest-environment jsdom
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ZEUS_BOLTS, ZEUS_FRAME_SRC, ZEUS_STORM_MS, ZeusFrame, boltPoints } from "@/components/ui/zeus-frame";

beforeEach(() => {
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 1000 });
    Object.defineProperty(window, "innerHeight", { configurable: true, value: 800 });
});
afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
});

function mockFrameRect(width: number) {
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({
        x: 100, y: 40, left: 100, top: 40, width, height: width, right: 100 + width, bottom: 40 + width, toJSON: () => ({}),
    });
}

const stormOf = () => document.body.querySelector<HTMLElement>('[data-slot="zeus-storm"]');
const frameOf = () => document.body.querySelector<HTMLElement>('[data-slot="zeus-frame"]')!;
const artOf = () => frameOf().querySelector<HTMLImageElement>('[data-slot="zeus-frame-art"]');

describe("ZeusFrame art", () => {
    it("shows the small animated frame art as a decorative image", () => {
        mockFrameRect(32);
        render(<ZeusFrame><span>PS</span></ZeusFrame>);
        const art = artOf();
        expect(art).not.toBeNull();
        expect(art!.getAttribute("src")).toBe(ZEUS_FRAME_SRC.sm);
        expect(art!.getAttribute("alt")).toBe("");
        expect(art!.getAttribute("aria-hidden")).toBe("true");
    });
    it("uses the large art on the profile size", () => {
        mockFrameRect(128);
        render(<ZeusFrame size="lg"><span>PS</span></ZeusFrame>);
        expect(frameOf().classList.contains("zeus-frame--lg")).toBe(true);
        expect(artOf()!.getAttribute("src")).toBe(ZEUS_FRAME_SRC.lg);
    });
    it("keeps the frame art after the storm ends", () => {
        vi.useFakeTimers();
        mockFrameRect(32);
        render(<ZeusFrame><span>PS</span></ZeusFrame>);
        act(() => { vi.advanceTimersByTime(ZEUS_STORM_MS); });
        expect(artOf()).not.toBeNull();
        expect(frameOf().classList.contains("zeus-frame--charged")).toBe(false);
    });
});

describe("ZeusFrame lightning storm", () => {
    it("portals the storm to body with one bolt per strike, each starting at the avatar center", () => {
        mockFrameRect(32);
        const { container } = render(<ZeusFrame><span>PS</span></ZeusFrame>);
        const storm = stormOf();
        expect(storm).not.toBeNull();
        expect(storm!.parentElement).toBe(document.body);
        expect(container.contains(storm)).toBe(false);
        const bolts = storm!.querySelectorAll('[data-slot="zeus-bolt"]');
        expect(bolts.length).toBe(ZEUS_BOLTS.length);
        for (const bolt of bolts) {
            const points = bolt.querySelector(".zeus-storm__bolt-core")!.getAttribute("points")!;
            expect(points.startsWith("116,56 ")).toBe(true);
        }
        expect(frameOf().classList.contains("zeus-frame--charged")).toBe(true);
    });
    it("keeps the storm for the full 6.6 s, then removes it", () => {
        vi.useFakeTimers();
        mockFrameRect(32);
        render(<ZeusFrame><span>PS</span></ZeusFrame>);
        act(() => { vi.advanceTimersByTime(ZEUS_STORM_MS - 1); });
        expect(stormOf()).not.toBeNull();
        act(() => { vi.advanceTimersByTime(1); });
        expect(stormOf()).toBeNull();
    });
    it("plays no storm for a hidden avatar (zero size), still shows the art", () => {
        mockFrameRect(0);
        render(<ZeusFrame><span>PS</span></ZeusFrame>);
        expect(stormOf()).toBeNull();
        expect(artOf()).not.toBeNull();
    });
    it("spreads the strikes so the sky flashes less than once per second", () => {
        const delays = ZEUS_BOLTS.map((bolt) => bolt.delay);
        // 1e-9 absorbs float error (4.1 - 3.2 = 0.8999...); the spacing rule is 0.9 s.
        for (let i = 1; i < delays.length; i++) expect(delays[i] - delays[i - 1]).toBeGreaterThanOrEqual(0.9 - 1e-9);
        expect(delays[delays.length - 1]).toBeLessThan(ZEUS_STORM_MS / 1000);
    });
});

describe("boltPoints", () => {
    it("runs from the avatar center to the target with one point per bend", () => {
        const points = boltPoints(ZEUS_BOLTS[0], { x: 100, y: 50, width: 1000, height: 800 }).split(" ");
        expect(points[0]).toBe("100,50");
        expect(points[points.length - 1]).toBe(`${Math.round(0.12 * 1000)},${Math.round(0.88 * 800)}`);
        expect(points.length).toBe(ZEUS_BOLTS[0].bends.length + 2);
    });
});
