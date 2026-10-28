// @vitest-environment jsdom
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SPARKLE_FLAG_SRC, SPARKLE_WAVE_MS, SparkleFrame } from "@/components/ui/sparkle-frame";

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

const waveOf = () => document.body.querySelector<HTMLElement>('[data-slot="sparkle-frame-wave"]');
const frameOf = () => document.body.querySelector<HTMLElement>('[data-slot="sparkle-frame"]')!;
const flagOf = () => frameOf().querySelector<HTMLImageElement>('[data-slot="sparkle-frame-flag"]');

describe("SparkleFrame hypnotic wave", () => {
    it("portals the wave to body, centered on the avatar, outside the frame", () => {
        mockFrameRect(32);
        const { container } = render(<SparkleFrame><span>PP</span></SparkleFrame>);
        const wave = waveOf();
        expect(wave).not.toBeNull();
        expect(container.contains(wave)).toBe(false);
        expect(wave!.parentElement).toBe(document.body);
        expect(wave!.style.left).toBe("116px");
        expect(wave!.style.top).toBe("56px");
    });
    it("keeps the wave for the full 6.6 s, then removes it and settles the flag ring", () => {
        vi.useFakeTimers();
        mockFrameRect(32);
        render(<SparkleFrame><span>PP</span></SparkleFrame>);
        act(() => { vi.advanceTimersByTime(SPARKLE_WAVE_MS - 1); });
        expect(waveOf()).not.toBeNull();
        expect(frameOf().classList.contains("sparkle-frame--flag")).toBe(false);
        expect(flagOf()).toBeNull();
        act(() => { vi.advanceTimersByTime(1); });
        expect(waveOf()).toBeNull();
        expect(frameOf().classList.contains("sparkle-frame--flag")).toBe(true);
        expect(frameOf().querySelector(".sparkle-frame__ring")).not.toBeNull();
    });
    it("adds the flag image as a separate decorative element above the border", () => {
        vi.useFakeTimers();
        mockFrameRect(32);
        render(<SparkleFrame><span>PP</span></SparkleFrame>);
        act(() => { vi.advanceTimersByTime(SPARKLE_WAVE_MS); });
        const flag = flagOf();
        expect(flag).not.toBeNull();
        expect(flag!.getAttribute("src")).toBe(SPARKLE_FLAG_SRC);
        expect(flag!.getAttribute("alt")).toBe("");
        expect(flag!.getAttribute("aria-hidden")).toBe("true");
        expect(flag!.classList.contains("sparkle-frame__flag")).toBe(true);
        expect(flag!.closest(".sparkle-frame__ring")).toBeNull();
    });
    it("plays no wave for a hidden avatar (zero size), still settles the flag ring", () => {
        vi.useFakeTimers();
        mockFrameRect(0);
        render(<SparkleFrame><span>PP</span></SparkleFrame>);
        expect(waveOf()).toBeNull();
        act(() => { vi.advanceTimersByTime(SPARKLE_WAVE_MS); });
        expect(frameOf().classList.contains("sparkle-frame--flag")).toBe(true);
    });
});
