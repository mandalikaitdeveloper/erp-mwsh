// @vitest-environment jsdom
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SPARKLE_WAVE_MS, SparkleFrame } from "@/components/ui/sparkle-frame";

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
    it("keeps the wave for the full 6.6 s, then removes it and keeps the frame", () => {
        vi.useFakeTimers();
        mockFrameRect(32);
        render(<SparkleFrame><span>PP</span></SparkleFrame>);
        act(() => { vi.advanceTimersByTime(SPARKLE_WAVE_MS - 1); });
        expect(waveOf()).not.toBeNull();
        act(() => { vi.advanceTimersByTime(1); });
        expect(waveOf()).toBeNull();
        expect(document.body.querySelector('[data-slot="sparkle-frame"]')).not.toBeNull();
    });
    it("plays no wave for a hidden avatar (zero size)", () => {
        mockFrameRect(0);
        render(<SparkleFrame><span>PP</span></SparkleFrame>);
        expect(waveOf()).toBeNull();
    });
});
