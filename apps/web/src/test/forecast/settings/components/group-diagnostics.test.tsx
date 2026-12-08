/** @vitest-environment jsdom */
import { render, screen } from "@testing-library/react";
import { describe, expect, test } from "vitest";
import { GroupDiagnostics } from "@/features/forecast/settings/components/group-diagnostics";
import type { ResponseForecastDiagnosticDTO } from "@erp/shared/forecast/settings/group.schema";

const diagnostics: ResponseForecastDiagnosticDTO[] = [
    { code: "NO_ANCHOR", severity: "WARNING", details: "Grup tidak memiliki Main Bottle" },
    { code: "EDAR_TOTAL_NOT_100", severity: "WARNING", item_id: "11111111-1111-4111-8111-111111111111", details: "Total EDAR tidak 100%" },
    { code: "MISSING_ROLE", severity: "WARNING", item_id: "22222222-2222-4222-8222-222222222222", details: "Role belum ditentukan" },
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

    test("shows the SKU of the member and never the raw item id", () => {
        render(<GroupDiagnostics diagnostics={diagnostics} members={[
            { item_id: "11111111-1111-4111-8111-111111111111", sku: "FG001" },
            { item_id: "22222222-2222-4222-8222-222222222222", sku: "FG002" },
        ]} />);
        expect(screen.getByText("FG001")).toBeTruthy();
        expect(screen.getByText("FG002")).toBeTruthy();
        expect(screen.queryByText("11111111-1111-4111-8111-111111111111")).toBeNull();
    });

    test("shows no identity for a diagnostic whose member is unknown", () => {
        render(<GroupDiagnostics diagnostics={diagnostics} />);
        expect(screen.queryByText("11111111-1111-4111-8111-111111111111")).toBeNull();
    });
});