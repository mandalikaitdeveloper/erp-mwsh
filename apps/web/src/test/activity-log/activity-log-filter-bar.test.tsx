// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { ActivityLogFilterBar } from "@/features/activity-log/components/filter-bar";

describe("ActivityLogFilterBar", () => {
    it("uses combobox controls for activity and date-range filters", () => {
        render(
            <ActivityLogFilterBar
                filters={{}}
                onChange={() => undefined}
                onSearchChange={() => undefined}
                onEmailChange={() => undefined}
                onReset={() => undefined}
            />,
        );

        expect(screen.getAllByRole("combobox")).toHaveLength(2);
    });
});
