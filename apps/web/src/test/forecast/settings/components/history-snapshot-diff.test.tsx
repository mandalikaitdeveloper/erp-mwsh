/** @vitest-environment jsdom */
import { render, screen } from "@testing-library/react";
import { describe, expect, test } from "vitest";
import { SnapshotDiff } from "@/features/forecast/settings/components/history-snapshot-diff";
import type { ForecastConfigSnapshotDTO } from "@erp/shared/forecast/settings/history.schema";

const member = (fgSlug: string, fgCode?: string, fgName?: string, edar = 10) => ({
    fg_slug: fgSlug,
    ...(fgCode ? { fg_code: fgCode } : {}),
    ...(fgName ? { fg_name: fgName } : {}),
    role: "INDEPENDENT" as const,
    mirror_source_fg_slug: null,
    reference_distribution_percentage: 10,
    distribution_percentage: edar,
    safety_percentage: 5,
});

const snapshot = (members: ReturnType<typeof member>[]): ForecastConfigSnapshotDTO => ({
    kind: "GROUP",
    name: "G1",
    is_others: false,
    version: 1,
    members,
});

describe("SnapshotDiff", () => {
    test("matches duplicate display names by fg_slug without collapsing rows", () => {
        render(<SnapshotDiff before={snapshot([
            member("fg-a", "A", "Nama Sama", 10),
            member("fg-b", "B", "Nama Sama", 20),
        ])} after={snapshot([
            member("fg-a", "A", "Nama Sama", 15),
            member("fg-b", "B", "Nama Sama", 25),
        ])} />);
        expect(screen.getByText("15%")).toBeTruthy();
        expect(screen.getByText("25%")).toBeTruthy();
        expect(screen.getAllByText(/Nama Sama · EDAR/)).toHaveLength(2);
    });

    test("keeps two legacy members distinguishable without using raw slug as the primary label", () => {
        render(<SnapshotDiff before={null} after={snapshot([
            member("legacy-alpha"),
            member("legacy-beta"),
        ])} />);
        const labels = screen.getAllByText(/Finish Good \(legacy\) .* · EDAR/);
        expect(labels).toHaveLength(2);
        expect(labels[0]?.textContent).not.toBe(labels[1]?.textContent);
        expect(screen.queryByText(/^legacy-alpha · EDAR$/)).toBeNull();
    });
});
