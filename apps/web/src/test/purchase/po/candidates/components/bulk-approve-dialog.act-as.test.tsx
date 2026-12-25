/** @vitest-environment jsdom */
// P1-R2-F4 (FS01, BR19): the WO approve is `forbidActAs`. The shared confirmation dialog applies the rule for every caller,
// the Forecast table included, so a caller that fills `eligible` still gets a disabled action and the reason before any confirm.
import { afterEach, describe, expect, test, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";
import { actAsTokenAtom } from "@/features/auth/auth.store";
import { BulkApproveDialog } from "@/features/purchase/po/candidates/components/bulk-approve-dialog";
import type { BulkApproveReviewRow } from "@/features/purchase/po/candidates/candidates.bulk";

const row = (id: number): BulkApproveReviewRow => ({ key: `rm-${id}`, workOrderId: id, version: 1, category: "LOCAL", name: `RM ${id}`, code: `C-${id}`, quantity: 10 });
const REASON = "Persetujuan WO tidak bisa dilakukan saat act-as";

let store: ReturnType<typeof createStore>;
const wrap = (children: ReactNode) => <Provider store={store}>{children}</Provider>;
const setup = () => {
    store = createStore();
    const onApprove = vi.fn(async () => true);
    const element = <BulkApproveDialog eligible={[row(1), row(2)]} skipped={[]} isPending={false} onApprove={onApprove} />;
    const view = render(wrap(element));
    return { onApprove, view, element };
};
afterEach(cleanup);

describe("BulkApproveDialog under act-as", () => {
    test("an act-as session sees the action disabled with the reason, and a click opens nothing", () => {
        store = createStore();
        store.set(actAsTokenAtom, "act-as-token");
        const onApprove = vi.fn(async () => true);
        render(wrap(<BulkApproveDialog eligible={[row(1), row(2)]} skipped={[]} isPending={false} onApprove={onApprove} />));

        const trigger = screen.getByRole("button", { name: "Setujui 2 WO" });
        expect((trigger as HTMLButtonElement).disabled).toBe(true);
        expect(screen.getByText(REASON)).toBeDefined();
        fireEvent.click(trigger);
        expect(screen.queryByRole("dialog")).toBeNull();
        expect(onApprove).not.toHaveBeenCalled();
    });

    test("an act-as session that begins while the dialog is open disables the confirmation and says why", async () => {
        const { onApprove, view, element } = setup();
        fireEvent.click(screen.getByRole("button", { name: "Setujui 2 WO" }));
        const dialog = await screen.findByRole("dialog", { name: "Konfirmasi persetujuan Work Order" });

        await act(async () => { store.set(actAsTokenAtom, "act-as-token"); });
        view.rerender(wrap(element));

        expect((within(dialog).getByRole("button", { name: "Setujui 2 WO" }) as HTMLButtonElement).disabled).toBe(true);
        expect(within(dialog).getByText(REASON)).toBeDefined();
        fireEvent.click(within(dialog).getByRole("button", { name: "Setujui 2 WO" }));
        expect(onApprove).not.toHaveBeenCalled();
    });

    test("the own session approves as before (regression)", async () => {
        const { onApprove } = setup();
        fireEvent.click(screen.getByRole("button", { name: "Setujui 2 WO" }));
        const dialog = await screen.findByRole("dialog");
        expect(screen.queryByText(REASON)).toBeNull();
        fireEvent.click(within(dialog).getByRole("button", { name: "Setujui 2 WO" }));
        expect(onApprove).toHaveBeenCalledTimes(1);
    });
});
