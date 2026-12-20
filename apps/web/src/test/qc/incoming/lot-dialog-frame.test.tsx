/** @vitest-environment jsdom */
import { useState } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { ClipboardCheck } from "lucide-react";
import { useForm } from "react-hook-form";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { Button } from "@/components/ui/button";
import { InputForm } from "@/components/ui/form/input";
import { LotDialogFrame, LotSaveActions } from "@/features/qc/incoming/components/lot-dialog-frame";
import { LotDiscardDialog } from "@/features/qc/incoming/components/lot-discard-dialog";

// jsdom has no scrollIntoView; the select calls it when it opens.
beforeAll(() => { Element.prototype.scrollIntoView = vi.fn(); });
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const LOTS = [
  { slug: "lot-1", label: "BOX PARFUM 50 ML · LOT-0011" },
  { slug: "lot-2", label: "BOX PARFUM 50 ML · LOT-0012" },
  { slug: "lot-3", label: "BOX PARFUM 100 ML · LOT-0013" },
];
const on = { close: vi.fn(), lot: vi.fn(), submit: vi.fn(), resend: vi.fn(), check: vi.fn(), preview: vi.fn() };

type State = { lots?: typeof LOTS; lot?: string; busy?: boolean; uncertain?: boolean; canResend?: boolean; loading?: boolean; documents?: boolean; notice?: boolean };

function Dialog({ lots = LOTS, lot = "lot-2", busy = false, uncertain = false, canResend = true, loading = false, documents = false, notice = true }: State) {
  const form = useForm({ defaultValues: { boxes: "34" } });
  return (
    <LotDialogFrame
      icon={ClipboardCheck} title="Cek Kuantitas" description="Hitung lot dari isi per box."
      lots={lots} lot={lot} onLotChange={on.lot} fact="Jumlah diterima 1.000 Pcs" onClose={on.close}
      methods={form} onSubmit={form.handleSubmit(on.submit)} locked={busy || uncertain} loading={loading}
      notice={uncertain && notice && <Button onClick={on.check}>Periksa Data</Button>}
      reference={documents && <Button type="button" onClick={on.preview}>Lihat surat-jalan.pdf</Button>}
      summary="Hasil hitung 998 · Selisih −2"
      actions={<LotSaveActions saveLabel="Simpan Koreksi" busy={busy} waiting={loading}
        uncertain={uncertain} canResend={canResend} onResend={on.resend} onClose={on.close} />}
    >
      <InputForm name="boxes" control={form.control} label="Jumlah Box Fisik" />
    </LotDialogFrame>
  );
}

const dialog = () => screen.getByRole("dialog", { name: "Cek Kuantitas" });
const footerButtons = () => within(dialog()).getAllByRole("button").map((button) => button.textContent)
  .filter((text) => text && ["Simpan", "Simpan Koreksi", "Menyimpan…", "Kirim Ulang", "Batal", "Tutup"].includes(text));

describe("LotDialogFrame: the lot bar (D2, AC16)", () => {
  it("names the place of the lot and changes it through the select", async () => {
    render(<Dialog />);
    const select = within(dialog()).getByRole("combobox", { name: "Lot 2 dari 3" });
    expect(select.textContent).toContain("BOX PARFUM 50 ML · LOT-0012");
    expect(within(dialog()).getByText("Jumlah diterima 1.000 Pcs")).toBeTruthy();

    fireEvent.keyDown(select, { key: "ArrowDown" });
    fireEvent.keyDown(await screen.findByRole("option", { name: "BOX PARFUM 100 ML · LOT-0013" }), { key: "Enter" });

    expect(on.lot.mock.calls).toEqual([["lot-3"]]);
  });

  it("shows one lot as plain text", () => {
    render(<Dialog lots={[LOTS[1]!]} />);
    expect(within(dialog()).queryByRole("combobox")).toBeNull();
    expect(within(dialog()).getByText("BOX PARFUM 50 ML · LOT-0012")).toBeTruthy();
    expect(within(dialog()).queryByText(/Lot 1 dari 1/)).toBeNull();
  });
});

describe("LotSaveActions (D3, D7)", () => {
  it("has one save and 'Batal', also with another lot after it, and Enter in a field saves", async () => {
    render(<Dialog />);
    expect(footerButtons()).toEqual(["Simpan Koreksi", "Batal"]);
    expect(screen.getByRole("button", { name: "Simpan Koreksi" }).getAttribute("type")).toBe("submit");
    fireEvent.submit(screen.getByLabelText("Jumlah Box Fisik").closest("form")!);
    await waitFor(() => expect(on.submit).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole("button", { name: "Batal" }));
    expect(on.close).toHaveBeenCalledTimes(1);
  });

  it("keeps the result in a polite live region of the footer", () => {
    render(<Dialog />);
    const summary = within(dialog()).getByText("Hasil hitung 998 · Selisih −2");
    expect(summary.closest("[aria-live='polite']")).toBeTruthy();
  });

  it("a running save locks the fields, the lot, and the buttons", () => {
    render(<Dialog busy />);
    expect(footerButtons()).toEqual(["Menyimpan…", "Batal"]);
    for (const name of ["Menyimpan…", "Batal"]) expect(screen.getByRole<HTMLButtonElement>("button", { name }).disabled).toBe(true);
    expect(screen.getByLabelText("Jumlah Box Fisik").matches(":disabled")).toBe(true);
    expect(screen.getByRole<HTMLButtonElement>("combobox", { name: "Lot 2 dari 3" }).disabled).toBe(true);
  });

  it("an uncertain save shows its notice outside the locked fields, with 'Kirim Ulang' and 'Tutup' (DS-M07)", () => {
    render(<Dialog uncertain />);
    expect(footerButtons()).toEqual(["Kirim Ulang", "Tutup"]);
    expect(screen.getByLabelText("Jumlah Box Fisik").matches(":disabled")).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Periksa Data" }));
    fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));
    expect(on.check).toHaveBeenCalledTimes(1);
    expect(on.resend).toHaveBeenCalledTimes(1);
    expect(on.submit).not.toHaveBeenCalled();
  });

  it("offers no resend when the session or the access ended", () => {
    render(<Dialog uncertain canResend={false} />);
    expect(footerButtons()).toEqual(["Tutup"]);
  });
});

describe("LotDialogFrame: loading and focus", () => {
  it("a fresh read shows a skeleton and the footer waits; then the first field has the focus", () => {
    const view = render(<Dialog loading />);
    expect(screen.queryByLabelText("Jumlah Box Fisik")).toBeNull();
    expect(within(dialog()).getByLabelText("Memuat data")).toBeTruthy();
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Simpan Koreksi" }).disabled).toBe(true);
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Batal" }).disabled).toBe(false);

    view.rerender(<Dialog lot="lot-3" />);
    expect(document.activeElement).toBe(screen.getByLabelText("Jumlah Box Fisik"));
  });

  it("starts in the first field, not at the lot select", () => {
    render(<Dialog />);
    expect(document.activeElement).toBe(screen.getByLabelText("Jumlah Box Fisik"));
  });

  // F5 (r2, FU05): a locked field cannot take the focus, so the dialog keeps its own first focus.
  it.each([["with its notice", true], ["without a notice", false]])("an uncertain save opens with the focus on an enabled control of the dialog, %s", (_name, notice) => {
    render(<Dialog uncertain notice={notice} />);
    const active = document.activeElement as HTMLElement;
    expect(dialog().contains(active)).toBe(true);
    expect(active.matches(":disabled")).toBe(false);
    expect(active).not.toBe(screen.getByLabelText("Jumlah Box Fisik"));
  });

  it.each([["the opener", true], ["the page title when the opener is gone", false]])("returns the focus to %s", async (_name, keepOpener) => {
    function Page() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <h1>Incoming QCI-1</h1>
          {(keepOpener || !open) && <Button onClick={() => setOpen(true)}>Hitung</Button>}
          {open && <Dialog />}
          <Button onClick={() => setOpen(false)}>Selesai</Button>
        </>
      );
    }
    render(<Page />);
    const opener = screen.getByRole("button", { name: "Hitung" });
    opener.focus();
    fireEvent.click(opener);
    expect(document.activeElement).toBe(screen.getByLabelText("Jumlah Box Fisik"));

    fireEvent.click(screen.getByRole("button", { name: "Selesai", hidden: true }));
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)));

    const target = keepOpener ? screen.getByRole("button", { name: "Hitung" }) : screen.getByRole("heading", { name: "Incoming QCI-1" });
    expect(document.activeElement).toBe(target);
  });

  it("Esc and the close button ask the owner to close", () => {
    render(<Dialog />);
    fireEvent.keyDown(dialog(), { key: "Escape" });
    fireEvent.click(within(dialog()).getByRole("button", { name: "Close" }));
    expect(on.close).toHaveBeenCalledTimes(2);
    expect(dialog()).toBeTruthy();
  });
});

describe("LotDiscardDialog (D5, DS-W04, DS-M07)", () => {
  const question = (uncertain: boolean) => ({ open: true, uncertain, onOpenChange: vi.fn(), onConfirm: vi.fn() });

  it("asks 'Buang perubahan?' with 'Batal' in focus; 'Buang' drops the entries", async () => {
    const asked = question(false);
    render(<LotDiscardDialog {...asked} />);
    const confirm = screen.getByRole("dialog", { name: "Buang perubahan?" });
    expect(document.activeElement).toBe(within(confirm).getByRole("button", { name: "Batal" }));

    await act(async () => { fireEvent.click(within(confirm).getByRole("button", { name: "Buang" })); });

    expect(asked.onConfirm).toHaveBeenCalledTimes(1);
  });

  it("asks 'Tutup tanpa memastikan status?' for an uncertain save", async () => {
    const asked = question(true);
    render(<LotDiscardDialog {...asked} />);
    const confirm = screen.getByRole("dialog", { name: "Tutup tanpa memastikan status?" });
    await act(async () => { fireEvent.click(within(confirm).getByRole("button", { name: "Batal" })); });
    expect(asked.onConfirm).not.toHaveBeenCalled();
    expect(asked.onOpenChange).toHaveBeenCalledWith(false);
    await act(async () => { fireEvent.click(within(confirm).getByRole("button", { name: "Tutup" })); });
    expect(asked.onConfirm).toHaveBeenCalledTimes(1);
  });

  it("'Batal' gives the focus back to the field that was in use", async () => {
    function Ask() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <input aria-label="Temuan" onKeyDown={() => setOpen(true)} />
          <LotDiscardDialog open={open} uncertain={false} onOpenChange={setOpen} onConfirm={vi.fn()} />
        </>
      );
    }
    render(<Ask />);
    const field = screen.getByLabelText("Temuan");
    field.focus();
    fireEvent.keyDown(field, { key: "Escape" });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Batal" })); });
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
    expect(document.activeElement).toBe(field);
  });
});

// F6 (r2, AC51): the stored documents stay usable while the save is uncertain.
describe("LotDialogFrame: the reference slot", () => {
  it("renders in the scrolling body outside the locked fields, so Lihat works while the fields are locked", () => {
    render(<Dialog uncertain documents />);
    const view = screen.getByRole<HTMLButtonElement>("button", { name: "Lihat surat-jalan.pdf" });

    expect(view.closest(".overflow-y-auto")).not.toBeNull();
    expect(view.closest("fieldset")).toBeNull();
    expect(view.matches(":disabled")).toBe(false);
    expect(screen.getByLabelText("Jumlah Box Fisik").matches(":disabled")).toBe(true);
    fireEvent.click(view);
    expect(on.preview).toHaveBeenCalledTimes(1);
  });
});
