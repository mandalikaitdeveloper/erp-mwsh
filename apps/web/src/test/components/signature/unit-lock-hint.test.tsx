// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { UnitLockHint } from "@/components/signature/unit-lock-hint";

describe("UnitLockHint (ui.md:31, BR22)", () => {
    it("shows nothing for an open unit", () => {
        const { container } = render(<UnitLockHint locked={false} stage="DRAFT" />);
        expect(container.textContent).toBe("");
    });

    it("WAITING_APPROVAL: wait for Manager SC", () => {
        render(<UnitLockHint locked stage="WAITING_APPROVAL" />);
        expect(screen.getByRole("status").textContent).toBe("Tunggu keputusan Manager SC");
    });

    it("APPROVED: start a revision first", () => {
        render(<UnitLockHint locked stage="APPROVED" />);
        expect(screen.getByRole("status").textContent).toBe("Mulai Revisi dulu");
    });

    it.each(["DIAJUKAN", "DIRILIS", undefined] as const)("a legacy stage (%s) or no stage keeps the old hint", (stage) => {
        render(<UnitLockHint locked stage={stage} />);
        expect(screen.getByRole("status").textContent).toBe("Rekomendasi sudah diajukan. Batalkan tanda tangan dulu.");
    });
});
