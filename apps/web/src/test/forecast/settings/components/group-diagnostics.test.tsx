/** @vitest-environment jsdom */
import { render, screen } from "@testing-library/react";
import { describe, expect, test } from "vitest";
import { GroupDiagnostics } from "@/features/forecast/settings/components/group-diagnostics";
import type { ResponseForecastDiagnosticDTO } from "@erp/shared/forecast/settings/group.schema";

const diagnostics: ResponseForecastDiagnosticDTO[] = [
    { code: "NO_ANCHOR", severity: "WARNING", details: "Grup tidak memiliki Main Bottle" },
    { code: "EDAR_TOTAL_NOT_100", severity: "WARNING", fg_slug: "fg-1", details: "Total EDAR tidak 100%" },
    { code: "MISSING_ROLE", severity: "WARNING", fg_slug: "fg-2", details: "Role belum ditentukan" },
];

describe("GroupDiagnostics", () => {
    test("renders all diagnostics", () => {
        render(<GroupDiagnostics diagnostics={diagnostics} />);
        expect(screen.getByText(/Grup tidak memiliki Main Bottle/)).toBeTruthy();
        expect(screen.getByText(/Total EDAR tidak 100%/)).toBeTruthy();
        expect(screen.getByText(/Role belum ditentukan/)).toBeTruthy();
    });

    test("renders nothing when empty", () => {
        const { container } = render(<GroupDiagnostics diagnostics={[]} />);
        expect(container.innerHTML).toBe("");
    });

    test("shows diagnostic code per item", () => {
        render(<GroupDiagnostics diagnostics={diagnostics} />);
        expect(screen.getByText("NO_ANCHOR")).toBeTruthy();
        expect(screen.getByText("EDAR_TOTAL_NOT_100")).toBeTruthy();
    });

    test("shows fg_slug when present", () => {
        render(<GroupDiagnostics diagnostics={diagnostics} />);
        expect(screen.getByText("fg-1")).toBeTruthy();
        expect(screen.getByText("fg-2")).toBeTruthy();
    });
});