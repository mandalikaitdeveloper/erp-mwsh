/** @vitest-environment jsdom */
import { afterEach, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PoDetailNavigation } from "@/features/purchase/po/components/po-detail-navigation";

afterEach(cleanup);

function editor() {
    render(
        <main>
            <div>
                <PoDetailNavigation sections={[{ id: "terms", label: "Termin" }]} editing identity="PO" facts={() => "Supplier"} />
                <section role="region" id="terms" aria-label="Termin">
                    <Input aria-label="Persentase" />
                    <Button>Tambah Item</Button>
                </section>
            </div>
        </main>,
    );
    const main = screen.getByRole("main");
    const scroll = vi.fn();
    main.scrollBy = scroll;
    return { main, scroll };
}

test("changing header density during manual scrolling leaves the focused term offscreen", () => {
    const { main, scroll } = editor();
    const field = screen.getByLabelText("Persentase");
    fireEvent.scroll(main, { target: { scrollTop: 847 } });
    vi.spyOn(field, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 900, 100, 36));
    field.focus();
    expect(scroll).toHaveBeenCalledOnce();
    scroll.mockClear();
    fireEvent.scroll(main, { target: { scrollTop: 0 } });
    expect(document.activeElement).toBe(field);
    expect(scroll).not.toHaveBeenCalled();
});

test("pointer focus keeps the button under the pointer and keyboard focus still reveals it", () => {
    const { scroll } = editor();
    const add = screen.getByRole("button", { name: "Tambah Item" });
    vi.spyOn(add, "getBoundingClientRect").mockReturnValue(new DOMRect(0, -4, 100, 40));
    fireEvent.pointerDown(add);
    add.focus();
    fireEvent.pointerUp(add);
    expect(scroll).not.toHaveBeenCalled();
    add.blur();
    add.focus();
    expect(scroll).toHaveBeenCalledOnce();
});
