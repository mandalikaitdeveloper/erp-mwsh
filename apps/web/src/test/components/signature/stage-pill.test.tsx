/** @vitest-environment jsdom */
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { StagePill } from "@/components/signature/stage-pill";

afterEach(() => cleanup());

describe("StagePill", () => {
    it.each([
        ["DRAFT", "Draf"],
        ["DIAJUKAN", "Diajukan"],
        ["DIRILIS", "Dirilis"],
    ] as const)("shows %s as %s", (stage, label) => {
        render(<StagePill stage={stage} />);

        expect(screen.getByText(label)).toBeTruthy();
    });
});
