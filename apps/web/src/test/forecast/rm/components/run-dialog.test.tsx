// @vitest-environment jsdom
import { describe, test, expect, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const runMock = vi.fn();
vi.mock("@/features/forecast/rm/rm.service", () => ({ run: (...a: unknown[]) => runMock(...a), getRunStatus: vi.fn() }));

import { RunForecastRmDialog } from "@/features/forecast/rm/components/run-dialog";

function renderDialog() {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(
        <QueryClientProvider client={qc}>
            <RunForecastRmDialog open onOpenChange={vi.fn()} />
        </QueryClientProvider>,
    );
}

describe("RunForecastRmDialog", () => {
    test("submits and calls forecastRmService.run", async () => {
        runMock.mockResolvedValue({ jobId: "job-1", state: "queued" });
        renderDialog();
        fireEvent.click(screen.getByRole("button", { name: /run forecast/i }));
        await waitFor(() => expect(runMock).toHaveBeenCalled());
    });
});