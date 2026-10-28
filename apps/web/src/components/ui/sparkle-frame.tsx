import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

/**
 * Decorative game-style frame around an avatar: a spinning candy ring with twinkling
 * stars. On mount a hypnotic wave spreads from the avatar past the page center, holds
 * 5 s, and returns; the frame itself pops (grows, then settles) once. Styles live in
 * `styles.css` under `.sparkle-frame`; `size="lg"` is the profile page variant.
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
    return (
        <span
            data-slot="sparkle-frame"
            className={cn("sparkle-frame", size === "lg" && "sparkle-frame--lg", className)}
        >
            <span aria-hidden="true" className="sparkle-frame__wave" />
            <span aria-hidden="true" className="sparkle-frame__ring" />
            <span aria-hidden="true" className="sparkle-frame__star" />
            <span aria-hidden="true" className="sparkle-frame__star" />
            <span aria-hidden="true" className="sparkle-frame__star" />
            <span aria-hidden="true" className="sparkle-frame__star" />
            {children}
        </span>
    );
}
