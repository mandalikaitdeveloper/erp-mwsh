/** @vitest-environment jsdom */
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";

const mutate = vi.fn();
vi.mock("@/features/forecast/others/use.others", () => ({
    useActionFinalizeForecastOthers: () => ({ mutate, isPending: false }),
}));

import { FinalizeOthersDialog } from "@/features/forecast/others/components/finalize-others-dialog";

describe("FinalizeOthersDialog", () => {
    test("confirms the selected period through the Others-only finalize action", () => {
        mutate.mockClear();
        render(
            <FinalizeOthersDialog
                open
                onOpenChange={vi.fn()}
                month={9}
                year={2026}
                defaultHorizon={6}
            />,
        );

        expect(screen.getByText(/Arsip menyimpan seluruh scope FG Others/i)).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: /finalize others/i }));
        expect(mutate).toHaveBeenCalledWith(
            { month: 9, year: 2026, horizon: 6 },
            expect.objectContaining({ onSuccess: expect.any(Function) }),
        );
    });
});
