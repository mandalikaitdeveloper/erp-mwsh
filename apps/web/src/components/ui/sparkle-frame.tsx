import { useLayoutEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { createPortal } from "react-dom";

import { cn } from "@/lib/utils";

type WaveCenter = { x: number; y: number };

/** Length of the `sparkle-frame-hypno` animation in styles.css (6.6s). Keep both equal. */
export const SPARKLE_WAVE_MS = 6600;

/** Pride flag ornament that sits on top of the border after the wave (apps/web/public). */
export const SPARKLE_FLAG_SRC = "/pride-flag.png";

/**
 * Decorative game-style frame around an avatar: a spinning pride-rainbow ring with
 * twinkling stars. On mount a hypnotic wave spreads from the avatar over the whole page,
 * holds 5 s, and returns; the frame itself pops (grows, then settles) once. When the wave
 * ends, the ring settles into the six-stripe pride colors and the pride flag image drops
 * onto the top of the border, waves, and stays. Styles live in `styles.css` under
 * `.sparkle-frame`; `size="lg"` is the profile page variant.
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
    const [settled, setSettled] = useState(false);

    // DOM measurement, once after mount. The wave is portaled to <body> with position:
    // fixed, so the header blur and the sidebar overflow cannot clip or cover it. A hidden
    // avatar (zero size, e.g. the desktop sidebar on a phone) plays no wave. A timer, not
    // animationend, ends the wave and settles the flag ring: with reduced motion the
    // animation never runs.
    useLayoutEffect(() => {
        const rect = frameRef.current?.getBoundingClientRect();
        if (rect && rect.width > 0) {
            setWaveCenter({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 });
        }
        const timer = window.setTimeout(() => setSettled(true), SPARKLE_WAVE_MS);
        return () => window.clearTimeout(timer);
    }, []);

    return (
        <span
            ref={frameRef}
            data-slot="sparkle-frame"
            className={cn(
                "sparkle-frame",
                size === "lg" && "sparkle-frame--lg",
                settled && "sparkle-frame--flag",
                className,
            )}
        >
            <span aria-hidden="true" className="sparkle-frame__ring" />
            <span aria-hidden="true" className="sparkle-frame__star sparkle-frame__star--1" />
            <span aria-hidden="true" className="sparkle-frame__star sparkle-frame__star--2" />
            <span aria-hidden="true" className="sparkle-frame__star sparkle-frame__star--3" />
            <span aria-hidden="true" className="sparkle-frame__star sparkle-frame__star--4" />
            {children}
            {settled && (
                <img
                    aria-hidden="true"
                    alt=""
                    src={SPARKLE_FLAG_SRC}
                    draggable={false}
                    data-slot="sparkle-frame-flag"
                    className="sparkle-frame__flag"
                />
            )}
            {waveCenter &&
                !settled &&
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
