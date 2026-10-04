/** @vitest-environment jsdom */
import { render, screen, fireEvent } from "@testing-library/react";
import { describe, expect, test, vi, beforeEach } from "vitest";

const permissionState = vi.hoisted(() => ({ permissions: new Set<string>() }));

vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({
        has: (perm: string) => permissionState.permissions.has(perm),
        hasAny: (perms: string[]) => perms.some((p) => permissionState.permissions.has(p)),
        hasAll: (perms: string[]) => perms.every((p) => permissionState.permissions.has(p)),
    }),
}));

import { GroupMemberCard } from "@/features/forecast/settings/components/group-member-card";
import type { ResponseForecastGroupMemberDTO } from "@erp/shared/forecast/settings/group.schema";

const member: ResponseForecastGroupMemberDTO = {
    fg_slug: "fg-parfum-a",
    fg_code: "FG001",
    fg_name: "Parfum A EDP 100ml",
    role: "MAIN_BOTTLE",
    mirror_source_fg_slug: null,
    reference_distribution_percentage: 50,
    distribution_percentage: 50,
    safety_percentage: 20,
    is_forecast_eligible: true,
};

const mirrorSource: ResponseForecastGroupMemberDTO = {
    fg_slug: "fg-sumber",
    fg_code: "FG000",
    fg_name: "Parfum Sumber",
    role: "MAIN_BOTTLE",
    mirror_source_fg_slug: null,
    reference_distribution_percentage: 50,
    distribution_percentage: 50,
    safety_percentage: 20,
    is_forecast_eligible: true,
};

function renderCard(
    props: Partial<React.ComponentProps<typeof GroupMemberCard>> = {},
) {
    return render(
        <GroupMemberCard
            member={member}
            groupMembers={[member]}
            onPatch={() => {}}
            onRemove={() => {}}
            {...props}
        />,
    );
}

describe("GroupMemberCard", () => {
    beforeEach(() => {
        permissionState.permissions = new Set([
            "forecast:read",
            "forecast:settings",
            "forecast:acuan-manage",
            "forecast:edar-manage",
        ]);
    });

    test("renders FG code and name", () => {
        renderCard();
        expect(screen.getByText("FG001")).toBeTruthy();
        expect(screen.getByText("Parfum A EDP 100ml")).toBeTruthy();
    });

    test("renders editable ACUAN and EDAR inputs with full permissions", () => {
        renderCard();
        expect(screen.getByLabelText(/ACUAN Parfum A EDP 100ml/i)).toBeTruthy();
        expect(screen.getByLabelText(/EDAR Parfum A EDP 100ml/i)).toBeTruthy();
    });

    test("shows remove button", () => {
        renderCard();
        expect(screen.getByRole("button", { name: /hapus/i })).toBeTruthy();
    });

    test("calls onRemove when remove clicked", () => {
        const onRemove = vi.fn();
        renderCard({ onRemove });
        fireEvent.click(screen.getByRole("button", { name: /hapus/i }));
        expect(onRemove).toHaveBeenCalledWith("fg-parfum-a");
    });

    test("editing EDAR calls onPatch with numeric value", () => {
        const onPatch = vi.fn();
        renderCard({ onPatch });
        fireEvent.change(screen.getByLabelText(/EDAR Parfum A EDP 100ml/i), {
            target: { value: "75" },
        });
        expect(onPatch).toHaveBeenCalledWith({ distribution_percentage: 75 });
    });

    test("editing SAFETY calls onPatch with numeric value", () => {
        const onPatch = vi.fn();
        renderCard({ onPatch });
        fireEvent.change(screen.getByLabelText(/SAFETY Parfum A EDP 100ml/i), {
            target: { value: "30" },
        });
        expect(onPatch).toHaveBeenCalledWith({ safety_percentage: 30 });
    });

    test.each(["EDAR", "SAFETY"])("preserves blank %s as transient invalid input", (field) => {
        const onPatch = vi.fn();
        const onValidityChange = vi.fn();
        renderCard({ onPatch, onValidityChange });
        const input = screen.getByLabelText(new RegExp(`${field} Parfum A EDP 100ml`, "i")) as HTMLInputElement;
        fireEvent.change(input, { target: { value: "" } });
        expect(input.value).toBe("");
        expect(onPatch).not.toHaveBeenCalledWith(expect.objectContaining({
            [field === "EDAR" ? "distribution_percentage" : "safety_percentage"]: 0,
        }));
        expect(onValidityChange).toHaveBeenLastCalledWith(
            field === "EDAR" ? "distribution_percentage" : "safety_percentage",
            false,
        );
    });

    test("clearing ACUAN calls onPatch with null", () => {
        const onPatch = vi.fn();
        renderCard({ onPatch });
        fireEvent.change(screen.getByLabelText(/ACUAN Parfum A EDP 100ml/i), {
            target: { value: "" },
        });
        expect(onPatch).toHaveBeenCalledWith({ reference_distribution_percentage: null });
    });

    test("offers same-group mirror sources for a VIAL member", () => {
        const mirrorMember: ResponseForecastGroupMemberDTO = {
            ...member,
            role: "VIAL",
            mirror_source_fg_slug: "fg-sumber",
        };
        renderCard({ member: mirrorMember, groupMembers: [mirrorMember, mirrorSource] });
        // Mirror source label uses fg_name, not the raw slug.
        expect(screen.getByText("Parfum Sumber")).toBeTruthy();
    });

    test("renders read-only fields without any write permission", () => {
        permissionState.permissions = new Set(["forecast:read"]);
        renderCard();
        expect(screen.queryByLabelText(/EDAR Parfum A EDP 100ml/i)).toBeNull();
        expect(screen.queryByLabelText(/ACUAN Parfum A EDP 100ml/i)).toBeNull();
        expect(screen.queryByLabelText(/SAFETY Parfum A EDP 100ml/i)).toBeNull();
        expect(screen.getByText(/EDAR: 50%/)).toBeTruthy();
        expect(screen.getByText(/ACUAN: 50%/)).toBeTruthy();
        expect(screen.getByText(/SAFETY: 20%/)).toBeTruthy();
        expect(screen.getByText("Main Bottle")).toBeTruthy();
    });

    test("hides remove button without settings permission", () => {
        permissionState.permissions = new Set(["forecast:read", "forecast:edar-manage"]);
        renderCard();
        expect(screen.queryByRole("button", { name: /hapus/i })).toBeNull();
    });
});
