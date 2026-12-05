/** @vitest-environment jsdom */
import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { expect, it, vi } from "vitest";
import { StockListScreen } from "@/features/warehouse/item-stock/stock/components/stock-list-screen";
import { ItemStockRouteSearchSchema } from "@/features/warehouse/item-stock/stock/stock-state";

const mock = vi.hoisted(() => ({ status: "uncertain", error: new Error("failed") }));
vi.mock("@/features/warehouse/item-stock/condition/use.condition", () => ({ useActionConditionFG: () => {
    const [status, setStatus] = useState(mock.status);
    return { status, error: mock.error, attempt: null, discard: () => setStatus("idle") };
}, useActionUploadConditionAttachment: vi.fn() }));
vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({ has: () => false }) }));
vi.mock("@tanstack/react-router", async (original) => ({ ...(await original<object>()), useNavigate: () => vi.fn(), Link: () => null }));
vi.mock("@/features/warehouse/item-stock/stock/use.stock", () => ({ useItemStockReload: () => vi.fn() }));
vi.mock("@/features/warehouse/item-stock/stock/components/stock-daftar", () => ({ StockDaftar: ({ onChangeCondition }: { onChangeCondition: (row: object) => void }) => <><button onClick={() => onChangeCondition({ item_id: "a", sku: "A" })}>A</button><button onClick={() => onChangeCondition({ item_id: "b", sku: "B" })}>B</button></> }));
vi.mock("@/features/warehouse/item-stock/stock/components/stock-ringkasan", () => ({ StockRingkasan: () => null }));
vi.mock("@/features/warehouse/item-stock/condition/components/condition-panel", () => ({ ConditionPanel: ({ outcome, onClose }: { outcome: { status: string }; onClose: () => void }) => <div><span>{outcome.status === "idle" ? "Simpan" : outcome.status}</span><button onClick={onClose}>Tutup</button></div> }));

it.each(["uncertain", "failure"])("clears slotless %s before opening another panel", (status) => {
    mock.status = status;
    render(<StockListScreen type="fg" search={ItemStockRouteSearchSchema.parse({})} onSearchChange={vi.fn()} />);
    fireEvent.click(screen.getByText("A"));
    expect(screen.getByText("Simpan")).toBeTruthy();
    fireEvent.click(screen.getByText("Tutup"));
    fireEvent.click(screen.getByText("B"));
    expect(screen.getByText("Simpan")).toBeTruthy();
});
