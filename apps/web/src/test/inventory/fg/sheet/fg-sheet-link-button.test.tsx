/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { FGSheetLinkButton } from "@/features/inventory/fg/components/fg-sheet-link-button";

const stubEnv = (url: string | undefined) => {
    vi.stubEnv("VITE_GOOGLE_FG_SHEET_URL", url ?? "");
};

afterEach(() => {
    vi.unstubAllEnvs();
    cleanup();
});

describe("FGSheetLinkButton", () => {
    it("renders anchor with target=_blank when env URL is set", () => {
        stubEnv("https://docs.google.com/spreadsheets/d/abc/edit");
        render(<FGSheetLinkButton />);

        const link = screen.getByRole("link", { name: /sheet/i });
        expect(link.getAttribute("href")).toBe("https://docs.google.com/spreadsheets/d/abc/edit");
        expect(link.getAttribute("target")).toBe("_blank");
        expect(link.getAttribute("rel")).toContain("noopener");
    });

    it("renders disabled button (no link) when env URL is missing", () => {
        stubEnv(undefined);
        render(<FGSheetLinkButton />);

        expect(screen.queryByRole("link")).toBeNull();
        const btn = screen.getByRole("button", { name: /sheet/i }) as HTMLButtonElement;
        expect(btn.disabled).toBe(true);
    });

    it("rejects non-https URL (treats as missing)", () => {
        stubEnv("javascript:alert(1)");
        render(<FGSheetLinkButton />);

        expect(screen.queryByRole("link")).toBeNull();
        const btn = screen.getByRole("button", { name: /sheet/i }) as HTMLButtonElement;
        expect(btn.disabled).toBe(true);
    });
});
