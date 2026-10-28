import { useLayoutEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { createPortal } from "react-dom";

import { cn } from "@/lib/utils";

type WaveCenter = { x: number; y: number };

/** Length of the `sparkle-frame-hypno` animation in styles.css (6.6s). Keep both equal. */
export const SPARKLE_WAVE_MS = 6600;

/**
 * Decorative game-style frame around an avatar: a spinning pride-rainbow ring with
 * twinkling stars. On mount a hypnotic wave spreads from the avatar over the whole page,
 * holds 5 s, and returns; the frame itself pops (grows, then settles) once. Styles live
 * in `styles.css` under `.sparkle-frame`; `size="lg"` is the profile page variant.
 */
export function SparkleFrame({
    children,
    size = "sm",
    className,
}: {
    children: ReactNode;
    size?: "sm" | "lg";
    className?: string;
}) {
    const frameRef = useRef<HTMLSpanElement>(null);
    const [waveCenter, setWaveCenter] = useState<WaveCenter | null>(null);
    const [waveDone, setWaveDone] = useState(false);

    // DOM measurement, once after mount. The wave is portaled to <body> with position:
    // fixed, so the header blur and the sidebar overflow cannot clip or cover it. A hidden
    // avatar (zero size, e.g. the desktop sidebar on a phone) plays no wave. A timer, not
    // animationend, removes the wave: with reduced motion the animation never runs.
    useLayoutEffect(() => {
        const rect = frameRef.current?.getBoundingClientRect();
        if (!rect || rect.width === 0) return;
        setWaveCenter({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 });
        const timer = window.setTimeout(() => setWaveDone(true), SPARKLE_WAVE_MS);
        return () => window.clearTimeout(timer);
    }, []);

    return (
        <span
            ref={frameRef}
            data-slot="sparkle-frame"
            className={cn("sparkle-frame", size === "lg" && "sparkle-frame--lg", className)}
        >
            <span aria-hidden="true" className="sparkle-frame__ring" />
            <span aria-hidden="true" className="sparkle-frame__star sparkle-frame__star--1" />
            <span aria-hidden="true" className="sparkle-frame__star sparkle-frame__star--2" />
            <span aria-hidden="true" className="sparkle-frame__star sparkle-frame__star--3" />
            <span aria-hidden="true" className="sparkle-frame__star sparkle-frame__star--4" />
            {children}
            {waveCenter &&
                !waveDone &&
                createPortal(
                    <span
                        aria-hidden="true"
                        data-slot="sparkle-frame-wave"
                        className="sparkle-frame__wave"
                        style={{ left: waveCenter.x, top: waveCenter.y }}
                    />,
                    document.body,
                )}
        </span>
    );
}
