/** @vitest-environment jsdom */
import { render, screen, fireEvent } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";
import { GroupMemberCard } from "@/features/forecast/settings/components/group-member-card";
import type { ResponseForecastGroupMemberDTO } from "@erp/shared/forecast/settings/group.schema";

const member: ResponseForecastGroupMemberDTO = {
    fg_slug: "fg-parfum-a",
    fg_code: "FG001",
    fg_name: "Parfum A EDP 100ml",
    role: "ANCHOR",
    mirror_source_fg_slug: null,
    reference_distribution_percentage: 50,
    distribution_percentage: 50,
    is_forecast_eligible: true,
};

describe("GroupMemberCard", () => {
    test("renders FG code and name", () => {
        render(<GroupMemberCard member={member} onRemove={() => {}} />);
        expect(screen.getByText("FG001")).toBeTruthy();
        expect(screen.getByText("Parfum A EDP 100ml")).toBeTruthy();
    });

    test("renders role badge", () => {
        render(<GroupMemberCard member={member} onRemove={() => {}} />);
        expect(screen.getByText("ANCHOR")).toBeTruthy();
    });

    test("renders ACUAN and EDAR values", () => {
        render(<GroupMemberCard member={member} onRemove={() => {}} />);
        expect(screen.getByText(/EDAR: 50/)).toBeTruthy();
        expect(screen.getByText(/ACUAN: 50/)).toBeTruthy();
    });

    test("shows remove button", () => {
        render(<GroupMemberCard member={member} onRemove={() => {}} />);
        expect(screen.getByRole("button", { name: /hapus/i })).toBeTruthy();
    });

    test("calls onRemove when remove clicked", () => {
        const onRemove = vi.fn();
        render(<GroupMemberCard member={member} onRemove={onRemove} />);
        fireEvent.click(screen.getByRole("button", { name: /hapus/i }));
        expect(onRemove).toHaveBeenCalledWith("fg-parfum-a");
    });

    test("shows mirror source slug when present", () => {
        const mirrorMember = { ...member, mirror_source_fg_slug: "fg-sumber", role: "MIRROR" as const };
        render(<GroupMemberCard member={mirrorMember} onRemove={() => {}} />);
        expect(screen.getByText(/fg-sumber/)).toBeTruthy();
    });

    test("does not render UUID labels", () => {
        const { container } = render(<GroupMemberCard member={member} onRemove={() => {}} />);
        expect(container.querySelector('[id*="uuid"]')).toBeNull();
        expect(container.innerHTML).not.toContain(member.fg_slug);
    });
});