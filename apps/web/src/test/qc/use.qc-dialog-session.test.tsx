/** @vitest-environment jsdom */
import { describe, expect, it } from "vitest";
import { renderHook } from "@testing-library/react";
import { useQCDialogSession } from "@/features/qc/use.qc-dialog-session";

const render = (open: boolean) => renderHook(({ open }) => useQCDialogSession(open), { initialProps: { open } });

describe("useQCDialogSession", () => {
    it("keeps a request current while its dialog stays open", () => {
        const view = render(true);
        const isCurrent = view.result.current();

        view.rerender({ open: true });
        expect(isCurrent()).toBe(true);
    });

    it("ends the session of a request when its dialog closes", () => {
        const view = render(true);
        const isCurrent = view.result.current();

        view.rerender({ open: false });
        expect(isCurrent()).toBe(false);
    });

    it("does not give an old request the session of a dialog that opens again", () => {
        const view = render(true);
        const isCurrent = view.result.current();

        view.rerender({ open: false });
        view.rerender({ open: true });
        expect(isCurrent()).toBe(false);
        expect(view.result.current()()).toBe(true);
    });

    it("ends the session of a request when its dialog unmounts", () => {
        const view = render(true);
        const isCurrent = view.result.current();

        view.unmount();
        expect(isCurrent()).toBe(false);
    });
});
