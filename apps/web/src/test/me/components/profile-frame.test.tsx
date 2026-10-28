// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MeProfilePage } from "@/features/me/components";

const state = vi.hoisted(() => ({ email: "someone@mandalika.web.id" }));
const idleMutation = vi.hoisted(() => ({ mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false }));

vi.mock("@/features/me/use.me", () => ({
    useMe: () => ({
        isLoading: false,
        data: {
            account: { id: "a1", email: state.email, status: "ACTIVE", role: { slug: "r", name: "R", division: { name: "D", slug: "d" }, position: { name: "P", slug: "p" } }, created_at: "2026-01-01" },
            profile: { first_name: "Pian", last_name: null, photo: null, phone: null, whatsapp: null },
        },
    }),
    useFormMe: () => ({ updateProfile: idleMutation, changePassword: idleMutation, uploadPhoto: idleMutation, deletePhoto: idleMutation }),
}));
vi.mock("@/features/auth/use.auth", () => ({ useActionAuth: () => ({ logout: idleMutation }) }));
vi.mock("@/components/providers/page-title", () => ({ usePageTitle: () => undefined }));
vi.mock("@/features/me/signature/components/signature-card", () => ({ SignatureCard: () => null }));

afterEach(cleanup);
beforeEach(() => { state.email = "someone@mandalika.web.id"; });

describe("MeProfilePage sparkle frame", () => {
    it("wraps the large photo in the frame only for the listed account", () => {
        state.email = "pian.purchaseexim@mandalika.web.id";
        const { container } = render(<MeProfilePage />);
        expect(container.querySelectorAll(".sparkle-frame--lg").length).toBe(1);
    });
    it("renders the photo without a frame for every other account", () => {
        const { container } = render(<MeProfilePage />);
        expect(container.querySelectorAll('[data-slot="sparkle-frame"]').length).toBe(0);
    });
});
