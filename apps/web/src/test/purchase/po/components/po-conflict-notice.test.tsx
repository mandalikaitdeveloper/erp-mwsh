// @vitest-environment jsdom
import { describe, test, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { PoConflictReloadedNotice } from "@/features/purchase/po/components/form/po-conflict-notice";

describe("PoConflictReloadedNotice", () => {
    test("the title wraps in a narrow dialog (R4-F1)", () => {
        render(<PoConflictReloadedNotice />);
        const title = screen.getByText("PO sudah berubah. Data terbaru sudah dimuat.");
        expect(title.className).toContain("line-clamp-none");
    });
});
