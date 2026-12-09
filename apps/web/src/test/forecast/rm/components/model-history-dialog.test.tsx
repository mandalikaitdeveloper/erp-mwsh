// @vitest-environment jsdom
import { describe, expect, test, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("@/lib/api", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/lib/api")>()),
    apiFetch: vi.fn(),
}));

import { ApiClientError, apiFetch } from "@/lib/api";
import { ModelHistoryDialog } from "@/features/forecast/rm/components/model-history-dialog";
import { FORECAST_MODEL_DECISION_REASON } from "@erp/shared/enums";
import type { ResponseRmModelHistoryDTO } from "@erp/shared/forecast/rm/rm-model-history.schema";

const apiFetchMock = vi.mocked(apiFetch);

const target = { item_id: "11111111-1111-4111-8111-111111111111", sku: "RM-001", name: "Kain Katun" };

type Item = Record<string, unknown>;
const item = (overrides: Item = {}): Item => ({
    year: 2026,
    month: 11,
    previous_model: "THETA",
    previous_mape: 18.5,
    best_model: "ETS",
    best_mape: 16,
    chosen_model: "ETS",
    chosen_mape: 16,
    reason: "MARGIN",
    margin_used: 2,
    threshold_used: null,
    updated_at: "2026-11-30T01:00:00.000Z",
    ...overrides,
});
const history = (items: Item[]): ResponseRmModelHistoryDTO =>
    ({ item_id: target.item_id, sku: target.sku, name: target.name, item_type: "RM", items }) as unknown as ResponseRmModelHistoryDTO;

const renderDialog = (row: typeof target | null = target, onOpenChange = vi.fn()) =>
    render(
        <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
            <ModelHistoryDialog row={row} onOpenChange={onOpenChange} />
        </QueryClientProvider>,
    );

const bodyRows = () => screen.getAllByRole("row").slice(1);

describe("ModelHistoryDialog", () => {
    beforeEach(() => {
        apiFetchMock.mockReset();
    });

    test("AC16: first row shows the period, both MAPE values, chosen model, reason, margin, and threshold dash", async () => {
        apiFetchMock.mockResolvedValue(history([item()]));
        renderDialog();

        expect(await screen.findByText("Nov 2026")).toBeTruthy();
        expect(screen.getByText(/Riwayat Model/)).toBeTruthy();
        expect(screen.getByText(/Kain Katun/)).toBeTruthy();
        expect(screen.getByText(/RM-001/)).toBeTruthy();
        const [row] = bodyRows();
        const cells = within(row!).getAllByRole("cell").map((cell) => cell.textContent);
        expect(cells[0]).toBe("Nov 2026");
        expect(cells[1]).toContain("Theta");
        expect(cells[1]).toContain("18,50%");
        expect(cells[2]).toContain("ETS");
        expect(cells[2]).toContain("16,00%");
        expect(cells[3]).toContain("ETS");
        expect(cells[4]).toBe("Selisih MAPE melewati margin");
        expect(cells[5]).toBe("2");
        expect(cells[6]).toBe("–");
        expect(apiFetchMock).toHaveBeenCalledWith("/forecast/rm/11111111-1111-4111-8111-111111111111/model-history");
    });

    test("keeps the order of the server: newest period first", async () => {
        apiFetchMock.mockResolvedValue(history([item({ month: 11 }), item({ month: 10 }), item({ month: 9 })]));
        renderDialog();

        await screen.findByText("Nov 2026");
        expect(bodyRows().map((row) => within(row).getAllByRole("cell")[0]!.textContent)).toEqual(["Nov 2026", "Okt 2026", "Sep 2026"]);
    });

    test("AC23: a manual choice shows the chosen MAPE, reason manual, and no best model", async () => {
        apiFetchMock.mockResolvedValue(
            history([item({ reason: "MANUAL", chosen_model: "THETA", chosen_mape: 17.25, best_model: null, best_mape: null })]),
        );
        renderDialog();

        await screen.findByText("Model dipilih manual");
        const cells = within(bodyRows()[0]!).getAllByRole("cell").map((cell) => cell.textContent);
        expect(cells[2]).toBe("–");
        expect(cells[3]).toContain("Theta");
        expect(cells[3]).toContain("17,25%");
    });

    test("AC24: shows the stored 2-decimal values the run compared", async () => {
        apiFetchMock.mockResolvedValue(
            history([item({ previous_model: "THETA", previous_mape: 18, best_model: "ETS", best_mape: 16, chosen_model: "THETA", chosen_mape: 18, reason: "KEPT" })]),
        );
        renderDialog();

        await screen.findByText("Model lama dipertahankan");
        const cells = within(bodyRows()[0]!).getAllByRole("cell").map((cell) => cell.textContent);
        expect(cells[1]).toContain("18,00%");
        expect(cells[2]).toContain("16,00%");
    });

    test("AC29: a previous model without MAPE shows the model with a dash", async () => {
        apiFetchMock.mockResolvedValue(
            history([item({ month: 10, previous_model: "THETA", previous_mape: null, chosen_model: "ETS", chosen_mape: 15.1, best_model: null, best_mape: null, reason: "MANUAL" })]),
        );
        renderDialog();

        await screen.findByText("Okt 2026");
        const cells = within(bodyRows()[0]!).getAllByRole("cell").map((cell) => cell.textContent);
        expect(cells[1]).toContain("Theta");
        expect(cells[1]).toContain("–");
        expect(cells[1]).not.toContain("%");
        expect(cells[3]).toContain("15,10%");
    });

    test("a new RM has no previous model: the cell is a dash", async () => {
        apiFetchMock.mockResolvedValue(history([item({ previous_model: null, previous_mape: null, reason: "NEW" })]));
        renderDialog();

        await screen.findByText("RM baru, belum ada model periode lalu");
        expect(within(bodyRows()[0]!).getAllByRole("cell")[1]!.textContent).toBe("–");
    });

    test("shows a numeric threshold with 2 decimals when the guard was on", async () => {
        apiFetchMock.mockResolvedValue(history([item({ reason: "THRESHOLD", threshold_used: 25 })]));
        renderDialog();

        await screen.findByText("MAPE model lama di atas ambang");
        expect(within(bodyRows()[0]!).getAllByRole("cell")[6]!.textContent).toBe("25,00%");
    });

    test("shows all seven reason labels", async () => {
        const labels: Record<(typeof FORECAST_MODEL_DECISION_REASON)[number], string> = {
            NEW: "RM baru, belum ada model periode lalu",
            THRESHOLD: "MAPE model lama di atas ambang",
            MARGIN: "Selisih MAPE melewati margin",
            KEPT: "Model lama dipertahankan",
            NO_MAPE: "MAPE tidak dapat dihitung",
            MARGIN_OFF: "Margin 0, model MAPE terendah",
            MANUAL: "Model dipilih manual",
        };
        apiFetchMock.mockResolvedValue(history(FORECAST_MODEL_DECISION_REASON.map((reason, index) => item({ month: index + 1, reason }))));
        renderDialog();

        for (const label of Object.values(labels)) expect(await screen.findByText(label)).toBeTruthy();
    });

    test("shows the empty text when the RM has no decision", async () => {
        apiFetchMock.mockResolvedValue(history([]));
        renderDialog();

        expect(
            await screen.findByText("Belum ada riwayat model untuk RM ini. Riwayat tercatat saat Forecast RM dijalankan dengan FG Forecast tidak aktif."),
        ).toBeTruthy();
    });

    test("shows skeleton rows while loading", () => {
        apiFetchMock.mockReturnValue(new Promise(() => undefined));
        renderDialog();

        expect(screen.getByRole("status", { name: "Memuat riwayat model" })).toBeTruthy();
    });

    test("shows the error alert when the read fails", async () => {
        apiFetchMock.mockRejectedValue(new ApiClientError(500, "boom"));
        renderDialog();

        const alert = await screen.findByRole("alert");
        expect(alert.textContent).toContain("Riwayat model gagal dimuat. Tutup dialog lalu coba lagi.");
    });

    test("shows the not-found alert on 404", async () => {
        apiFetchMock.mockRejectedValue(new ApiClientError(404, "not found"));
        renderDialog();

        const alert = await screen.findByRole("alert");
        expect(alert.textContent).toContain("RM tidak ditemukan atau sudah dihapus.");
    });

    test("Tutup closes the dialog and has no primary action", async () => {
        apiFetchMock.mockResolvedValue(history([item()]));
        const onOpenChange = vi.fn();
        renderDialog(target, onOpenChange);

        await screen.findByText("Nov 2026");
        fireEvent.click(screen.getAllByRole("button", { name: "Tutup" })[0]!);
        await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    });

    test("sends no request while no RM is selected", () => {
        renderDialog(null);

        expect(apiFetchMock).not.toHaveBeenCalled();
        expect(screen.queryByRole("dialog")).toBeNull();
    });
});
