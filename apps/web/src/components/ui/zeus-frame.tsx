import { useLayoutEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { createPortal } from "react-dom";

import { cn } from "@/lib/utils";

/** Length of the lightning storm (`zeus-storm-*` animations in styles.css, 6.6s). Keep both equal. */
export const ZEUS_STORM_MS = 6600;

/** Animated Zeus frame art (apps/web/public): transparent animated WebP, 48 frames. */
export const ZEUS_FRAME_SRC = { sm: "/zeus-frame-sm.webp", lg: "/zeus-frame-lg.webp" } as const;

/**
 * Bolts Zeus throws from the avatar. Targets are viewport fractions; `bends` are fixed
 * sideways offsets (fractions of the bolt length) for the zigzag, so render stays pure.
 * Delays spread 6 strikes over the storm: under one flash per second (WCAG 2.3.1).
 */
export const ZEUS_BOLTS = [
    { to: [0.12, 0.88], bends: [0.06, -0.08, 0.05, -0.06, 0.04], delay: 0.35 },
    { to: [0.55, 0.96], bends: [-0.07, 0.05, -0.08, 0.04, -0.05], delay: 1.3 },
    { to: [0.92, 0.62], bends: [0.05, -0.06, 0.07, -0.05, 0.06], delay: 2.25 },
    { to: [0.3, 0.45], bends: [-0.06, 0.07, -0.04, 0.06, -0.05], delay: 3.2 },
    { to: [0.78, 0.18], bends: [0.07, -0.05, 0.06, -0.07, 0.04], delay: 4.1 },
    { to: [0.05, 0.25], bends: [-0.05, 0.06, -0.07, 0.05, -0.04], delay: 5.0 },
] as const;

type StormOrigin = { x: number; y: number; width: number; height: number };

/** Zigzag polyline from the avatar center to the bolt target, as SVG `points`. */
export function boltPoints(bolt: (typeof ZEUS_BOLTS)[number], origin: StormOrigin): string {
    const tx = bolt.to[0] * origin.width;
    const ty = bolt.to[1] * origin.height;
    const dx = tx - origin.x;
    const dy = ty - origin.y;
    const length = Math.hypot(dx, dy) || 1;
    const nx = -dy / length; // unit normal: the side the zigzag bends to
    const ny = dx / length;
    const steps = bolt.bends.length + 1;
    const points: string[] = [`${Math.round(origin.x)},${Math.round(origin.y)}`];
    bolt.bends.forEach((bend, index) => {
        const t = (index + 1) / steps;
        const x = origin.x + dx * t + nx * bend * length;
        const y = origin.y + dy * t + ny * bend * length;
        points.push(`${Math.round(x)},${Math.round(y)}`);
    });
    points.push(`${Math.round(tx)},${Math.round(ty)}`);
    return points.join(" ");
}

/**
 * Zeus avatar frame: the animated golden frame art with lightning sits around the avatar.
 * On mount a lightning storm plays over the whole page for 6.6 s (the page dims, Zeus
 * throws bolts from the avatar, the sky flashes), and the frame pops once. Styles live in
 * `styles.css` under `.zeus-frame` and `.zeus-storm`; `size="lg"` is the profile page variant.
 */
export function ZeusFrame({
    children,
    size = "sm",
    className,
}: {
    children: ReactNode;
    size?: "sm" | "lg";
    className?: string;
}) {
    const frameRef = useRef<HTMLSpanElement>(null);
    const [stormOrigin, setStormOrigin] = useState<StormOrigin | null>(null);
    const [stormDone, setStormDone] = useState(false);

    // DOM measurement, once after mount. The storm is portaled to <body> with position:
    // fixed, so the header blur and the sidebar overflow cannot clip or cover it. A hidden
    // avatar (zero size, e.g. the desktop sidebar on a phone) plays no storm. A timer ends
    // the storm at the same 6.6 s as the CSS timeline. The storm also plays when the device
    // asks for reduced motion (account owner's choice, see styles.css).
    useLayoutEffect(() => {
        const rect = frameRef.current?.getBoundingClientRect();
        if (!rect || rect.width === 0) return;
        setStormOrigin({
            x: rect.left + rect.width / 2,
            y: rect.top + rect.height / 2,
            width: window.innerWidth,
            height: window.innerHeight,
        });
        const timer = window.setTimeout(() => setStormDone(true), ZEUS_STORM_MS);
        return () => window.clearTimeout(timer);
    }, []);

    const storming = stormOrigin !== null && !stormDone;

    return (
        <span
            ref={frameRef}
            data-slot="zeus-frame"
            className={cn("zeus-frame", size === "lg" && "zeus-frame--lg", storming && "zeus-frame--charged", className)}
        >
            {children}
            <img
                aria-hidden="true"
                alt=""
                src={ZEUS_FRAME_SRC[size]}
                draggable={false}
                data-slot="zeus-frame-art"
                className="zeus-frame__art"
            />
            {storming &&
                createPortal(
                    <span aria-hidden="true" data-slot="zeus-storm" className="zeus-storm">
                        <span className="zeus-storm__dim" />
                        <span className="zeus-storm__flash" />
                        <svg
                            className="zeus-storm__sky"
                            width={stormOrigin.width}
                            height={stormOrigin.height}
                            viewBox={`0 0 ${stormOrigin.width} ${stormOrigin.height}`}
                        >
                            {ZEUS_BOLTS.map((bolt) => {
                                const points = boltPoints(bolt, stormOrigin);
                                return (
                                    <g
                                        key={bolt.delay}
                                        data-slot="zeus-bolt"
                                        className="zeus-storm__bolt"
                                        style={{ animationDelay: `${bolt.delay}s` }}
                                    >
                                        <polyline className="zeus-storm__bolt-glow" points={points} />
                                        <polyline className="zeus-storm__bolt-core" points={points} />
                                    </g>
                                );
                            })}
                        </svg>
                    </span>,
                    document.body,
                )}
        </span>
    );
}
