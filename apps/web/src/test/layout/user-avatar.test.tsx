// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { UserAvatar } from "@/components/layout/user-avatar";

const state = vi.hoisted(() => ({ email: "someone@mandalika.web.id", photo: null as string | null, meFailed: false }));
vi.mock("@/features/auth/use.auth", () => ({
    useAuthQuery: () => ({ user: { email: state.email } }),
}));
vi.mock("@/features/me/use.me", () => ({
    useMe: () => (state.meFailed ? { data: undefined } : { data: { account: { email: state.email }, profile: { photo: state.photo } } }),
}));
afterEach(cleanup);
beforeEach(() => { state.email = "someone@mandalika.web.id"; state.photo = null; state.meFailed = false; });

describe("UserAvatar sparkle frame", () => {
    it("wraps the listed account's avatar in the sparkle frame", () => {
        state.email = "pian.purchaseexim@mandalika.web.id";
        const { container } = render(<UserAvatar initials="PP" />);
        const frame = container.querySelector('[data-slot="sparkle-frame"]');
        expect(frame).not.toBeNull();
        expect(frame!.querySelector(".sparkle-frame__ring")).not.toBeNull();
        expect(frame!.querySelectorAll(".sparkle-frame__star").length).toBe(4);
        expect(frame!.querySelector('[data-slot="avatar"]')).not.toBeNull();
    });
    it("keeps the frame when /me has no data yet (email comes from the auth session)", () => {
        state.email = "pian.purchaseexim@mandalika.web.id";
        state.meFailed = true;
        const { container } = render(<UserAvatar initials="PP" />);
        expect(container.querySelector('[data-slot="sparkle-frame"]')).not.toBeNull();
    });
    it("renders a plain avatar for every other account", () => {
        const { container } = render(<UserAvatar initials="AB" />);
        expect(container.querySelector('[data-slot="sparkle-frame"]')).toBeNull();
        expect(container.querySelector('[data-slot="avatar"]')).not.toBeNull();
    });
});
