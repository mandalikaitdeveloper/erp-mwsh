/** @vitest-environment jsdom */
import { afterEach, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PoDetailNavigation } from "@/features/purchase/po/components/po-detail-navigation";

afterEach(cleanup);

test("a short detail keeps its summary open when compacting would remove the scroll range", () => {
    const { container } = render(
        <main><div>
            <PoDetailNavigation sections={[{ id: "terms", label: "Termin" }]} identity="PO" facts={() => "Supplier"} />
            <section id="terms">Termin</section>
        </div></main>,
    );
    const main = screen.getByRole("main");
    const header = container.querySelector("header")!;
    Object.defineProperty(main, "scrollHeight", { value: 950 });
    Object.defineProperty(main, "clientHeight", { value: 800 });
    Object.defineProperty(header, "offsetHeight", { value: 200 });
    fireEvent.scroll(main, { target: { scrollTop: 120 } });
    expect(screen.getByRole("button", { name: "Ringkas header" })).toBeDefined();
});

test("a detail with enough scroll range compacts its summary", () => {
    const { container } = render(
        <main><div>
            <PoDetailNavigation sections={[{ id: "terms", label: "Termin" }]} identity="PO" facts={() => "Supplier"} />
            <section id="terms">Termin</section>
        </div></main>,
    );
    const main = screen.getByRole("main");
    Object.defineProperty(main, "scrollHeight", { value: 1800 });
    Object.defineProperty(main, "clientHeight", { value: 800 });
    Object.defineProperty(container.querySelector("header")!, "offsetHeight", { value: 200 });
    fireEvent.scroll(main, { target: { scrollTop: 120 } });
    expect(screen.getByRole("button", { name: "Tampilkan ringkasan" })).toBeDefined();
});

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

test("a detail hash uses the compact header height on the first scroll", async () => {
    const { container } = render(
        <main>
            <div>
                <PoDetailNavigation sections={[{ id: "po-charges", label: "Biaya" }]} identity="PO" facts={() => "Supplier"} />
                <section role="region" id="po-charges" aria-label="Biaya" />
            </div>
        </main>,
    );
    const header = container.querySelector("header")!;
    Object.defineProperty(header, "offsetHeight", { get: () => header.dataset.compact === "true" ? 106 : 190 });
    const target = screen.getByRole("region");
    const offsets: string[] = [];
    target.scrollIntoView = () => { offsets.push(header.parentElement!.style.getPropertyValue("--object-page-header-h")); };
    const originalUrl = window.location.href;
    try {
        window.history.replaceState(null, "", "#po-charges");
        fireEvent(window, new HashChangeEvent("hashchange"));
        await waitFor(() => expect(offsets).toEqual(["106px"]));
    } finally {
        window.history.replaceState(null, "", originalUrl);
    }
});

test("touch compatibility mouse events can focus a button after pointerup", () => {
    const { scroll } = editor();
    const add = screen.getByRole("button", { name: "Tambah Item" });
    vi.spyOn(add, "getBoundingClientRect").mockReturnValue(new DOMRect(0, -4, 100, 40));
    fireEvent.pointerDown(add, { pointerType: "touch" });
    fireEvent.pointerUp(add, { pointerType: "touch" });
    fireEvent.mouseDown(add);
    add.focus();
    fireEvent.mouseUp(add);
    expect(scroll).not.toHaveBeenCalled();
});
