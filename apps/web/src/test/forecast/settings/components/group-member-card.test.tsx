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
    item_id: "11111111-1111-4111-8111-111111111111",
    sku: "FG001",
    name: "Parfum A EDP 100ml",
    role: "MAIN_BOTTLE",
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

    test("renders SKU and name", () => {
        renderCard();
        expect(screen.getByText("FG001")).toBeTruthy();
        expect(screen.getByText("Parfum A EDP 100ml")).toBeTruthy();
    });

    // Group alerts are hidden by user decision (2026-12-08), including the eligibility label.
    test("does not label an ineligible FG", () => {
        renderCard({ member: { ...member, is_forecast_eligible: false } });
        expect(screen.queryByText("Tidak eligible")).toBeNull();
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
        expect(onRemove).toHaveBeenCalledWith("11111111-1111-4111-8111-111111111111");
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

    // Forecast Others stores safety up to 999.99; the group editor accepts the same range.
    test.each(["EDAR", "SAFETY"])("accepts %s above 200 up to 999.99 and rejects 1000", (field) => {
        const key = field === "EDAR" ? "distribution_percentage" : "safety_percentage";
        const onPatch = vi.fn();
        const onValidityChange = vi.fn();
        renderCard({ onPatch, onValidityChange });
        const input = screen.getByLabelText(new RegExp(`${field} Parfum A EDP 100ml`, "i"));
        fireEvent.change(input, { target: { value: "999.99" } });
        expect(onPatch).toHaveBeenLastCalledWith({ [key]: 999.99 });
        expect(onValidityChange).toHaveBeenLastCalledWith(key, true);
        fireEvent.change(input, { target: { value: "1000" } });
        expect(onValidityChange).toHaveBeenLastCalledWith(key, false);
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

    // Review F1 (2026-12-08): ACUAN follows the shared bound; blank stays valid (nullable).
    test("marks ACUAN above 999.99 invalid without patching and keeps blank valid", () => {
        const onPatch = vi.fn();
        const onValidityChange = vi.fn();
        renderCard({ onPatch, onValidityChange });
        const input = screen.getByLabelText(/ACUAN Parfum A EDP 100ml/i) as HTMLInputElement;
        fireEvent.change(input, { target: { value: "1000" } });
        expect(input.value).toBe("1000");
        expect(onPatch).not.toHaveBeenCalled();
        expect(onValidityChange).toHaveBeenLastCalledWith("reference_distribution_percentage", false);
        fireEvent.change(input, { target: { value: "999.99" } });
        expect(onPatch).toHaveBeenLastCalledWith({ reference_distribution_percentage: 999.99 });
        expect(onValidityChange).toHaveBeenLastCalledWith("reference_distribution_percentage", true);
        fireEvent.change(input, { target: { value: "" } });
        expect(onValidityChange).toHaveBeenLastCalledWith("reference_distribution_percentage", true);
    });

    test("clearing ACUAN calls onPatch with null", () => {
        const onPatch = vi.fn();
        renderCard({ onPatch });
        fireEvent.change(screen.getByLabelText(/ACUAN Parfum A EDP 100ml/i), {
            target: { value: "" },
        });
        expect(onPatch).toHaveBeenCalledWith({ reference_distribution_percentage: null });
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
