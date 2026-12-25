// @vitest-environment jsdom
import { describe, test, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { PoConflictReloadedNotice } from "@/features/purchase/po/components/form/po-conflict-notice";

describe("PoConflictReloadedNotice", () => {
    test("the title has the exact line-clamp-none class and not line-clamp-1 (R5-F1)", () => {
        render(<PoConflictReloadedNotice />);
        const title = screen.getByText("PO sudah berubah. Data terbaru sudah dimuat.");
        expect(title.classList.contains("line-clamp-none")).toBe(true);
        expect(title.classList.contains("line-clamp-1")).toBe(false);
    });
});
