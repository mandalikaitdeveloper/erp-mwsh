import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Decision (2026-10-30, the account owner): the Zeus storm always plays in full, also when
// the device asks for reduced motion (iPhone Reduce Motion, Windows animations off).
// The flash spacing (at least 0.9 s, under WCAG 2.3.1) stays guarded in zeus-frame.test.tsx.
const styles = readFileSync(join(process.cwd(), "src/styles.css"), "utf8");

/** Bodies of the real `@media (... prefers-reduced-motion ...)` rules (comments skipped). */
export function reducedMotionBlocks(css: string): string[] {
    const source = css.replace(/\/\*[\s\S]*?\*\//g, "");
    const blocks: string[] = [];
    for (const match of source.matchAll(/@media[^{]*prefers-reduced-motion[^{]*\{/g)) {
        let depth = 1;
        let end = match.index + match[0].length;
        for (; end < source.length && depth > 0; end++) {
            if (source[end] === "{") depth++;
            if (source[end] === "}") depth--;
        }
        blocks.push(source.slice(match.index, end));
    }
    return blocks;
}

describe("Zeus storm under reduced motion", () => {
    it("finds a Zeus rule inside a reduced-motion block (self-check)", () => {
        const sample = "/* prefers-reduced-motion in a comment */ .a{} @media (prefers-reduced-motion: reduce) { .zeus-storm { display: none; } }";
        expect(reducedMotionBlocks(sample)).toHaveLength(1);
        expect(reducedMotionBlocks(sample)[0]).toContain(".zeus-storm");
    });
    it("no reduced-motion rule hides or stops the Zeus frame or storm", () => {
        const zeusRules = reducedMotionBlocks(styles).filter((block) => /zeus-(storm|frame)/.test(block));
        expect(zeusRules).toEqual([]);
    });
});
